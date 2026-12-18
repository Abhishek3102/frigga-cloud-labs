import { Router } from 'express';
import { verifyToken } from '../middleware/auth.js';
import { Ticket } from '../models/Ticket.js';
import { ChatFeedback } from '../models/ChatFeedback.js';

const router = Router();

// GET /admin/analytics
router.get('/analytics', verifyToken, async (_req, res, next) => {
  try {
    const [byDepartment, bySeverity, slaStats, chatStats] = await Promise.all([
      Ticket.aggregate([{ $group: { _id: '$department', count: { $sum: 1 } } }]),
      Ticket.aggregate([{ $group: { _id: '$severity', count: { $sum: 1 } } }]),
      Ticket.aggregate([
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            breached: { $sum: { $cond: ['$sla_breached', 1, 0] } },
          },
        },
      ]),
      ChatFeedback.aggregate([
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            resolvedByAi: { $sum: { $cond: ['$resolved_by_ai', 1, 0] } },
            thumbsUp: { $sum: { $cond: [{ $eq: ['$rating', 'up'] }, 1, 0] } },
          },
        },
      ]),
    ]);

    const sla = slaStats[0] || { total: 0, breached: 0 };
    const chat = chatStats[0] || { total: 0, resolvedByAi: 0, thumbsUp: 0 };

    return res.json({
      tickets_by_department: byDepartment,
      tickets_by_severity: bySeverity,
      sla_breach_rate: sla.total > 0 ? Number(((sla.breached / sla.total) * 100).toFixed(2)) : 0,
      ai_deflection_rate: chat.total > 0 ? Number(((chat.resolvedByAi / chat.total) * 100).toFixed(2)) : 0,
      chat_feedback_total: chat.total,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
