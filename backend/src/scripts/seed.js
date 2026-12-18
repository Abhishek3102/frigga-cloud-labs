import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { fileURLToPath } from 'url';
import { env } from '../config/env.js';
import { Ticket } from '../models/Ticket.js';
import { calculateSlaDueAt, normalizeDepartment } from '../utils/sla.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

async function seed() {
  await mongoose.connect(env.MONGODB_URI, { dbName: env.MONGODB_DB_NAME });
  const db = mongoose.connection.db;

  // 1. Seed demo users
  await db.collection('users').deleteMany({});
  const users = [
    { email: 'admin@friggacloudlabs.com', role: 'admin', department: 'all' },
    { email: 'identity1@friggacloudlabs.com', role: 'engineer', department: 'identity' },
    { email: 'network1@friggacloudlabs.com', role: 'engineer', department: 'network' },
    { email: 'endpoint1@friggacloudlabs.com', role: 'engineer', department: 'endpoint' },
    { email: 'business_apps1@friggacloudlabs.com', role: 'engineer', department: 'business_apps' },
  ].map((u) => ({
    ...u,
    company: 'Frigga Cloud Labs',
    password_hash: hashPassword('SecureFrigga2026!'),
    created_at: new Date().toISOString(),
  }));
  await db.collection('users').insertMany(users);

  // 2. Seed sample tickets from backend/csvs/tickets.csv (first 25)
  const csvPath = path.resolve(__dirname, '../../csvs/tickets.csv');
  if (fs.existsSync(csvPath)) {
    const lines = fs.readFileSync(csvPath, 'utf8').trim().split('\n').slice(1, 26);
    const docs = lines.map((line) => {
      const cols = line.split(',');
      const priority = cols[4] || 'P3';
      const status = cols[5] === 'pending' ? 'open' : (cols[5] || 'open');
      const dept = normalizeDepartment(cols[10]);
      const summary = (cols[11] || 'Engineering Issue').replace(/^"|"$/g, '');
      const desc = (cols[12] || summary).replace(/^"|"$/g, '');
      return {
        title: summary,
        description: desc,
        department: dept,
        severity: ['P1', 'P2', 'P3', 'P4'].includes(priority) ? priority : 'P3',
        sla_due_at: calculateSlaDueAt(priority),
        status: ['open', 'in_progress', 'resolved', 'closed'].includes(status) ? status : 'open',
        user_id: 'seed_user_1',
        created_at: cols[1] || new Date().toISOString(),
      };
    });
    await Ticket.deleteMany({ user_id: 'seed_user_1' });
    await Ticket.insertMany(docs);
    console.log(`Seeded ${docs.length} tickets and ${users.length} users.`);
  }

  await mongoose.connection.close();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
