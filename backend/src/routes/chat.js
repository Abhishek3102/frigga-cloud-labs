import { Router } from 'express';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import { verifyToken } from '../middleware/auth.js';
import { aiRateLimiter } from '../middleware/security.js';
import { getRedis } from '../config/redis.js';
import { getQdrant } from '../config/qdrant.js';
import { env } from '../config/env.js';
import { getEmbedding, classifyDepartment } from '../services/aiService.js';
import { Ticket } from '../models/Ticket.js';

const router = Router();
const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

const chatSchema = z.object({
  message: z.string().trim().min(1, 'Message is required').max(2000),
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

    const msg = parsed.data.message;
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

    // Retrieve KB context from Qdrant if available
    let context = '';
    const qdrant = getQdrant();
    if (qdrant) {
      try {
        const vector = await getEmbedding(msg);
        const hits = await qdrant.search('kb_embeddings', {
          vector,
          limit: 4,
          score_threshold: 0.7,
        });
        context = hits
          .map((h) => h.payload?.page_content || h.payload?.text || '')
          .filter(Boolean)
          .join('\n\n');
      } catch (qErr) {
        console.warn('Qdrant KB search warning:', qErr.message);
      }
    }

    const prompt = `You are an AI IT Support agent. Answer the user's question based ONLY on the following context. If you cannot answer from the context, say exactly 'I do not know'.\n\nContext:\n${context || 'No relevant knowledge base articles found.'}\n\nQuestion: ${msg}`;

    let fullResponse = '';
    const stream = await ai.models.generateContentStream({
      model: env.GEMINI_MODEL,
      contents: prompt,
    });

    for await (const chunk of stream) {
      const text = chunk.text || '';
      if (text) {
        fullResponse += text;
        res.write(text);
      }
    }

    if (fullResponse.trim().toLowerCase().includes('i do not know')) {
      const dept = await classifyDepartment(msg);
      await Ticket.create({
        user_id: req.userId,
        issue: msg,
        description: msg,
        department: dept,
        status: 'open',
      });
      const routeMsg = `\n\nI've routed your issue to the **${dept}** department. A support engineer will assist you shortly.`;
      fullResponse += routeMsg;
      res.write(routeMsg);
    }

    await appendChatMessage(req.userId, 'user', msg);
    await appendChatMessage(req.userId, 'assistant', fullResponse);
    return res.end();
  } catch (error) {
    if (!res.headersSent) {
      return next(error);
    }
    res.end();
  }
});

export default router;
