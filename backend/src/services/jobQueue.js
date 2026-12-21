import { env } from '../config/env.js';
import { Ticket } from '../models/Ticket.js';
import { JiraSyncTask } from '../models/JiraSyncTask.js';
import { runTicketAnalysisPipeline } from './aiService.js';
import { syncTicketStatusToJira, addJiraComment } from './jiraSync.js';
import { publishTicketEvent } from './realtime.js';

const queueModules = await Promise.allSettled([import('ioredis'), import('bullmq')]);
const Redis = queueModules[0].status === 'fulfilled' ? queueModules[0].value.default : null;
const bull = queueModules[1].status === 'fulfilled' ? queueModules[1].value : null;
if (env.REDIS_URL && (!Redis || !bull)) console.warn('BullMQ/ioredis are unavailable in this install; durable queue is disabled.');
const connection = env.REDIS_URL && Redis && bull ? new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false }) : null;
const analysisQueue = connection ? new bull.Queue('frigga-ticket-analysis', { connection }) : null;
const jiraQueue = connection ? new bull.Queue('frigga-jira-sync', { connection }) : null;
let workers = [];
let reconciliationTimer;

export function isDurableQueueConfigured() {
  return Boolean(connection);
}

export async function enqueueTicketAnalysis(ticketId) {
  if (!analysisQueue) return false;
  await analysisQueue.add('analyze-ticket', { ticketId: String(ticketId) }, {
    jobId: `ticket-analysis-${ticketId}`,
    attempts: 5,
    backoff: { type: 'exponential', delay: 3000 },
    removeOnComplete: { age: 86400, count: 2000 },
    removeOnFail: { age: 604800, count: 2000 },
  });
  return true;
}

export async function enqueueJiraSyncTask({ ticketId, issueKey, kind, desiredStatus, commentBody, dedupeKey }) {
  if (!jiraQueue) return false;
  const task = await JiraSyncTask.findOneAndUpdate(
    { dedupe_key: dedupeKey },
    { $setOnInsert: { dedupe_key: dedupeKey, ticket_id: ticketId, issue_key: issueKey, kind, desired_status: desiredStatus, comment_body: commentBody, state: 'queued' } },
    { upsert: true, new: true },
  );
  if (task.state === 'synced') return true;
  try {
    const existing = await jiraQueue.getJob(task._id.toString());
    if (existing) {
      const state = await existing.getState();
      if (state === 'failed') await existing.retry('failed');
      else if (['waiting', 'active', 'delayed', 'completed'].includes(state)) return true;
    }
    await jiraQueue.add('sync-jira', { taskId: task._id.toString() }, {
      jobId: task._id.toString(),
      attempts: 6,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: { age: 604800, count: 4000 },
      removeOnFail: { age: 1209600, count: 4000 },
    });
    await JiraSyncTask.updateOne({ _id: task._id }, { $set: { state: 'queued', last_error: '', updated_at: new Date() } });
    return true;
  } catch (error) {
    await JiraSyncTask.updateOne({ _id: task._id }, { $set: { state: 'failed', last_error: error.message, updated_at: new Date() } });
    throw error;
  }
}

async function processJiraSyncTask(taskId) {
  const task = await JiraSyncTask.findById(taskId);
  if (!task || task.state === 'synced') return;
  await JiraSyncTask.updateOne({ _id: task._id }, { $set: { state: 'running', updated_at: new Date() }, $inc: { attempts: 1 } });
  try {
    if (task.kind === 'status') await syncTicketStatusToJira(task.issue_key, task.desired_status);
    else await addJiraComment(task.issue_key, task.comment_body, task._id.toString());
    await JiraSyncTask.updateOne({ _id: task._id }, { $set: { state: 'synced', last_error: '', synced_at: new Date(), updated_at: new Date() } });
    await Ticket.updateOne({ _id: task.ticket_id }, { $set: { jira_sync: 'synced' } });
    const ticket = await Ticket.findById(task.ticket_id);
    publishTicketEvent(ticket, 'jira_synced');
  } catch (error) {
    await JiraSyncTask.updateOne({ _id: task._id }, { $set: { state: 'failed', last_error: String(error.message).slice(0, 1000), updated_at: new Date() } });
    throw error;
  }
}

async function reconcileFailedJiraTasks() {
  if (!jiraQueue) return;
  const tasks = await JiraSyncTask.find({ state: 'failed' }).sort({ updated_at: 1 }).limit(50).lean();
  for (const task of tasks) {
    try {
      const job = await jiraQueue.getJob(task._id.toString());
      if (job && await job.getState() === 'failed') await job.retry('failed');
      else if (!job) await enqueueJiraSyncTask({
        ticketId: task.ticket_id,
        issueKey: task.issue_key,
        kind: task.kind,
        desiredStatus: task.desired_status,
        commentBody: task.comment_body,
        dedupeKey: task.dedupe_key,
      });
    } catch (error) {
      console.warn(`Jira reconciliation failed for ${task.issue_key}:`, error.message);
    }
  }
}

export function startQueueWorkers() {
  if (!connection || workers.length) return workers;
  const analysisWorker = new bull.Worker('frigga-ticket-analysis', async (job) => {
    const ticket = await Ticket.findById(job.data.ticketId).select('description issue');
    if (!ticket) return { skipped: true };
    const processed = await runTicketAnalysisPipeline(job.data.ticketId, ticket.description || ticket.issue || '');
    if (!processed) throw new Error('Ticket analysis did not complete');
    const updated = await Ticket.findById(job.data.ticketId);
    publishTicketEvent(updated, 'analysis_completed');
    return { ticketId: job.data.ticketId };
  }, { connection, concurrency: 4, lockDuration: 120000 });
  const jiraWorker = new bull.Worker('frigga-jira-sync', (job) => processJiraSyncTask(job.data.taskId), {
    connection,
    concurrency: 3,
    lockDuration: 30000,
  });
  analysisWorker.on('failed', async (job, error) => {
    console.error('Ticket analysis job failed:', error.message);
    if (job && job.attemptsMade >= (job.opts.attempts || 1)) {
      await Ticket.findByIdAndUpdate(job.data.ticketId, {
        $set: { status: 'analysis_failed', needs_triage: true },
        $push: { history: { actor_id: 'system', action: 'analysis_failed', details: error.message.slice(0, 500) } },
      }).catch(() => {});
    }
  });
  jiraWorker.on('failed', (job, error) => {
    console.error(`Jira sync job ${job?.id || 'unknown'} failed:`, error.message);
  });
  analysisWorker.on('error', (error) => console.error('Analysis queue worker error:', error.message));
  jiraWorker.on('error', (error) => console.error('Jira queue worker error:', error.message));
  workers = [analysisWorker, jiraWorker];
  reconciliationTimer = setInterval(() => reconcileFailedJiraTasks().catch((error) => console.error('Jira reconciliation cycle failed:', error.message)), 60_000);
  reconciliationTimer.unref();
  return workers;
}

export async function closeQueue() {
  if (reconciliationTimer) clearInterval(reconciliationTimer);
  await Promise.all(workers.map((worker) => worker.close()));
  workers = [];
  await Promise.all([analysisQueue?.close(), jiraQueue?.close()].filter(Boolean));
  if (connection) await connection.quit();
}
