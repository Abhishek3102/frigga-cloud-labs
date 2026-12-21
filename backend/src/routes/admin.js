import { Router } from 'express';
import axios from 'axios';
import { verifyToken, requireRole } from '../middleware/auth.js';
import { Ticket } from '../models/Ticket.js';
import { ChatFeedback } from '../models/ChatFeedback.js';
import { UserProfile } from '../models/UserProfile.js';
import { env } from '../config/env.js';
import { DEPARTMENT_LABELS, DEPARTMENT_SLUGS, normalizeDepartment } from '../utils/sla.js';

const router = Router();

async function getWorkersByDepartment() {
  const [profiles, clerkResponse] = await Promise.all([
    UserProfile.find({ role: 'worker' }).select('user_id name department').lean(),
    env.CLERK_SECRET_KEY
      ? axios.get('https://api.clerk.com/v1/users', {
          headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
          params: { limit: 100 },
          timeout: 10000,
        }).then((response) => response.data || []).catch(() => [])
      : Promise.resolve([]),
  ]);

  const workers = new Map(profiles.map((profile) => [profile.user_id, {
    user_id: profile.user_id,
    name: profile.name,
    department: normalizeDepartment(profile.department),
  }]));

  for (const user of clerkResponse) {
    const metadata = user.public_metadata || {};
    const department = normalizeDepartment(metadata.department);
    if (metadata.role !== 'worker' || !DEPARTMENT_SLUGS.includes(department)) continue;
    const primaryEmail = user.email_addresses?.find((entry) => entry.id === user.primary_email_address_id)?.email_address;
    const name = [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || primaryEmail || 'Support worker';
    workers.set(user.id, { user_id: user.id, name, department });
  }
  return [...workers.values()];
}

// GET /admin/departments
router.get('/departments', verifyToken, requireRole('admin'), async (_req, res, next) => {
  try {
    const [tickets, workers] = await Promise.all([
      Ticket.aggregate([{ $match: { record_type: { $ne: 'knowledge' } } }, { $group: { _id: { department: '$department', status: '$status' }, count: { $sum: 1 } } }]),
      getWorkersByDepartment(),
    ]);
    const departments = DEPARTMENT_SLUGS.map((slug) => {
      const rows = tickets.filter((row) => row._id.department === slug);
      const resolved = rows.find((row) => row._id.status === 'resolved')?.count || 0;
      const current = rows.filter((row) => !['resolved', 'closed'].includes(row._id.status)).reduce((sum, row) => sum + row.count, 0);
      return {
        slug,
        name: DEPARTMENT_LABELS[slug],
        workers: workers.filter((worker) => worker.department === slug).length,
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
      getWorkersByDepartment().then((allWorkers) => allWorkers.filter((worker) => worker.department === dept)),
      Ticket.aggregate([
        { $match: { record_type: { $ne: 'knowledge' }, department: dept, assignee_id: { $type: 'string' } } },
        { $group: {
          _id: '$assignee_id',
          resolved: { $sum: { $cond: [{ $eq: ['$status', 'resolved'] }, 1, 0] } },
          current: { $sum: { $cond: [{ $in: ['$status', ['resolved', 'closed']] }, 0, 1] } },
          total: { $sum: 1 },
        } },
      ]),
    ]);
    const countsById = new Map(counts.map((row) => [row._id, row]));
    return res.json(workers
      .map((worker) => {
        const counts = countsById.get(worker.user_id) || {};
        return { user_id: worker.user_id, name: worker.name, resolved: counts.resolved || 0, current: counts.current || 0, total: counts.total || 0 };
      })
      .sort((a, b) => b.resolved - a.resolved || a.name.localeCompare(b.name)));
  } catch (error) { next(error); }
});

// GET /admin/analytics
router.get('/analytics', verifyToken, requireRole('admin'), async (_req, res, next) => {
  try {
    const [byDepartment, bySeverity, slaStats, chatStats] = await Promise.all([
      Ticket.aggregate([{ $match: { record_type: { $ne: 'knowledge' } } }, { $group: { _id: '$department', count: { $sum: 1 } } }]),
      Ticket.aggregate([{ $match: { record_type: { $ne: 'knowledge' } } }, { $group: { _id: '$severity', count: { $sum: 1 } } }]),
      Ticket.aggregate([
        { $match: { record_type: { $ne: 'knowledge' } } },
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
