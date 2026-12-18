import { Router } from 'express';
import mongoose from 'mongoose';
import axios from 'axios';
import { z } from 'zod';
import { Ticket } from '../models/Ticket.js';
import { verifyToken } from '../middleware/auth.js';
import { aiRateLimiter } from '../middleware/security.js';
import { getRedis } from '../config/redis.js';
import { env } from '../config/env.js';
import { classifyDepartment, runTicketAnalysisPipeline, embedKbArticle } from '../services/aiService.js';
import { redactSecrets } from '../utils/redact.js';
import { normalizeDepartment } from '../utils/sla.js';

const router = Router();

const createTicketSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: z.string().trim().min(1, 'Description is required').max(5000),
  department: z.string().trim().max(50).optional().nullable(),
});

// POST /tickets
router.post('/', verifyToken, aiRateLimiter, async (req, res, next) => {
  try {
    const parsed = createTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const safeTitle = redactSecrets(parsed.data.title);
    const safeDesc = redactSecrets(parsed.data.description);
    const rawDept = parsed.data.department;

    let department;
    let confidence = 1;
    let needsTriage = false;

    if (rawDept) {
      department = normalizeDepartment(rawDept);
    } else {
      const cls = await classifyDepartment(safeDesc);
      department = cls.department;
      confidence = cls.confidence;
      needsTriage = cls.needs_triage;
    }

    const ticket = await Ticket.create({
      title: safeTitle,
      description: safeDesc,
      department,
      classification_confidence: confidence,
      needs_triage: needsTriage,
      status: 'pending_analysis',
      user_id: req.userId,
      created_at: new Date().toISOString(),
      history: [{ actor_id: req.userId, action: 'created', details: `Routed to ${department}` }],
    });

    const ticketId = ticket._id.toString();

    setImmediate(() => {
      runTicketAnalysisPipeline(ticketId, safeDesc);
    });

    const redis = getRedis();
    if (redis) {
      await redis.del(`tickets:${req.userId}`).catch(() => {});
    }

    return res.status(201).json({
      ticket_id: ticketId,
      status: 'pending_analysis',
      department,
      needs_triage: needsTriage,
    });
  } catch (error) {
    next(error);
  }
});

// GET /tickets (with optional pagination, filters, search)
router.get('/', verifyToken, async (req, res, next) => {
  try {
    const { status, severity, search, page, limit } = req.query;
    const hasFilters = status || severity || search || page || limit;

    const redis = getRedis();
    const cacheKey = `tickets:${req.userId}`;
    if (!hasFilters && redis) {
      const cached = await redis.get(cacheKey).catch(() => null);
      if (cached) {
        return res.json(typeof cached === 'string' ? JSON.parse(cached) : cached);
      }
    }

    const query = { user_id: req.userId };
    if (status) query.status = String(status);
    if (severity) query.severity = String(severity).toUpperCase();
    if (search) {
      const regex = new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ title: regex }, { description: regex }];
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 100));

    const tickets = await Ticket.find(query)
      .sort({ created_at: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum);

    const formatted = tickets.map((t) => t.toJSON());

    if (!hasFilters && redis) {
      await redis.set(cacheKey, JSON.stringify(formatted), { ex: 60 }).catch(() => {});
    }

    return res.json(formatted);
  } catch (error) {
    next(error);
  }
});

// GET /tickets/department/:dept
router.get('/department/:dept', verifyToken, async (req, res, next) => {
  try {
    const dept = normalizeDepartment(req.params.dept);
    const { status, severity, page, limit } = req.query;
    const query = { department: dept };
    if (status) query.status = String(status);
    if (severity) query.severity = String(severity).toUpperCase();

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 100));

    const tickets = await Ticket.find(query)
      .sort({ created_at: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum);

    return res.json(tickets.map((t) => t.toJSON()));
  } catch (error) {
    next(error);
  }
});

// GET /tickets/:ticketId
router.get('/:ticketId', verifyToken, async (req, res, next) => {
  try {
    const { ticketId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }

    const ticket = await Ticket.findById(ticketId);
    if (!ticket) {
      return res.status(404).json({ error: 'Not found' });
    }

    return res.json(ticket.toJSON());
  } catch (error) {
    next(error);
  }
});

// POST /tickets/:ticketId/accept (Atomic + Idempotent)
router.post('/:ticketId/accept', verifyToken, async (req, res, next) => {
  try {
    const { ticketId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }

    // Fetch engineer email from Clerk (no fake fallback)
    let userEmail = null;
    if (env.CLERK_SECRET_KEY) {
      try {
        const clerkRes = await axios.get(`https://api.clerk.com/v1/users/${req.userId}`, {
          headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
          timeout: 5000,
        });
        const emailAddresses = clerkRes.data?.email_addresses;
        if (Array.isArray(emailAddresses) && emailAddresses.length > 0) {
          userEmail = emailAddresses[0].email_address;
        }
      } catch (err) {
        console.warn('Failed to fetch Clerk user:', err.message);
      }
    }

    // Atomic claim: only one engineer can transition from 'open' -> 'in_progress'
    const claimed = await Ticket.findOneAndUpdate(
      { _id: ticketId, status: 'open' },
      {
        $set: {
          status: 'in_progress',
          assignee_id: req.userId,
          ...(userEmail ? { assignee_email: userEmail } : {}),
          first_responded_at: new Date().toISOString(),
        },
        $push: {
          history: {
            actor_id: req.userId,
            action: 'accepted',
            details: userEmail ? `Accepted by ${userEmail}` : `Accepted by ${req.userId}`,
          },
        },
      },
      { new: true }
    );

    if (!claimed) {
      const existing = await Ticket.findById(ticketId);
      if (!existing) return res.status(404).json({ error: 'Not found' });
      return res.status(409).json({
        error: `Ticket already ${existing.status}`,
        jira_issue_key: existing.jira_issue_key || null,
      });
    }

    // Idempotent Jira creation
    let jiraKey = claimed.jira_issue_key || null;
    let jiraSync = 'none';

    if (!jiraKey && env.JIRA_DOMAIN && env.JIRA_USER_EMAIL && env.JIRA_API_TOKEN && env.JIRA_PROJECT_KEY) {
      const jiraUrl = `${env.JIRA_DOMAIN.replace(/\/+$/, '')}/rest/api/3/issue`;
      const authHeader = Buffer.from(`${env.JIRA_USER_EMAIL}:${env.JIRA_API_TOKEN}`).toString('base64');
      const category = claimed.analysis?.category || 'Issue';
      const desc = claimed.description || claimed.issue || '';

      try {
        const jiraRes = await axios.post(
          jiraUrl,
          {
            fields: {
              project: { key: env.JIRA_PROJECT_KEY },
              summary: `[${category}] ${desc.slice(0, 50)}...`,
              description: {
                type: 'doc',
                version: 1,
                content: [{ type: 'paragraph', content: [{ type: 'text', text: desc }] }],
              },
              issuetype: { name: 'Task' },
            },
          },
          {
            headers: { Authorization: `Basic ${authHeader}`, 'Content-Type': 'application/json' },
            timeout: 8000,
          }
        );
        jiraKey = jiraRes.data?.key || null;
        jiraSync = jiraKey ? 'synced' : 'failed';
      } catch (err) {
        console.warn('Jira creation failed:', err.message);
        jiraSync = 'failed';
      }

      await Ticket.findByIdAndUpdate(ticketId, {
        $set: { ...(jiraKey ? { jira_issue_key: jiraKey } : {}), jira_sync: jiraSync },
      });
    }

    return res.json({
      status: 'success',
      assignee_id: req.userId,
      assignee_email: userEmail,
      jira_issue_key: jiraKey,
      jira_sync: jiraSync,
    });
  } catch (error) {
    next(error);
  }
});

// POST /tickets/:ticketId/comments
router.post('/:ticketId/comments', verifyToken, async (req, res, next) => {
  try {
    const { ticketId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }
    const body = redactSecrets(String(req.body?.body || '').trim());
    if (!body) return res.status(400).json({ error: 'Comment body is required' });

    const updated = await Ticket.findByIdAndUpdate(
      ticketId,
      {
        $push: {
          comments: {
            author_id: req.userId,
            author_role: req.body?.author_role || 'user',
            body,
          },
          history: { actor_id: req.userId, action: 'commented', details: 'Added comment' },
        },
      },
      { new: true }
    );
    if (!updated) return res.status(404).json({ error: 'Not found' });
    return res.status(201).json(updated.toJSON());
  } catch (error) {
    next(error);
  }
});

// POST /tickets/:ticketId/resolve
router.post('/:ticketId/resolve', verifyToken, async (req, res, next) => {
  try {
    const { ticketId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }
    const resolutionNote = redactSecrets(String(req.body?.resolution_note || '').trim());
    const addToKb = Boolean(req.body?.addToKb);

    const updated = await Ticket.findByIdAndUpdate(
      ticketId,
      {
        $set: {
          status: 'resolved',
          resolution_note: resolutionNote,
          resolved_at: new Date().toISOString(),
        },
        $push: {
          history: { actor_id: req.userId, action: 'resolved', details: resolutionNote },
        },
      },
      { new: true }
    );
    if (!updated) return res.status(404).json({ error: 'Not found' });

    // Cascade resolve to duplicate child tickets
    await Ticket.updateMany(
      { parent_ticket_id: ticketId },
      {
        $set: { status: 'resolved', resolution_note: resolutionNote, resolved_at: new Date().toISOString() },
      }
    );

    if (addToKb && resolutionNote) {
      await embedKbArticle({
        title: updated.title || 'Resolved Issue',
        content: `Problem: ${updated.description}\nResolution: ${resolutionNote}`,
        source: 'ticket',
        approved: false,
      }).catch(() => {});
    }

    return res.json(updated.toJSON());
  } catch (error) {
    next(error);
  }
});

// POST /tickets/:ticketId/reopen
router.post('/:ticketId/reopen', verifyToken, async (req, res, next) => {
  try {
    const { ticketId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }
    const updated = await Ticket.findByIdAndUpdate(
      ticketId,
      {
        $set: { status: 'open', resolved_at: null },
        $push: { history: { actor_id: req.userId, action: 'reopened', details: 'Ticket reopened' } },
      },
      { new: true }
    );
    if (!updated) return res.status(404).json({ error: 'Not found' });
    return res.json(updated.toJSON());
  } catch (error) {
    next(error);
  }
});

// POST /tickets/:ticketId/merge
router.post('/:ticketId/merge', verifyToken, async (req, res, next) => {
  try {
    const { ticketId } = req.params;
    const { parentTicketId } = req.body || {};
    if (!mongoose.Types.ObjectId.isValid(ticketId) || !mongoose.Types.ObjectId.isValid(parentTicketId)) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }
    await Ticket.findByIdAndUpdate(ticketId, {
      $set: { parent_ticket_id: parentTicketId, status: 'closed' },
      $push: { history: { actor_id: req.userId, action: 'merged', details: `Merged into ${parentTicketId}` } },
    });
    const parent = await Ticket.findByIdAndUpdate(
      parentTicketId,
      { $inc: { affected_users_count: 1 } },
      { new: true }
    );
    return res.json({ status: 'merged', parent: parent?.toJSON() });
  } catch (error) {
    next(error);
  }
});

export default router;
