import axios from 'axios';
import { Ticket } from '../models/Ticket.js';
import { env } from '../config/env.js';
import { runTicketAnalysisPipeline } from './aiService.js';
import { isDurableQueueConfigured } from './jobQueue.js';

export async function notifySlack(text) {
  if (!env.SLACK_WEBHOOK_URL) return;
  try {
    await axios.post(env.SLACK_WEBHOOK_URL, { text }, { timeout: 5000 });
  } catch (err) {
    console.warn('Slack notification failed:', err.message);
  }
}

export async function runSweeperCycle() {
  const twoMinsAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();

  // 1. Retry stuck pending_analysis tickets (max 3 retries -> analysis_failed)
  const stuckTickets = isDurableQueueConfigured() ? [] : await Ticket.find({
    status: 'pending_analysis',
    created_at: { $lt: twoMinsAgo },
  }).limit(10);

  for (const ticket of stuckTickets) {
    if ((ticket.analysis_retries || 0) >= 3) {
      await Ticket.findByIdAndUpdate(ticket._id, {
        $set: { status: 'analysis_failed', needs_triage: true },
        $push: {
          history: {
            actor_id: 'system',
            action: 'analysis_failed',
            details: 'Max analysis retries exceeded',
          },
        },
      });
    } else {
      await runTicketAnalysisPipeline(ticket._id.toString(), ticket.description || ticket.issue || '');
    }
  }

  // 2. Flag SLA breaches
  const nowIso = new Date().toISOString();
  const breached = await Ticket.find({
    status: { $in: ['open', 'in_progress'] },
    sla_breached: false,
    sla_due_at: { $lt: nowIso },
  }).limit(20);

  for (const t of breached) {
    await Ticket.findByIdAndUpdate(t._id, { $set: { sla_breached: true } });
    await notifySlack(`:rotating_light: SLA Breached for ${t.severity} ticket ${t._id}: ${t.title}`);
  }
}

export function startSweeper(intervalMs = 60000) {
  const timer = setInterval(() => {
    runSweeperCycle().catch((err) => console.error('Sweeper error:', err.message));
  }, intervalMs);
  timer.unref();
  return timer;
}
