import { Router } from 'express';
import crypto from 'crypto';
import { Ticket } from '../models/Ticket.js';
import { env } from '../config/env.js';
import { classifyDepartment, runTicketAnalysisPipeline } from '../services/aiService.js';
import { redactSecrets } from '../utils/redact.js';

const router = Router();

function verifyTimingSafeSecret(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided));
  const b = Buffer.from(String(expected));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

router.post('/jira', async (req, res, next) => {
  try {
    if (env.JIRA_WEBHOOK_SECRET) {
      const providedSecret = req.headers['x-jira-webhook-secret'];
      if (!verifyTimingSafeSecret(providedSecret, env.JIRA_WEBHOOK_SECRET)) {
        return res.status(401).json({ error: 'Invalid webhook secret' });
      }
    }

    const payload = req.body || {};
    const issueKey = payload?.issue?.key;
    if (!issueKey || typeof issueKey !== 'string') {
      return res.json({ status: 'ignored' });
    }

    const statusName = String(payload?.issue?.fields?.status?.name || '').toLowerCase();
    let mappedStatus = 'open';
    if (['done', 'resolved', 'closed'].includes(statusName)) {
      mappedStatus = 'resolved';
    } else if (statusName === 'in progress') {
      mappedStatus = 'in_progress';
    }

    await Ticket.updateOne(
      { jira_issue_key: issueKey },
      {
        $set: {
          status: mappedStatus,
          ...(mappedStatus === 'resolved' ? { resolved_at: new Date().toISOString() } : {}),
        },
        $push: {
          history: {
            actor_id: 'jira_webhook',
            action: 'status_synced',
            details: `Jira status '${statusName}' -> '${mappedStatus}'`,
          },
        },
      }
    );

    return res.json({ status: 'success' });
  } catch (error) {
    next(error);
  }
});

// Inbound alert webhook (Datadog / Grafana / CloudWatch)
router.post('/alerts', async (req, res, next) => {
  try {
    if (env.ALERTS_WEBHOOK_SECRET) {
      const provided = req.headers['x-alerts-webhook-secret'];
      if (!verifyTimingSafeSecret(provided, env.ALERTS_WEBHOOK_SECRET)) {
        return res.status(401).json({ error: 'Invalid alerts webhook secret' });
      }
    }

    const { source = 'monitoring', title, description, severity } = req.body || {};
    if (!title && !description) {
      return res.status(400).json({ error: 'Alert title or description is required' });
    }

    const safeTitle = redactSecrets(String(title || `[${source}] Alert`).slice(0, 200));
    const safeDesc = redactSecrets(String(description || title || '').slice(0, 5000));
    const cls = await classifyDepartment(safeDesc);

    const ticket = await Ticket.create({
      title: safeTitle,
      description: safeDesc,
      embedding: `${safeTitle}\n${safeDesc}`,
      department: cls.department,
      classification_confidence: cls.confidence,
      needs_triage: cls.needs_triage,
      severity: ['P1', 'P2', 'P3', 'P4'].includes(severity) ? severity : 'P2',
      status: 'pending_analysis',
      user_id: `alert:${source}`,
      history: [{ actor_id: `alert:${source}`, action: 'created_from_alert', details: safeTitle }],
    });

    const ticketId = ticket._id.toString();
    setImmediate(() => {
      runTicketAnalysisPipeline(ticketId, safeDesc);
    });

    return res.status(201).json({ ticket_id: ticketId, department: cls.department, status: 'pending_analysis' });
  } catch (error) {
    next(error);
  }
});

export default router;
