import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import mongoSanitize from 'express-mongo-sanitize';
import hpp from 'hpp';
import { env } from '../config/env.js';

export function applySecurityMiddleware(app) {
  // 1. Set security HTTP headers
  app.use(helmet());

  // 2. Restrict CORS to configured origins (avoid wildcard * with credentials)
  const allowedOrigins = new Set([
    'https://frigga-cloud-labs.vercel.app',
    ...env.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean),
  ].map((origin) => {
    try {
      return new URL(origin).origin;
    } catch {
      return origin.replace(/\/+$/, '');
    }
  }));
  app.use(
    cors({
      origin: (origin, callback) => {
        let normalizedOrigin = origin;
        try {
          if (origin) normalizedOrigin = new URL(origin).origin;
        } catch {
          normalizedOrigin = origin;
        }
        if (!origin || allowedOrigins.has(normalizedOrigin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  // 3. Global rate limiter (100 requests per 15 minutes per IP)
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later.' },
  });
  app.use(apiLimiter);

  // 4. Data sanitization against NoSQL query injection (Express 5 compatible)
  app.use((req, _res, next) => {
    if (req.body) mongoSanitize.sanitize(req.body);
    if (req.params) mongoSanitize.sanitize(req.params);
    if (req.query) mongoSanitize.sanitize(req.query);
    next();
  });

  // 5. Prevent HTTP Parameter Pollution
  app.use(hpp());
}

// Stricter rate limiter for AI-heavy endpoints
export const aiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded for AI endpoints. Please wait a minute.' },
});
