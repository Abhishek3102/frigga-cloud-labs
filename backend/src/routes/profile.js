import { Router } from 'express';
import axios from 'axios';
import { z } from 'zod';
import { verifyToken, getClerkUser, clearClerkUserCache } from '../middleware/auth.js';
import { UserProfile } from '../models/UserProfile.js';
import { env } from '../config/env.js';
import { normalizeDepartment } from '../utils/sla.js';

const router = Router();
const profileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  age: z.coerce.number().int().min(13).max(120),
  gender: z.enum(['woman', 'man', 'non_binary', 'prefer_not_to_say']),
  department: z.enum(['network', 'identity', 'endpoint', 'business_apps']),
}).strict();

router.get('/', verifyToken, async (req, res, next) => {
  try {
    const profile = await UserProfile.findOne({ user_id: req.userId }).lean();
    const clerkUser = await getClerkUser(req.userId);
    const isAdmin = clerkUser?.public_metadata?.role === 'admin';
    return res.json({
      complete: isAdmin || Boolean(profile && clerkUser?.public_metadata?.profile_complete === true),
      role: clerkUser?.public_metadata?.role || 'user',
      profile: profile ? {
        name: profile.name,
        age: profile.age,
        gender: profile.gender,
        department: profile.department,
      } : null,
    });
  } catch (error) {
    next(error);
  }
});

router.post('/', verifyToken, async (req, res, next) => {
  try {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid profile', details: parsed.error.flatten().fieldErrors });
    }
    if (!env.CLERK_SECRET_KEY) return res.status(503).json({ error: 'Profile service is not configured' });

    const existingUser = await getClerkUser(req.userId);
    if (!existingUser) return res.status(503).json({ error: 'Could not verify account' });
    const role = ['admin', 'worker'].includes(existingUser.public_metadata?.role)
      ? existingUser.public_metadata.role
      : 'user';
    const assignedDepartment = role === 'worker' && existingUser.public_metadata?.department
      ? normalizeDepartment(existingUser.public_metadata.department)
      : parsed.data.department;
    if (role === 'worker' && assignedDepartment !== parsed.data.department) {
      return res.status(400).json({ error: 'Your department is assigned by an administrator. Select your assigned department.' });
    }

    const profile = await UserProfile.findOneAndUpdate(
      { user_id: req.userId },
      {
        ...parsed.data,
        department: assignedDepartment,
        user_id: req.userId,
        role,
        completed_at: new Date(),
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );

    await axios.patch(`https://api.clerk.com/v1/users/${req.userId}`, {
      public_metadata: {
        ...(existingUser.public_metadata || {}),
        profile_complete: true,
      },
    }, {
      headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
      timeout: 5000,
    });
    clearClerkUserCache(req.userId);

    return res.json({ complete: true, profile: profile.toObject() });
  } catch (error) {
    next(error);
  }
});

export default router;
