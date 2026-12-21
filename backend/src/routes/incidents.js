import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { aiRateLimiter } from '../middleware/security.js';
import { requireAnyRole, requireRole } from '../middleware/auth.js';
import { Incident } from '../models/Incident.js';
import { Ticket } from '../models/Ticket.js';
import { RunbookExecution } from '../models/RunbookExecution.js';
import { UserProfile } from '../models/UserProfile.js';
import { env } from '../config/env.js';
import { classifyDepartment, investigateIncident } from '../services/aiService.js';
import { getRunbook, getRunbooks } from '../services/runbooks.js';
import { publishIncidentEvent } from '../services/realtime.js';
import { redactSecrets } from '../utils/redact.js';

const router = Router();
const createSchema = z.object({ title: z.string().trim().min(3).max(200), service: z.string().trim().min(1).max(200), description: z.string().trim().min(3).max(5000), severity: z.enum(['P1', 'P2', 'P3', 'P4']).default('P2') });
const statuses = z.enum(['open', 'investigating', 'resolved']);

function validId(value) { return mongoose.Types.ObjectId.isValid(value); }

async function canAccess(req, incident) {
  if (req.userRole === 'admin') return true;
  if (req.userRole !== 'worker') return false;
  const profile = await UserProfile.findOne({ user_id: req.userId }).select('department role').lean();
  return profile?.role === 'worker' && profile.department === incident.department;
}

async function makeInvestigation(incident) {
  const linked = await Ticket.find({ _id: { $in: incident.ticket_ids || [] }, record_type: { $ne: 'knowledge' } })
    .select('title department status resolution_note suggestions').lean();
  let similar = [];
  try {
    similar = await Ticket.aggregate([
      { $vectorSearch: { index: env.MONGODB_VECTOR_INDEX, path: 'embedding', query: { text: `${incident.title}\n${incident.description}` }, numCandidates: 40, limit: 16 } },
      { $match: { record_type: { $ne: 'knowledge' }, status: { $in: ['resolved', 'in_progress', 'open'] } } },
      { $set: { score: { $meta: 'vectorSearchScore' } } },
      { $match: { score: { $gte: 0.6 } } },
      { $limit: 6 },
      { $project: { title: 1, department: 1, status: 1, resolution_note: 1, suggestions: 1 } },
    ]);
  } catch (error) {
    console.warn('Incident related-ticket search unavailable:', error.message);
  }
  const byId = new Map([...linked, ...similar].map((ticket) => [String(ticket._id), ticket]));
  const related = [...byId.values()].map(({ title, department, status, resolution_note, suggestions }) => ({ title, department, status, resolution_note, suggestions }));
  const report = await investigateIncident(incident, related);
  const stored = { ...report, evidence_count: related.length, generated_at: new Date() };
  await Incident.updateOne({ _id: incident._id }, { $set: { last_investigation: stored, updated_at: new Date() }, $push: { investigation_history: { $each: [stored], $slice: -30 }, timeline: { $each: [{ actor_id: 'system', action: 'ai_investigation_completed', details: `Evidence records used: ${related.length}`, source: 'gemini' }], $slice: -200 } } });
  publishIncidentEvent(incident, 'investigation_completed');
  return stored;
}

router.get('/', requireAnyRole(['admin', 'worker']), async (req, res, next) => {
  try {
    const query = {};
    if (req.userRole === 'worker') {
      const profile = await UserProfile.findOne({ user_id: req.userId }).select('department role').lean();
      if (!profile || profile.role !== 'worker') return res.status(403).json({ error: 'Worker profile required' });
      query.department = profile.department;
    }
    if (req.query.status) query.status = String(req.query.status);
    const incidents = await Incident.find(query).sort({ updated_at: -1 }).limit(100).lean();
    return res.json(incidents.map((incident) => ({ ...incident, id: String(incident._id) })));
  } catch (error) { next(error); }
});

router.get('/runbook-requests', requireRole('admin'), async (_req, res, next) => {
  try {
    const requests = await RunbookExecution.find({ status: 'awaiting_approval' }).sort({ created_at: 1 }).limit(100).lean();
    return res.json(requests);
  } catch (error) { next(error); }
});

router.post('/', requireRole('admin'), async (req, res, next) => {
  try {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten().fieldErrors });
    const safeTitle = redactSecrets(parsed.data.title);
    const safeDescription = redactSecrets(parsed.data.description);
    const classification = await classifyDepartment(`${safeTitle}\n${safeDescription}`);
    const fingerprint = `manual:${new mongoose.Types.ObjectId().toString()}`;
    const incident = await Incident.create({
      fingerprint,
      active_fingerprint: fingerprint,
      title: safeTitle,
      service: redactSecrets(parsed.data.service),
      description: safeDescription,
      department: classification.department,
      severity: parsed.data.severity,
      source: 'manual',
      timeline: [{ actor_id: req.userId, action: 'incident_created', details: 'Incident opened by administrator', source: 'manual' }],
    });
    publishIncidentEvent(incident, 'opened');
    return res.status(201).json({ ...incident.toJSON(), id: incident._id.toString() });
  } catch (error) { next(error); }
});

router.get('/:incidentId', requireAnyRole(['admin', 'worker']), async (req, res, next) => {
  try {
    if (!validId(req.params.incidentId)) return res.status(400).json({ error: 'Invalid incident ID' });
    const incident = await Incident.findById(req.params.incidentId).lean();
    if (!incident) return res.status(404).json({ error: 'Incident not found' });
    if (!await canAccess(req, incident)) return res.status(403).json({ error: 'Incident access denied' });
    const tickets = await Ticket.find({ _id: { $in: incident.ticket_ids || [] }, record_type: { $ne: 'knowledge' } }).select('title status severity department jira_issue_key').lean();
    return res.json({ ...incident, id: String(incident._id), tickets });
  } catch (error) { next(error); }
});

router.patch('/:incidentId/status', requireAnyRole(['admin', 'worker']), async (req, res, next) => {
  try {
    if (!validId(req.params.incidentId)) return res.status(400).json({ error: 'Invalid incident ID' });
    const parsed = statuses.safeParse(req.body?.status);
    if (!parsed.success) return res.status(400).json({ error: 'Status must be open, investigating, or resolved' });
    const incident = await Incident.findById(req.params.incidentId);
    if (!incident) return res.status(404).json({ error: 'Incident not found' });
    if (!await canAccess(req, incident)) return res.status(403).json({ error: 'Incident access denied' });
    const nextStatus = parsed.data;
    try {
      const updated = await Incident.findByIdAndUpdate(incident._id, {
        $set: { status: nextStatus, updated_at: new Date(), ...(nextStatus === 'resolved' ? { resolved_at: new Date() } : { resolved_at: null }), ...(nextStatus === 'resolved' ? {} : { active_fingerprint: incident.fingerprint }) },
        ...(nextStatus === 'resolved' ? { $unset: { active_fingerprint: 1 } } : {}),
        $push: { timeline: { actor_id: req.userId, action: `incident_${nextStatus}`, details: `Status changed from ${incident.status} to ${nextStatus}` } },
      }, { new: true });
      publishIncidentEvent(updated, 'status_changed');
      return res.json(updated.toJSON());
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ error: 'A matching active incident already exists.' });
      throw error;
    }
  } catch (error) { next(error); }
});

router.post('/:incidentId/investigation', requireAnyRole(['admin', 'worker']), aiRateLimiter, async (req, res, next) => {
  try {
    if (!validId(req.params.incidentId)) return res.status(400).json({ error: 'Invalid incident ID' });
    const incident = await Incident.findById(req.params.incidentId);
    if (!incident) return res.status(404).json({ error: 'Incident not found' });
    if (!await canAccess(req, incident)) return res.status(403).json({ error: 'Incident access denied' });
    const report = await makeInvestigation(incident);
    return res.json(report);
  } catch (error) { next(error); }
});

router.get('/:incidentId/runbooks', requireAnyRole(['admin', 'worker']), async (req, res, next) => {
  try {
    if (!validId(req.params.incidentId)) return res.status(400).json({ error: 'Invalid incident ID' });
    const incident = await Incident.findById(req.params.incidentId).lean();
    if (!incident) return res.status(404).json({ error: 'Incident not found' });
    if (!await canAccess(req, incident)) return res.status(403).json({ error: 'Incident access denied' });
    const executions = await RunbookExecution.find({ incident_id: incident._id }).sort({ created_at: -1 }).lean();
    return res.json({ runbooks: getRunbooks(incident.department), executions });
  } catch (error) { next(error); }
});

router.post('/:incidentId/runbooks/:runbookKey/requests', requireAnyRole(['admin', 'worker']), async (req, res, next) => {
  try {
    if (!validId(req.params.incidentId)) return res.status(400).json({ error: 'Invalid incident ID' });
    const incident = await Incident.findById(req.params.incidentId);
    if (!incident) return res.status(404).json({ error: 'Incident not found' });
    if (!await canAccess(req, incident)) return res.status(403).json({ error: 'Incident access denied' });
    const runbook = getRunbook(incident.department, req.params.runbookKey);
    if (!runbook) return res.status(404).json({ error: 'Runbook not found' });
    const execution = await RunbookExecution.create({
      incident_id: incident._id,
      runbook_key: runbook.key,
      title: runbook.title,
      requested_by: req.userId,
      status: 'awaiting_approval',
      timeline: [{ actor_id: req.userId, action: 'requested', details: runbook.mode === 'automated-safe' ? 'Requested safe AI evidence review' : 'Requested guided manual runbook' }],
    });
    return res.status(201).json(execution.toJSON());
  } catch (error) { next(error); }
});

router.post('/runbook-requests/:requestId/approve', requireRole('admin'), async (req, res, next) => {
  try {
    if (!validId(req.params.requestId)) return res.status(400).json({ error: 'Invalid runbook request ID' });
    const execution = await RunbookExecution.findOneAndUpdate(
      { _id: req.params.requestId, status: 'awaiting_approval' },
      { $set: { status: 'approved', approved_by: req.userId, updated_at: new Date() }, $push: { timeline: { actor_id: req.userId, action: 'approved', details: 'Administrator approved the runbook request' } } },
      { new: true },
    );
    if (!execution) return res.status(404).json({ error: 'Pending runbook request not found' });
    if (execution.runbook_key === 'evidence-review') {
      const incident = await Incident.findById(execution.incident_id);
      if (!incident) return res.status(404).json({ error: 'Incident not found' });
      const report = await makeInvestigation(incident);
      execution.status = 'completed';
      execution.completed_by = 'system:gemini';
      execution.notes = `Evidence review complete with confidence ${(report.confidence * 100).toFixed(0)}%.`;
      execution.timeline.push({ actor_id: 'system:gemini', action: 'completed', details: execution.notes });
      await execution.save();
    }
    return res.json(execution.toJSON());
  } catch (error) { next(error); }
});

router.post('/runbook-requests/:requestId/complete', requireAnyRole(['admin', 'worker']), async (req, res, next) => {
  try {
    if (!validId(req.params.requestId)) return res.status(400).json({ error: 'Invalid runbook request ID' });
    const execution = await RunbookExecution.findById(req.params.requestId);
    if (!execution || execution.status !== 'approved') return res.status(404).json({ error: 'Approved manual runbook not found' });
    const incident = await Incident.findById(execution.incident_id);
    if (!incident || !await canAccess(req, incident)) return res.status(403).json({ error: 'Incident access denied' });
    if (execution.runbook_key === 'evidence-review') return res.status(409).json({ error: 'AI evidence review completes automatically after approval' });
    const notes = redactSecrets(String(req.body?.notes || '').trim());
    if (!notes) return res.status(400).json({ error: 'Record the runbook findings before completing it' });
    const updated = await RunbookExecution.findOneAndUpdate(
      { _id: execution._id, status: 'approved' },
      { $set: { status: 'completed', completed_by: req.userId, notes, updated_at: new Date() }, $push: { timeline: { actor_id: req.userId, action: 'completed', details: notes } } },
      { new: true },
    );
    return res.json(updated.toJSON());
  } catch (error) { next(error); }
});

router.post('/runbook-requests/:requestId/reject', requireRole('admin'), async (req, res, next) => {
  try {
    if (!validId(req.params.requestId)) return res.status(400).json({ error: 'Invalid runbook request ID' });
    const updated = await RunbookExecution.findOneAndUpdate(
      { _id: req.params.requestId, status: 'awaiting_approval' },
      { $set: { status: 'rejected', approved_by: req.userId, updated_at: new Date() }, $push: { timeline: { actor_id: req.userId, action: 'rejected', details: redactSecrets(String(req.body?.reason || 'Rejected by administrator')).slice(0, 3000) } } },
      { new: true },
    );
    if (!updated) return res.status(404).json({ error: 'Pending runbook request not found' });
    return res.json(updated.toJSON());
  } catch (error) { next(error); }
});

export default router;
