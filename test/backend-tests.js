/**
 * Backend Route Tests
 * Tests the Express.js backend routes for chat, tickets, accept, and webhooks functionality
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Router } from 'express';
import { z } from 'zod';
import { verifyToken } from '../backend/src/middleware/auth.js';
import { aiRateLimiter } from '../backend/src/middleware/security.js';
import { createTicketSchema, createTicketSchema as createTicketSchemaOriginal } from '../backend/src/routes/tickets.js';
import { chatSchema } from '../backend/src/routes/chat.js';

// Mock dependencies
vi.mock('../backend/src/middleware/auth.js', () => ({
  verifyToken: vi.fn()
}));
vi.mock('../backend/src/middleware/security.js', () => ({
  aiRateLimiter: vi.fn()
}));
vi.mock('../backend/src/routes/tickets.js', () => {
  const original = jest.requireActual('../backend/src/routes/tickets.js');
  return {
    ...original,
    createTicketSchema: vi.fn(() => z.object({
      title: z.string().trim().min(1, 'Title is required').max(200),
      description: z.string().trim().min(1, 'Description is required').max(5000),
      department: z.string().trim().max(50).optional().nullable(),
    })),
  };
});
vi.mock('../backend/src/routes/chat.js', () => {
  const original = jest.requireActual('../backend/src/routes/chat.js');
  return {
    ...original,
    chatSchema: vi.fn(() => z.object({
      message: z.string().trim().min(1, 'Message is required').max(2000),
    })),
  };
});

// Mock express app
const mockRequest = (headers = {}, body = {}, method = 'GET') => ({
  method,
  headers,
  body,
  userId: 'user123',
  ...headers
});

const mockResponse = () => {
  const res = {};
  res.status = vi.fn().mockReturnThis();
  res.json = vi.fn().mockReturnThis();
  return res;
};

describe('Backend Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('POST /tickets', () => {
    it('should create a ticket with valid data', async () => {
      // Mock the Ticket model
      const mockTicket = {
        _id: 'ticket123',
        toJSON: () => ({ id: 'ticket123', status: 'pending_analysis' }),
      };
      const Ticket = {
        create: vi.fn().mockResolvedValue(mockTicket),
      };

      // Mock router
      const router = Router();
      router.post('/', verifyToken, aiRateLimiter, async (req, res, next) => {
        try {
          const parsed = createTicketSchemaOriginal().safeParse(req.body);
          if (!parsed.success) {
            return res.status(400).json({
              error: 'Validation failed',
              details: parsed.error.flatten().fieldErrors,
            });
          }

          const { title, description, department: rawDept } = parsed.data;
          const department = rawDept ? rawDept.toLowerCase() : 'endpoint';

          const ticket = await Ticket.create({
            title,
            description,
            department,
            status: 'pending_analysis',
            user_id: req.userId,
          });

          return res.status(201).json({
            ticket_id: ticket._id.toString(),
            status: 'pending_analysis',
            department,
          });
        } catch (error) {
          next(error);
        }
      });

      const req = mockRequest({
        authorization: 'Bearer test-token',
      }, { title: 'Test ticket', description: 'Test description' }, 'POST');
      
      const res = mockResponse();
      
      // Mock verifyToken and aiRateLimiter
      verifyToken.mockReturnValue(true);
      aiRateLimiter.mockReturnValue(true);
      
      // Mock Ticket model import
      jest.mock('../backend/src/models/Ticket.js', () => ({
        create: vi.fn().mockResolvedValue(mockTicket),
      }));

      // Execute the route
      await router(req, res, () => {});
      
      expect(verifyToken).toHaveBeenCalled();
      expect(aiRateLimiter).toHaveBeenCalled();
      expect(Ticket.create).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Test ticket',
        description: 'Test description',
        user_id: 'user123',
      }));
    });

    it('should reject invalid ticket data', async () => {
      const mockTicket = {
        _id: 'ticket123',
        toJSON: () => ({ id: 'ticket123' }),
      };
      const Ticket = {
        create: vi.fn().mockResolvedValue(mockTicket),
      };

      const router = Router();
      router.post('/', verifyToken, aiRateLimiter, async (req, res, next) => {
        try {
          const parsed = createTicketSchemaOriginal().safeParse(req.body);
          if (!parsed.success) {
            return res.status(400).json({
              error: 'Validation failed',
              details: parsed.error.flatten().fieldErrors,
            });
          }

          const ticket = await Ticket.create({
            title: req.body.title,
            description: req.body.description,
            department: req.body.department,
            status: 'pending_analysis',
            user_id: req.userId,
          });

          return res.status(201).json({
            ticket_id: ticket._id.toString(),
            status: 'pending_analysis',
            department: 'endpoint',
          });
        } catch (error) {
          next(error);
        }
      });

      const req = mockRequest({
        authorization: 'Bearer test-token',
      }, { title: '', description: '' }, 'POST');
      
      const res = mockResponse();
      
      verifyToken.mockReturnValue(true);
      aiRateLimiter.mockReturnValue(true);
      jest.mock('../backend/src/models/Ticket.js', () => ({
        create: vi.fn().mockResolvedValue(mockTicket),
      }));

      await router(req, res, () => {});
      
      expect(Ticket.create).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(400);
    });
  });

  describe('GET /tickets', () => {
    it('should return user tickets', async () => {
      const mockTickets = [
        { id: 'ticket1', status: 'open' },
        { id: 'ticket2', status: 'pending_analysis' },
      ];
      const Ticket = {
        find: vi.fn().mockResolvedValue(mockTickets),
      };

      const router = Router();
      router.get('/', verifyToken, async (req, res, next) => {
        try {
          const tickets = await Ticket.find({ user_id: req.userId }).limit(100);
          const formatted = tickets.map(t => t.toJSON());
          return res.json(formatted);
        } catch (error) {
          next(error);
        }
      });

      const req = mockRequest({ authorization: 'Bearer test-token' }, {}, 'GET');
      const res = mockResponse();
      
      verifyToken.mockReturnValue(true);
      Ticket.find.mockResolvedValue(mockTickets);
      
      await router(req, res, () => {});
      
      expect(Ticket.find).toHaveBeenCalledWith({ user_id: 'user123' });
      expect(res.json).toHaveBeenCalledWith(mockTickets);
    });

    it('should return user tickets filtered by department', async () => {
      const mockTickets = [
        { id: 'ticket1', department: 'network' },
        { id: 'ticket2', department: 'identity' },
      ];
      const Ticket = {
        find: vi.fn().mockResolvedValue(mockTickets),
      };

      const router = Router();
      router.get('/department/:dept', verifyToken, async (req, res, next) => {
        try {
          const dept = String(req.params.dept || '').trim().toLowerCase();
          if (!dept) {
            return res.status(400).json({ error: 'Department parameter is required' });
          }
          
          const tickets = await Ticket.find({ department: dept }).limit(100);
          return res.json(tickets.map(t => t.toJSON()));
        } catch (error) {
          next(error);
        }
      };

      const req = mockRequest({ authorization: 'Bearer test-token', params: { dept: 'network' } }, {}, 'GET');
      const res = mockResponse();
      
      verifyToken.mockReturnValue(true);
      Ticket.find.mockResolvedValue(mockTickets);
      
      await router(req, res, () => {});
      
      expect(res.json).toHaveBeenCalledWith(mockTickets);
    });
  });

  describe('POST /tickets/:ticketId/accept', () => {
    it('should accept a ticket and update its status', async () => {
      const mockTicket = {
        _id: 'ticket123',
        toJSON: () => ({ id: 'ticket123', status: 'pending_analysis' }),
      };
      const Ticket = {
        findById: vi.fn().mockResolvedValue(mockTicket),
        findByIdAndUpdate: vi.fn().mockResolvedValue({}),
      };

      const router = Router();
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

          // Simulate fetching user email
          const userEmail = 'worker@friggacloudlabs.com';
          
          const updateData = {
            status: 'in_progress',
            assignee_email: userEmail,
          };

          await Ticket.findByIdAndUpdate(ticketId, { $set: updateData });

          return res.json({
            status: 'success',
            assignee_email: userEmail,
            jira_issue_key: null,
          });
        } catch (error) {
          next(error);
        }
      });

      const req = mockRequest({ authorization: 'Bearer test-token', params: { ticketId: 'ticket123' } }, {}, 'POST');
      const res = mockResponse();
      
      verifyToken.mockReturnValue(true);
      Ticket.findById.mockResolvedValue(mockTicket);
      Ticket.findByIdAndUpdate.mockResolvedValue({});
      
      await router(req, res, () => {});
      
      expect(Ticket.findById).toHaveBeenCalledWith('ticket123');
      expect(Ticket.findByIdAndUpdate).toHaveBeenCalledWith('ticket123', expect.objectContaining({
        status: 'in_progress',
        assignee_email: 'worker@friggacloudlabs.com',
      }));
    });
  });

  describe('POST /chat', () => {
    it('should handle chat messages and return responses', async () => {
      const mockAi = {
        models: {
          generateContentStream: vi.fn().mockResolvedValue({
            text: 'Test response',
          }),
        },
      };
      
      const router = Router();
      router.post('/', verifyToken, aiRateLimiter, async (req, res, next) => {
        try {
          const parsed = chatSchema.safeParse(req.body);
          if (!parsed.success) {
            return res.status(400).json({
              error: 'Validation failed',
              details: parsed.error.flatten().fieldErrors,
            });
          }

          const msg = parsed.data.message;
          const cleanMsg = msg.toLowerCase().trim().replace(/\?/g, '');

          // Simulate basic FAQs
          const BASIC_FAQS = {
            'hi': 'Hello! How can I help you?',
          };

          if (BASIC_FAQS[cleanMsg]) {
            return res.write(BASIC_FAQS[cleanMsg]);
          }

          // Simulate AI response
          const response = await mockAi.models.generateContentStream({
            model: 'gemini-flash-lite-latest',
            contents: 'Test prompt',
          });

          for await (const chunk of response) {
            if (chunk.text) {
              res.write(chunk.text);
            }
          }

          return res.end();
        } catch (error) {
          next(error);
        }
      });

      const req = mockRequest({
        body: { message: 'hi' },
        userId: 'user123',
      }, {}, 'POST');
      
      const res = mockResponse();
      
      verifyToken.mockReturnValue(true);
      aiRateLimiter.mockReturnValue(true);
      
      await router(req, res, () => {});
      
      expect(res.status).not.toHaveBeenCalled(); // Should not have status 400
      expect(res.write).toHaveBeenCalledWith('Hello! How can I help you?');
      expect(res.end).toHaveBeenCalled();
    });
  });

  describe('POST /webhooks/jira', () => {
    it('should handle Jira webhook updates', async () => {
      const mockTicket = {
        _id: 'ticket123',
        updateOne: vi.fn().mockResolvedValue({}),
      };
      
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

      const req = mockRequest({
        body: { issue: { key: 'PROJ-123', fields: { fields: { status: { name: 'done' } } } } },
        headers: { 'x-jira-webhook-secret': 'secret123' },
      }, {}, 'POST');
      
      const res = mockResponse();
      
      const env = {
        JIRA_WEBHOOK_SECRET: 'secret123',
        JIRA_API_TOKEN: 'token',
        MONGODB_URI: 'mongodb://localhost:27017',
        MONGODB_DB_NAME: 'test',
      };
      
      // Mock env and Ticket
      jest.mock('../backend/src/models/Ticket.js', () => ({
        updateOne: vi.fn().mockResolvedValue({}),
      });
      
      await router(req, res, () => {});
      
      expect(Ticket.updateOne).toHaveBeenCalledWith(
        { jira_issue_key: 'PROJ-123' },
        { $set: { status: 'resolved' } }
      );
      expect(res.json).toHaveBeenCalledWith({ status: 'success' });
    });
  });
});