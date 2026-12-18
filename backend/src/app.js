import express from 'express';
import morgan from 'morgan';
import { applySecurityMiddleware } from './middleware/security.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import ticketsRouter from './routes/tickets.js';
import chatRouter from './routes/chat.js';
import webhooksRouter from './routes/webhooks.js';

const app = express();

// Trust proxy for accurate rate limiting behind reverse proxies
app.set('trust proxy', 1);

// Request logging
app.use(morgan('combined'));

// Body parser with size limit (OWASP API4:2023)
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));

// Apply OWASP security middleware (Helmet, CORS, Rate Limit, Mongo Sanitize, HPP)
applySecurityMiddleware(app);

// Health / root endpoint
app.get('/', (_req, res) => {
  res.json({ message: 'Service Desk API is running' });
});

// API Routes
app.use('/tickets', ticketsRouter);
app.use('/chat', chatRouter);
app.use('/webhooks', webhooksRouter);

// 404 and centralized error handling
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
