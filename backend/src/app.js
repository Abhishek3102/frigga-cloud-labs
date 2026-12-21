import express from 'express';
import morgan from 'morgan';
import { randomUUID } from 'crypto';
import mongoose from 'mongoose';
import { applySecurityMiddleware } from './middleware/security.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { getRedis } from './config/redis.js';
import { env } from './config/env.js';
import ticketsRouter from './routes/tickets.js';
import chatRouter from './routes/chat.js';
import webhooksRouter from './routes/webhooks.js';
import adminRouter from './routes/admin.js';
import profileRouter from './routes/profile.js';
import incidentsRouter from './routes/incidents.js';
import { requireProfile, verifyToken } from './middleware/auth.js';

const app = express();

// Trust proxy for accurate rate limiting behind reverse proxies
app.set('trust proxy', 1);

// Request ID & logging
app.use((req, res, next) => {
  req.id = req.headers['x-request-id'] || randomUUID();
  res.setHeader('x-request-id', req.id);
  next();
});
app.use(morgan('combined'));

// Body parser with size limit (OWASP API4:2023)
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));

// Apply OWASP security middleware (Helmet, CORS, Rate Limit, Mongo Sanitize, HPP)
applySecurityMiddleware(app);

// Health / root endpoints
app.get('/', (_req, res) => {
  res.json({ message: 'Service Desk API is running' });
});

app.get('/health', async (_req, res) => {
  const mongoOk = mongoose.connection.readyState === 1;
  const redis = getRedis();
  let redisOk = false;
  if (redis) {
    try {
      await redis.ping();
      redisOk = true;
    } catch {
      redisOk = false;
    }
  }
  const geminiOk = Boolean(env.GEMINI_API_KEY);

  res.status(mongoOk ? 200 : 503).json({
    status: mongoOk ? 'ok' : 'degraded',
    services: {
      mongodb: mongoOk ? 'connected' : 'disconnected',
      redis: redis ? (redisOk ? 'connected' : 'error') : 'not_configured',
      durable_queue: env.REDIS_URL ? 'configured' : 'not_configured',
      mongodb_vector_index: env.MONGODB_VECTOR_INDEX,
      gemini: geminiOk ? 'configured' : 'missing',
    },
  });
});

// API Routes
app.use('/profile', profileRouter);
app.use('/tickets', verifyToken, requireProfile, ticketsRouter);
app.use('/chat', verifyToken, requireProfile, chatRouter);
app.use('/webhooks', webhooksRouter);
app.use('/admin', verifyToken, requireProfile, adminRouter);
app.use('/incidents', verifyToken, requireProfile, incidentsRouter);

// 404 and centralized error handling
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
