import { Router } from 'express';
import mongoose from 'mongoose';
import axios from 'axios';
import { z } from 'zod';
import { Ticket } from '../models/Ticket.js';
import { verifyToken, requireAnyRole, requireRole, getClerkUser } from '../middleware/auth.js';
import { aiRateLimiter } from '../middleware/security.js';
import { getRedis } from '../config/redis.js';
import { env } from '../config/env.js';
import { updateTicketSearchText } from '../services/aiService.js';
import { createAndAnalyzeTicket } from '../services/ticketWorkflow.js';
import { addJiraComment, syncTicketStatusToJira } from '../services/jiraSync.js';
import { enqueueJiraSyncTask } from '../services/jobQueue.js';
import { publishTicketEvent } from '../services/realtime.js';
import { redactSecrets } from '../utils/redact.js';
import { normalizeDepartment } from '../utils/sla.js';
import { UserProfile } from '../models/UserProfile.js';

const router = Router();

async function canViewTicket(userId, ticket) {
  if (ticket.record_type === 'knowledge') return false;
  const profile = await UserProfile.findOne({ user_id: userId }).select('role department');
  if (!profile) {
    const user = await getClerkUser(userId);
    return user?.public_metadata?.role === 'admin';
  }
  if (profile.role === 'admin') return true;
  if (profile.role === 'worker') return profile.department === ticket.department;
  return ticket.user_id === userId;
}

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

    const normalizedDepartment = rawDept ? normalizeDepartment(rawDept) : undefined;
    const { ticket, classification } = await createAndAnalyzeTicket({
      userId: req.userId,
      title: safeTitle,
      description: safeDesc,
      department: normalizedDepartment,
      source: 'ticket form',
    });
    const ticketId = ticket._id.toString();
    publishTicketEvent(ticket, 'created');

    const redis = getRedis();
    if (redis) {
      await redis.del(`tickets:${req.userId}`).catch(() => {});
    }

    return res.status(201).json({
      ticket_id: ticketId,
      status: 'pending_analysis',
      department: classification.department,
      needs_triage: classification.needs_triage,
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

router.get('/worker/summary', verifyToken, requireRole('worker'), async (req, res, next) => {
  try {
    const profile = await UserProfile.findOne({ user_id: req.userId }).lean();
    if (!profile || profile.role !== 'worker') return res.status(403).json({ error: 'Worker profile required' });
    const [resolved, active] = await Promise.all([
      Ticket.find({ assignee_id: req.userId, status: 'resolved' }).select('resolved_at created_at').lean(),
      Ticket.find({
        department: profile.department,
        $or: [
          { status: 'open' },
          { assignee_id: req.userId, status: { $in: ['in_progress', 'pending_analysis'] } },
        ],
      })
        .sort({ created_at: -1 }).limit(100),
    ]);
    const now = new Date();
    const months = Array.from({ length: 6 }, (_, offset) => {
      const date = new Date(now.getFullYear(), now.getMonth() - 5 + offset, 1);
      return { key: `${date.getFullYear()}-${date.getMonth()}`, label: date.toLocaleString('en', { month: 'short' }), resolved: 0 };
    });
    for (const ticket of resolved) {
      const date = new Date(ticket.resolved_at || '');
      if (Number.isNaN(date.getTime())) continue;
      const point = months.find((month) => month.key === `${date.getFullYear()}-${date.getMonth()}`);
      if (point) point.resolved += 1;
    }
    return res.json({ resolved_total: resolved.length, active_total: active.length, monthly: months, active_tickets: active.map((ticket) => ticket.toJSON()) });
  } catch (error) {
    next(error);
  }
});

// GET /tickets/department/:dept
router.get('/department/:dept', verifyToken, requireAnyRole(['worker', 'admin']), async (req, res, next) => {
  try {
    const dept = normalizeDepartment(req.params.dept);
    if (req.userRole === 'worker') {
      const profile = await UserProfile.findOne({ user_id: req.userId }).select('department role');
      if (!profile || profile.department !== dept) return res.status(403).json({ error: 'Department access denied' });
    }
    const { status, severity, page, limit } = req.query;
    const query = { department: dept, record_type: { $ne: 'knowledge' } };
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
    if (!await canViewTicket(req.userId, ticket)) return res.status(403).json({ error: 'Ticket access denied' });

    return res.json(ticket.toJSON());
  } catch (error) {
    next(error);
  }
});

// PATCH /tickets/:ticketId/status - department workers can claim, resolve, or reopen their tickets.
router.patch('/:ticketId/status', verifyToken, requireRole('worker'), async (req, res, next) => {
  try {
    const { ticketId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }

    const requestedStatus = z.enum(['open', 'in_progress', 'resolved']).safeParse(req.body?.status);
    if (!requestedStatus.success) {
      return res.status(400).json({ error: 'Status must be open, in_progress, or resolved' });
    }

    const profile = await UserProfile.findOne({ user_id: req.userId }).select('role department');
    if (!profile || profile.role !== 'worker') {
      return res.status(403).json({ error: 'Worker profile required' });
    }

    const ticket = await Ticket.findById(ticketId);
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
    if (ticket.record_type === 'knowledge') return res.status(404).json({ error: 'Ticket not found' });
    if (ticket.department !== profile.department) {
      return res.status(403).json({ error: 'Ticket is outside your department' });
    }

    const nextStatus = requestedStatus.data;
    const now = new Date().toISOString();
    const update = { $set: { status: nextStatus }, $push: { history: {
      actor_id: req.userId,
      action: nextStatus === 'resolved' ? 'resolved' : nextStatus === 'in_progress' ? 'accepted' : 'reopened',
      details: `Status changed from ${ticket.status} to ${nextStatus}`,
      timestamp: now,
    } } };

    if (nextStatus === 'in_progress') {
      if (ticket.status !== 'open' || (ticket.assignee_id && ticket.assignee_id !== req.userId)) {
        return res.status(409).json({ error: 'This ticket is no longer available to claim' });
      }
      update.$set.assignee_id = req.userId;
      update.$set.first_responded_at = ticket.first_responded_at || now;
      try {
        const user = await getClerkUser(req.userId);
        const email = user?.email_addresses?.find((entry) => entry.id === user.primary_email_address_id)?.email_address;
        if (email) update.$set.assignee_email = email;
      } catch (error) {
        console.warn('Could not load worker email for ticket assignment:', error.message);
      }
    } else if (nextStatus === 'resolved') {
      if (ticket.status !== 'in_progress' || ticket.assignee_id !== req.userId) {
        return res.status(409).json({ error: 'Claim this ticket before marking it done' });
      }
      update.$set.resolved_at = now;
    } else {
      if (!['in_progress', 'resolved'].includes(ticket.status) || ticket.assignee_id !== req.userId) {
        return res.status(409).json({ error: 'Only the assigned worker can return this ticket to received' });
      }
      update.$set.resolved_at = null;
      update.$unset = { assignee_id: 1, assignee_email: 1 };
    }

    const updated = await Ticket.findOneAndUpdate(
      { _id: ticketId, record_type: { $ne: 'knowledge' }, department: profile.department, status: ticket.status },
      update,
      { new: true },
    );
    if (!updated) return res.status(409).json({ error: 'Ticket changed while you were updating it. Refresh and try again.' });
    if (updated.jira_issue_key) {
      try {
        const queued = await enqueueJiraSyncTask({
          ticketId: updated._id,
          issueKey: updated.jira_issue_key,
          kind: 'status',
          desiredStatus: nextStatus,
          dedupeKey: `status:${updated._id}:${now}:${nextStatus}`,
        });
        if (queued) updated.jira_sync = 'pending';
        else {
          await syncTicketStatusToJira(updated.jira_issue_key, nextStatus);
          updated.jira_sync = 'synced';
        }
        await Ticket.updateOne({ _id: updated._id }, { $set: { jira_sync: updated.jira_sync } });
      } catch (jiraError) {
        console.warn(`Jira status sync failed for ${updated.jira_issue_key}:`, jiraError.message);
        await Ticket.updateOne({ _id: updated._id }, { $set: { jira_sync: 'failed' } });
        updated.jira_sync = 'failed';
      }
    }
    const redis = getRedis();
    if (redis) await redis.del(`tickets:${updated.user_id}`).catch(() => {});
    publishTicketEvent(updated, 'status_changed');
    return res.json(updated.toJSON());
  } catch (error) {
    next(error);
  }
});

// POST /tickets/:ticketId/accept (Atomic + Idempotent)
router.post('/:ticketId/accept', verifyToken, requireRole('worker'), async (req, res, next) => {
  try {
    const { ticketId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }

    const profile = await UserProfile.findOne({ user_id: req.userId }).select('department role');
    const target = await Ticket.findById(ticketId).select('department record_type');
    if (target?.record_type === 'knowledge') return res.status(404).json({ error: 'Ticket not found' });
    if (!profile || profile.role !== 'worker' || !target || profile.department !== target.department) {
      return res.status(403).json({ error: 'Ticket is outside your department' });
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
      { _id: ticketId, record_type: { $ne: 'knowledge' }, status: 'open' },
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

    if (jiraKey) {
      try {
        const queued = await enqueueJiraSyncTask({
          ticketId: claimed._id,
          issueKey: jiraKey,
          kind: 'status',
          desiredStatus: 'in_progress',
          dedupeKey: `claim:${claimed._id}:${claimed.first_responded_at}`,
        });
        if (queued) jiraSync = 'pending';
        else {
          await syncTicketStatusToJira(jiraKey, 'in_progress');
          jiraSync = 'synced';
        }
      } catch (err) {
        console.warn(`Jira claim status sync failed for ${jiraKey}:`, err.message);
        jiraSync = 'failed';
      }
      await Ticket.findByIdAndUpdate(ticketId, { $set: { jira_sync: jiraSync } });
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
    const ticket = await Ticket.findById(ticketId);
    if (!ticket) return res.status(404).json({ error: 'Not found' });
    if (!await canViewTicket(req.userId, ticket)) return res.status(403).json({ error: 'Ticket access denied' });
    const profile = await UserProfile.findOne({ user_id: req.userId }).select('role');
    const authorRole = profile.role === 'worker' ? 'engineer' : profile.role;

    const updated = await Ticket.findOneAndUpdate(
      { _id: ticketId, record_type: { $ne: 'knowledge' } },
      {
        $push: {
          comments: {
            author_id: req.userId,
            author_role: authorRole,
            body,
          },
          history: { actor_id: req.userId, action: 'commented', details: 'Added comment' },
        },
      },
      { new: true }
    );
    if (!updated) return res.status(404).json({ error: 'Not found' });
    if (updated.jira_issue_key) {
      try {
        const commentId = updated.comments[updated.comments.length - 1]?._id?.toString() || new Date().toISOString();
        const queued = await enqueueJiraSyncTask({
          ticketId: updated._id,
          issueKey: updated.jira_issue_key,
          kind: 'comment',
          commentBody: body,
          dedupeKey: `comment:${updated._id}:${commentId}`,
        });
        if (queued) updated.jira_sync = 'pending';
        else {
          await addJiraComment(updated.jira_issue_key, body);
          updated.jira_sync = 'synced';
        }
        await Ticket.updateOne({ _id: updated._id }, { $set: { jira_sync: updated.jira_sync } });
      } catch (jiraError) {
        console.warn(`Jira comment sync failed for ${updated.jira_issue_key}:`, jiraError.message);
        await Ticket.updateOne({ _id: updated._id }, { $set: { jira_sync: 'failed' } });
        updated.jira_sync = 'failed';
      }
    }
    publishTicketEvent(updated, 'comment_added');
    return res.status(201).json(updated.toJSON());
  } catch (error) {
    next(error);
  }
});

// POST /tickets/:ticketId/resolve
router.post('/:ticketId/resolve', verifyToken, requireRole('worker'), async (req, res, next) => {
  try {
    const { ticketId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }
    const resolutionNote = redactSecrets(String(req.body?.resolution_note || '').trim());
    const addToKb = Boolean(req.body?.addToKb);

    const profile = await UserProfile.findOne({ user_id: req.userId }).select('department role');
    if (!profile || profile.role !== 'worker') return res.status(403).json({ error: 'Worker access required' });
    const updated = await Ticket.findOneAndUpdate(
      { _id: ticketId, record_type: { $ne: 'knowledge' }, department: profile.department, assignee_id: req.userId, status: 'in_progress' },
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
    publishTicketEvent(updated, 'resolved');

    // Cascade resolve to duplicate child tickets
    await Ticket.updateMany(
      { parent_ticket_id: ticketId },
      {
        $set: { status: 'resolved', resolution_note: resolutionNote, resolved_at: new Date().toISOString() },
      }
    );

    if (addToKb && resolutionNote) {
      await updateTicketSearchText({
        ticketId,
        title: updated.title || 'Resolved Issue',
        content: `Problem: ${updated.description}\nResolution: ${resolutionNote}`,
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
    const updated = await Ticket.findOneAndUpdate(
      { _id: ticketId, record_type: { $ne: 'knowledge' } },
      {
        $set: { status: 'open', resolved_at: null },
        $push: { history: { actor_id: req.userId, action: 'reopened', details: 'Ticket reopened' } },
      },
      { new: true }
    );
    if (!updated) return res.status(404).json({ error: 'Not found' });
    publishTicketEvent(updated, 'reopened');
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
    await Ticket.findOneAndUpdate({ _id: ticketId, record_type: { $ne: 'knowledge' } }, {
      $set: { parent_ticket_id: parentTicketId, status: 'closed' },
      $push: { history: { actor_id: req.userId, action: 'merged', details: `Merged into ${parentTicketId}` } },
    });
    const parent = await Ticket.findOneAndUpdate(
      { _id: parentTicketId, record_type: { $ne: 'knowledge' } },
      { $inc: { affected_users_count: 1 } },
      { new: true }
    );
    return res.json({ status: 'merged', parent: parent?.toJSON() });
  } catch (error) {
    next(error);
  }
});

export default router;
