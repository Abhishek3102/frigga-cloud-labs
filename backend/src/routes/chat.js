import { Router } from 'express';
import { z } from 'zod';
import { verifyToken } from '../middleware/auth.js';
import { aiRateLimiter } from '../middleware/security.js';
import { getRedis } from '../config/redis.js';
import { getQdrant } from '../config/qdrant.js';
import { getEmbedding, classifyDepartment, generateChatRagResponse } from '../services/aiService.js';
import { Ticket } from '../models/Ticket.js';
import { ChatFeedback } from '../models/ChatFeedback.js';
import { redactSecrets } from '../utils/redact.js';

const router = Router();

const chatSchema = z.object({
  message: z.string().trim().min(1, 'Message is required').max(2000),
});

const feedbackSchema = z.object({
  message: z.string().trim().min(1),
  rating: z.enum(['up', 'down']),
  resolved_by_ai: z.boolean().optional().default(true),
  escalated: z.boolean().optional().default(false),
  sources: z.array(z.any()).optional().default([]),
});

const BASIC_FAQS = {
  'how can u help me':
    'I am an AI IT Support agent. I can help you troubleshoot issues like VPN access, password resets, Wi-Fi connectivity, and more. Just describe your problem!',
  'what can you do':
    "I can assist you with IT support tasks. If I don't know the answer, I can route your issue to the correct department.",
  hi: 'Hello! How can I help you with your IT issues today?',
  hello: 'Hi there! What IT problem are you facing today?',
};

async function appendChatMessage(userId, role, content) {
  const redis = getRedis();
  if (!redis) return;
  const key = `chat:${userId}`;
  try {
    await redis.rpush(key, JSON.stringify({ role, content }));
    await redis.ltrim(key, -20, -1);
    await redis.expire(key, 1800);
  } catch (err) {
    console.warn('Redis chat history warning:', err.message);
  }
}

router.post('/', verifyToken, aiRateLimiter, async (req, res, next) => {
  try {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const msg = redactSecrets(parsed.data.message);
    const cleanMsg = msg.toLowerCase().trim().replace(/\?/g, '');

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    if (BASIC_FAQS[cleanMsg]) {
      const ans = BASIC_FAQS[cleanMsg];
      await appendChatMessage(req.userId, 'user', msg);
      await appendChatMessage(req.userId, 'assistant', ans);
      res.write(ans);
      return res.end();
    }

    let hits = [];
    const qdrant = getQdrant();
    if (qdrant) {
      try {
        const vector = await getEmbedding(msg);
        hits = await qdrant.search('kb_embeddings', {
          vector,
          limit: 4,
          score_threshold: 0.7,
        });
      } catch (qErr) {
        console.warn('Qdrant KB search warning:', qErr.message);
      }
    }

    // If no chunk passes 0.7, skip LLM and escalate directly
    if (!hits.length) {
      const cls = await classifyDepartment(msg);
      await Ticket.create({
        user_id: req.userId,
        issue: msg,
        description: msg,
        department: cls.department,
        classification_confidence: cls.confidence,
        needs_triage: cls.needs_triage,
        status: 'open',
      });
      const routeMsg = `I couldn't find a matching knowledge base article, so I've routed your issue to the **${cls.department}** department. A support engineer will assist you shortly.`;
      await appendChatMessage(req.userId, 'user', msg);
      await appendChatMessage(req.userId, 'assistant', routeMsg);
      res.write(routeMsg);
      return res.end();
    }

    const context = hits
      .map((h) => h.payload?.page_content || h.payload?.text || '')
      .filter(Boolean)
      .join('\n\n');
    const sourceTitles = hits.map((h) => ({
      title: h.payload?.title || 'KB Article',
      score: Number((h.score || 0).toFixed(2)),
    }));

    const rag = await generateChatRagResponse(
      msg,
      context,
      sourceTitles.map((s) => s.title)
    );

    let finalReply = rag.answer;
    if (rag.shouldEscalate || rag.confidence < 0.5) {
      const cls = await classifyDepartment(msg);
      await Ticket.create({
        user_id: req.userId,
        issue: msg,
        description: msg,
        department: cls.department,
        classification_confidence: cls.confidence,
        needs_triage: cls.needs_triage,
        status: 'open',
      });
      finalReply += `\n\nI've also routed your issue to the **${cls.department}** department for follow-up.`;
    } else if (sourceTitles.length > 0) {
      const citations = sourceTitles.map((s) => `${s.title} (${s.score})`).join(', ');
      finalReply += `\n\n_Sources: ${citations}_`;
    }

    await appendChatMessage(req.userId, 'user', msg);
    await appendChatMessage(req.userId, 'assistant', finalReply);
    res.write(finalReply);
    return res.end();
  } catch (error) {
    if (!res.headersSent) {
      return next(error);
    }
    res.end();
  }
});

// POST /chat/feedback
router.post('/feedback', verifyToken, async (req, res, next) => {
  try {
    const parsed = feedbackSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed' });
    }
    const doc = await ChatFeedback.create({
      user_id: req.userId,
      ...parsed.data,
    });
    return res.status(201).json({ status: 'recorded', id: doc._id.toString() });
  } catch (error) {
    next(error);
  }
});

export default router;
