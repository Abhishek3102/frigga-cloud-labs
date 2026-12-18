import { Router } from 'express';
import mongoose from 'mongoose';
import axios from 'axios';
import { z } from 'zod';
import { Ticket } from '../models/Ticket.js';
import { verifyToken } from '../middleware/auth.js';
import { aiRateLimiter } from '../middleware/security.js';
import { getRedis } from '../config/redis.js';
import { env } from '../config/env.js';
import { classifyDepartment, runTicketAnalysisPipeline } from '../services/aiService.js';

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

    const { title, description, department: rawDept } = parsed.data;
    const department = rawDept ? rawDept.toLowerCase() : await classifyDepartment(description);

    const ticket = await Ticket.create({
      title,
      description,
      department,
      status: 'pending_analysis',
      user_id: req.userId,
      created_at: new Date().toISOString(),
    });

    const ticketId = ticket._id.toString();

    // Run AI analysis in background without blocking response
    setImmediate(() => {
      runTicketAnalysisPipeline(ticketId, description);
    });

    // Invalidate Redis cache
    const redis = getRedis();
    if (redis) {
      await redis.del(`tickets:${req.userId}`).catch(() => {});
    }

    return res.status(201).json({
      ticket_id: ticketId,
      status: 'pending_analysis',
      department,
    });
  } catch (error) {
    next(error);
  }
});

// GET /tickets
router.get('/', verifyToken, async (req, res, next) => {
  try {
    const redis = getRedis();
    const cacheKey = `tickets:${req.userId}`;

    if (redis) {
      const cached = await redis.get(cacheKey).catch(() => null);
      if (cached) {
        return res.json(typeof cached === 'string' ? JSON.parse(cached) : cached);
      }
    }

    const tickets = await Ticket.find({ user_id: req.userId }).limit(100);
    const formatted = tickets.map((t) => t.toJSON());

    if (redis) {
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
    const dept = String(req.params.dept || '').trim().toLowerCase();
    if (!dept) {
      return res.status(400).json({ error: 'Department parameter is required' });
    }

    const tickets = await Ticket.find({ department: dept }).limit(100);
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

// POST /tickets/:ticketId/accept
router.post('/:ticketId/accept', verifyToken, async (req, res, next) => {
  try {
    const { ticketId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }

    const ticket = await Ticket.findById(ticketId);
    if (!ticket) {
      return res.status(404).json({ error: 'Not found' });
    }

    // Fetch user email from Clerk API
    let userEmail = 'worker@friggacloudlabs.com';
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

    // Create Jira Issue if configured
    let jiraKey = null;
    if (env.JIRA_DOMAIN && env.JIRA_USER_EMAIL && env.JIRA_API_TOKEN && env.JIRA_PROJECT_KEY) {
      const jiraUrl = `${env.JIRA_DOMAIN.replace(/\/+$/, '')}/rest/api/3/issue`;
      const authHeader = Buffer.from(`${env.JIRA_USER_EMAIL}:${env.JIRA_API_TOKEN}`).toString('base64');
      const category = ticket.analysis?.category || 'Issue';
      const desc = ticket.description || ticket.issue || '';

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
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: desc }],
                  },
                ],
              },
              issuetype: { name: 'Task' },
            },
          },
          {
            headers: {
              Authorization: `Basic ${authHeader}`,
              'Content-Type': 'application/json',
            },
            timeout: 8000,
          }
        );
        jiraKey = jiraRes.data?.key || null;
      } catch (err) {
        console.warn('Jira creation failed:', err.message);
      }
    }

    const updateData = {
      status: 'in_progress',
      assignee_email: userEmail,
    };
    if (jiraKey) {
      updateData.jira_issue_key = jiraKey;
    }

    await Ticket.findByIdAndUpdate(ticketId, { $set: updateData });

    return res.json({
      status: 'success',
      assignee_email: userEmail,
      jira_issue_key: jiraKey,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
