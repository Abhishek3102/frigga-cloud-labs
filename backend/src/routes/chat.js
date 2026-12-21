import { Router } from 'express';
import { z } from 'zod';
import { verifyToken } from '../middleware/auth.js';
import { aiRateLimiter } from '../middleware/security.js';
import { getRedis } from '../config/redis.js';
import { env } from '../config/env.js';
import { generateChatRagResponse } from '../services/aiService.js';
import { createAndAnalyzeTicket } from '../services/ticketWorkflow.js';
import { ChatFeedback } from '../models/ChatFeedback.js';
import { ChatQuota } from '../models/ChatQuota.js';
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
  hi: 'Hello! How can I help you with your IT issues today?',
  hello: 'Hi there! What IT problem are you facing today?',
};

function isPlatformQuestion(message) {
  return /\b(frigga|this platform|the platform|the app|dashboard|onboarding|department page|admin page|current issues|jira sync|jira integration|chat widget|profile setup|sign in|sign up|user role|worker role|admin role|ticket workflow|knowledge base|vector search|embedding|analytics|how do i (?:use|view|open|access|create|find)|how does (?:the )?(?:app|platform|dashboard|ticket workflow|jira integration))\b/i.test(message);
}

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

async function reserveChatQuery(userId) {
  const now = new Date();
  const dayKey = now.toISOString().slice(0, 10);
  const quotaId = `${userId}:${dayKey}`;
  let quota;
  try {
    quota = await ChatQuota.findOneAndUpdate(
      { _id: quotaId },
      { $setOnInsert: { user_id: userId, day_key: dayKey, count: 0 } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    quota = await ChatQuota.findById(quotaId);
  }
  const cutoff = new Date(now.getTime() - 20_000);
  const reserved = await ChatQuota.findOneAndUpdate(
    { _id: quota._id, count: { $lt: 4 }, $or: [
      { last_query_at: { $exists: false } },
      { last_query_at: { $lte: cutoff } },
    ] },
    { $inc: { count: 1 }, $set: { last_query_at: now } },
    { new: true },
  );
  if (reserved) return { allowed: true, remaining: Math.max(0, 4 - reserved.count) };
  const current = await ChatQuota.findById(quota._id).lean();
  if (current.count >= 4) {
    const nextDay = new Date(`${dayKey}T00:00:00.000Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    return { allowed: false, code: 'CHAT_DAILY_LIMIT', retryAfter: Math.max(1, Math.ceil((nextDay.getTime() - now.getTime()) / 1000)) };
  }
  const retryAfter = Math.max(1, Math.ceil((new Date(current.last_query_at).getTime() + 20_000 - now.getTime()) / 1000));
  return { allowed: false, code: 'CHAT_COOLDOWN', retryAfter };
}

router.get('/quota', verifyToken, async (req, res, next) => {
  try {
    const now = new Date();
    const dayKey = now.toISOString().slice(0, 10);
    const quota = await ChatQuota.findOne({ user_id: req.userId, day_key: dayKey }).lean();
    const cooldown = quota?.last_query_at
      ? Math.max(0, Math.ceil((new Date(quota.last_query_at).getTime() + 20_000 - now.getTime()) / 1000))
      : 0;
    return res.json({ remaining: Math.max(0, 4 - (quota?.count || 0)), cooldown_seconds: cooldown });
  } catch (error) {
    next(error);
  }
});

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

    const quota = await reserveChatQuery(req.userId);
    if (!quota.allowed) {
      res.setHeader('Retry-After', String(quota.retryAfter));
      return res.status(429).json({
        error: quota.code === 'CHAT_DAILY_LIMIT' ? 'You have used all 4 chat queries for today.' : `Please wait ${quota.retryAfter} seconds before asking another question.`,
        code: quota.code,
        retry_after_seconds: quota.retryAfter,
      });
    }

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
    try {
      hits = await Ticket.aggregate([
        { $vectorSearch: {
          index: env.MONGODB_VECTOR_INDEX,
          path: 'embedding',
          query: { text: msg },
          numCandidates: 60,
          limit: 24,
        } },
        { $match: { status: 'resolved', $or: [
          { knowledge_content: { $type: 'string', $ne: '' } },
          { resolution_note: { $type: 'string', $ne: '' } },
          { suggestions: { $type: 'string', $ne: '' } },
        ] } },
        { $set: { vector_score: { $meta: 'vectorSearchScore' } } },
        { $match: { vector_score: { $gte: 0.65 } } },
        { $limit: 4 },
        { $project: { title: 1, department: 1, resolution_note: 1, suggestions: 1, knowledge_content: 1, record_type: 1, score: '$vector_score', _id: 0 } },
        { $set: { page_content: { $cond: [
          { $eq: ['$record_type', 'knowledge'] },
          { $concat: ['Platform guide: ', { $ifNull: ['$title', 'Frigga Cloud Labs'] }, '\n', { $ifNull: ['$knowledge_content', ''] }] },
          { $concat: [
            'Issue: ', { $ifNull: ['$title', 'Support request'] },
            '\nDepartment: ', { $ifNull: ['$department', ''] },
            '\nResolution: ', { $ifNull: ['$resolution_note', ''] },
            '\nTroubleshooting: ', { $ifNull: ['$suggestions', ''] },
          ] },
        ] } } },
      ]);
    } catch (searchError) {
      console.warn('MongoDB knowledge vector search warning:', searchError.message);
    }

    // If no retrieved record passes the relevance threshold, answer platform questions safely or escalate IT issues.
    if (!hits.length) {
      if (isPlatformQuestion(msg)) {
        const answer = 'I could not find enough verified platform-guide information to answer that yet. Please try asking about a specific page, role, ticket workflow, or integration.';
        await appendChatMessage(req.userId, 'user', msg);
        await appendChatMessage(req.userId, 'assistant', answer);
        res.write(answer);
        return res.end();
      }
      const { classification } = await createAndAnalyzeTicket({
        userId: req.userId,
        title: msg.slice(0, 200),
        description: msg,
        source: 'chat escalation',
      });
      const routeMsg = `I couldn't find a matching knowledge base article, so I've routed your issue to the **${classification.department}** department for analysis. A support engineer will assist you shortly.`;
      await appendChatMessage(req.userId, 'user', msg);
      await appendChatMessage(req.userId, 'assistant', routeMsg);
      res.write(routeMsg);
      return res.end();
    }

    const context = hits
      .map((h) => h.page_content || '')
      .filter(Boolean)
      .join('\n\n');
    const sourceTitles = hits.map((h) => ({
      title: h.title || 'Resolved support ticket',
      score: Number((h.score || 0).toFixed(2)),
    }));

    const rag = await generateChatRagResponse(
      msg,
      context,
      sourceTitles.map((s) => s.title)
    );

    let finalReply = rag.answer;
    if (rag.shouldEscalate || rag.confidence < 0.5) {
      if (isPlatformQuestion(msg)) {
        finalReply = 'I could not verify a reliable answer to that platform question from the available guide. Please try asking about a specific page, role, ticket workflow, or integration.';
        await appendChatMessage(req.userId, 'user', msg);
        await appendChatMessage(req.userId, 'assistant', finalReply);
        res.write(finalReply);
        return res.end();
      }
      const { classification } = await createAndAnalyzeTicket({
        userId: req.userId,
        title: msg.slice(0, 200),
        description: msg,
        source: 'chat escalation',
      });
      finalReply += `\n\nI've also routed your issue to the **${classification.department}** department for analysis and follow-up.`;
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
