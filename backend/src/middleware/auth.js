import jwt from 'jsonwebtoken';
import jwksClient from 'jwks-rsa';
import { env } from '../config/env.js';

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
    if (client) {
      const decoded = await new Promise((resolve, reject) => {
        jwt.verify(token, getKey, { algorithms: ['RS256'] }, (err, payload) => {
          if (err) return reject(err);
          resolve(payload);
        });
      });
      if (!decoded?.sub) {
        return res.status(401).json({ error: 'Invalid token claims' });
      }
      req.userId = decoded.sub;
      return next();
    }

    // Fallback if JWKS URI cannot be derived (e.g., local test without Clerk PK)
    const decoded = jwt.decode(token);
    if (!decoded || !decoded.sub) {
      return res.status(401).json({ error: 'Invalid token claims' });
    }
    req.userId = decoded.sub;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}
