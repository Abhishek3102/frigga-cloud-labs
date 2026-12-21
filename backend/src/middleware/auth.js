import jwt from 'jsonwebtoken';
import jwksClient from 'jwks-rsa';
import { env } from '../config/env.js';
import axios from 'axios';
import { UserProfile } from '../models/UserProfile.js';

function getClerkJwksUri() {
  // Clerk publishable key encodes the frontend API domain after pk_test_ or pk_live_
  const pk = env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  if (!pk) return null;
  try {
    const parts = pk.split('_');
    if (parts.length >= 3) {
      const domain = Buffer.from(parts[2], 'base64').toString('utf8').replace(/\$$/, '');
      if (domain) {
        return `https://${domain}/.well-known/jwks.json`;
      }
    }
  } catch {
    return null;
  }
  return null;
}

const jwksUri = getClerkJwksUri();
const client = jwksUri
  ? jwksClient({
      jwksUri,
      cache: true,
      cacheMaxAge: 600000, // 10 minutes
      rateLimit: true,
    })
  : null;

const clerkUserCache = new Map();
async function getClerkUser(userId) {
  const cached = clerkUserCache.get(userId);
  if (cached && cached.expiresAt > Date.now()) return cached.user;
  if (!env.CLERK_SECRET_KEY) return null;
  const response = await axios.get(`https://api.clerk.com/v1/users/${userId}`, {
    headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
    timeout: 5000,
  });
  clerkUserCache.set(userId, { user: response.data, expiresAt: Date.now() + 60_000 });
  return response.data;
}

export function clearClerkUserCache(userId) {
  clerkUserCache.delete(userId);
}

function getKey(header, callback) {
  if (!client) {
    return callback(new Error('JWKS client not configured'));
  }
  client.getSigningKey(header.kid, (err, key) => {
    if (err) return callback(err);
    const signingKey = key.getPublicKey();
    callback(null, signingKey);
  });
}

export async function verifyClerkToken(token) {
  if (!client) throw new Error('Clerk JWKS client not configured');
  const decoded = await new Promise((resolve, reject) => {
    jwt.verify(token, getKey, { algorithms: ['RS256'] }, (err, payload) => {
      if (err) return reject(err);
      resolve(payload);
    });
  });
  if (!decoded?.sub) throw new Error('Invalid token claims');
  return decoded.sub;
}

export async function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid authorization token' });
  }

  const token = authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Missing token' });
  }

  try {
    req.userId = await verifyClerkToken(token);
    return next();
  } catch {
    if (!client) return res.status(503).json({ error: 'Authentication verification is not configured' });
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export async function requireProfile(req, res, next) {
  try {
    const profile = await UserProfile.findOne({ user_id: req.userId }).select('role');
    if (profile) {
      req.profileComplete = true;
      req.userRole = profile.role;
      return next();
    }
    const clerkUser = await getClerkUser(req.userId);
    if (clerkUser?.public_metadata?.role === 'admin') {
      req.profileComplete = true;
      req.userRole = 'admin';
      return next();
    }
    return res.status(403).json({ error: 'Complete your profile before continuing', code: 'PROFILE_REQUIRED' });
  } catch (error) {
    return next(error);
  }
}

export function requireRole(role) {
  return async (req, res, next) => {
    try {
      const user = await getClerkUser(req.userId);
      const actualRole = user?.public_metadata?.role || 'user';
      if (actualRole !== role) return res.status(403).json({ error: 'Forbidden' });
      req.userRole = actualRole;
      return next();
    } catch {
      return res.status(503).json({ error: 'Could not verify user permissions' });
    }
  };
}

export function requireAnyRole(roles) {
  return async (req, res, next) => {
    try {
      const user = await getClerkUser(req.userId);
      const actualRole = user?.public_metadata?.role || 'user';
      if (!roles.includes(actualRole)) return res.status(403).json({ error: 'Forbidden' });
      req.userRole = actualRole;
      return next();
    } catch {
      return res.status(503).json({ error: 'Could not verify user permissions' });
    }
  };
}

export { getClerkUser };
