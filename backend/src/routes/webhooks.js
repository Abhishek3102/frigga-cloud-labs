import { Router } from 'express';
import { Ticket } from '../models/Ticket.js';
import { env } from '../config/env.js';

const router = Router();

router.post('/jira', async (req, res, next) => {
  try {
    // Optional webhook secret verification
    if (env.JIRA_WEBHOOK_SECRET) {
      const providedSecret = req.headers['x-jira-webhook-secret'];
      if (providedSecret !== env.JIRA_WEBHOOK_SECRET) {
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
      { $set: { status: mappedStatus } }
    );

    return res.json({ status: 'success' });
  } catch (error) {
    next(error);
  }
});

export default router;
