import { Router } from 'express';
import { verifyToken, requireRole } from '../middleware/auth.js';
import { Ticket } from '../models/Ticket.js';
import { ChatFeedback } from '../models/ChatFeedback.js';
import { UserProfile } from '../models/UserProfile.js';
import { DEPARTMENT_LABELS, DEPARTMENT_SLUGS, normalizeDepartment } from '../utils/sla.js';

const router = Router();

// GET /admin/departments
router.get('/departments', verifyToken, requireRole('admin'), async (_req, res, next) => {
  try {
    const [tickets, workerCounts] = await Promise.all([
      Ticket.aggregate([{ $group: { _id: { department: '$department', status: '$status' }, count: { $sum: 1 } } }]),
      UserProfile.aggregate([{ $match: { role: 'worker' } }, { $group: { _id: '$department', count: { $sum: 1 } } }]),
    ]);
    const departments = DEPARTMENT_SLUGS.map((slug) => {
      const rows = tickets.filter((row) => row._id.department === slug);
      const resolved = rows.find((row) => row._id.status === 'resolved')?.count || 0;
      const current = rows.filter((row) => !['resolved', 'closed'].includes(row._id.status)).reduce((sum, row) => sum + row.count, 0);
      return {
        slug,
        name: DEPARTMENT_LABELS[slug],
        workers: workerCounts.find((row) => row._id === slug)?.count || 0,
        resolved,
        current,
        total: rows.reduce((sum, row) => sum + row.count, 0),
      };
    });
    return res.json(departments);
  } catch (error) { next(error); }
});

// GET /admin/departments/:dept/workers
router.get('/departments/:dept/workers', verifyToken, requireRole('admin'), async (req, res, next) => {
  try {
    const dept = normalizeDepartment(req.params.dept);
    if (!DEPARTMENT_SLUGS.includes(dept) || dept !== req.params.dept) return res.status(404).json({ error: 'Department not found' });
    const [workers, counts] = await Promise.all([
      UserProfile.find({ role: 'worker', department: dept }).select('user_id name department').lean(),
      Ticket.aggregate([
        { $match: { department: dept, status: 'resolved', assignee_id: { $type: 'string' } } },
        { $group: { _id: '$assignee_id', resolved: { $sum: 1 } } },
      ]),
    ]);
    const resolvedById = new Map(counts.map((row) => [row._id, row.resolved]));
    return res.json(workers
      .map((worker) => ({ user_id: worker.user_id, name: worker.name, resolved: resolvedById.get(worker.user_id) || 0 }))
      .sort((a, b) => b.resolved - a.resolved || a.name.localeCompare(b.name)));
  } catch (error) { next(error); }
});

// GET /admin/analytics
router.get('/analytics', verifyToken, requireRole('admin'), async (_req, res, next) => {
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
