import { Router } from 'express';
import crypto from 'crypto';
import { Ticket } from '../models/Ticket.js';
import { env } from '../config/env.js';
import { ingestMonitoringPayload } from '../services/incidentService.js';
import { publishTicketEvent } from '../services/realtime.js';

const router = Router();

function verifyTimingSafeSecret(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided)); const b = Buffer.from(String(expected));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

router.post('/jira', async (req, res, next) => {
  try {
    if (env.JIRA_WEBHOOK_SECRET && !verifyTimingSafeSecret(req.headers['x-jira-webhook-secret'], env.JIRA_WEBHOOK_SECRET)) return res.status(401).json({ error: 'Invalid webhook secret' });
    const issueKey = req.body?.issue?.key;
    if (!issueKey || typeof issueKey !== 'string') return res.json({ status: 'ignored' });
    const statusName = String(req.body?.issue?.fields?.status?.name || '').toLowerCase();
    const status = ['done', 'resolved', 'closed'].includes(statusName) ? 'resolved' : statusName === 'in progress' ? 'in_progress' : 'open';
    const ticket = await Ticket.findOneAndUpdate({ jira_issue_key: issueKey }, { $set: { status, ...(status === 'resolved' ? { resolved_at: new Date() } : {}) }, $push: { history: { actor_id: 'jira_webhook', action: 'status_synced', details: `Jira status '${statusName}' -> '${status}'` } } }, { new: true });
    if (ticket) publishTicketEvent(ticket, 'jira_status_synced');
    return res.json({ status: ticket ? 'success' : 'ignored' });
  } catch (error) { next(error); }
});

async function acceptMonitoring(req, res, next, source) {
  try {
    const expected = env.ALERTS_WEBHOOK_SECRET;
    const provided = req.headers['x-alerts-webhook-secret'] || req.headers['x-webhook-secret'] || String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!verifyTimingSafeSecret(provided, expected)) return res.status(expected ? 401 : 503).json({ error: expected ? 'Invalid alerts webhook secret' : 'Alerts webhook secret is not configured' });
    const results = await ingestMonitoringPayload(req.body, source);
    return res.status(202).json({ accepted: results.length, incidents: results.map(({ incident, created, duplicate, recovered }) => ({ id: incident?._id?.toString() || null, created: Boolean(created), duplicate: Boolean(duplicate), recovered: Boolean(recovered) })) });
  } catch (error) { next(error); }
}

router.post('/alerts', (req, res, next) => acceptMonitoring(req, res, next, 'monitoring'));
router.post('/datadog', (req, res, next) => acceptMonitoring(req, res, next, 'datadog'));
router.post('/grafana', (req, res, next) => acceptMonitoring(req, res, next, 'grafana'));
router.post('/cloudwatch', (req, res, next) => acceptMonitoring(req, res, next, 'cloudwatch'));

export default router;
