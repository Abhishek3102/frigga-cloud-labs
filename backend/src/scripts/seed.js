import fs from 'fs';
import path from 'path';
import axios from 'axios';
import mongoose from 'mongoose';
import { fileURLToPath } from 'url';
import { env } from '../config/env.js';
import { Ticket } from '../models/Ticket.js';
import { calculateSlaDueAt, normalizeDepartment } from '../utils/sla.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const demoAccounts = [
  { email: 'admin@friggacloudlabs.com', role: 'admin' },
  { email: 'identity1@friggacloudlabs.com', role: 'worker', department: 'identity' },
  { email: 'identity2@friggacloudlabs.com', role: 'worker', department: 'identity' },
  { email: 'network1@friggacloudlabs.com', role: 'worker', department: 'network' },
  { email: 'network2@friggacloudlabs.com', role: 'worker', department: 'network' },
  { email: 'endpoint1@friggacloudlabs.com', role: 'worker', department: 'endpoint' },
  { email: 'endpoint2@friggacloudlabs.com', role: 'worker', department: 'endpoint' },
  { email: 'business_apps1@friggacloudlabs.com', role: 'worker', department: 'business_apps' },
  { email: 'business_apps2@friggacloudlabs.com', role: 'worker', department: 'business_apps' },
];

async function ensureClerkAccount(account) {
  if (!env.CLERK_SECRET_KEY) throw new Error('CLERK_SECRET_KEY is required to seed demo sign-in accounts.');
  const headers = { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` };
  const list = await axios.get('https://api.clerk.com/v1/users', {
    headers,
    params: { query: account.email, limit: 100 },
    timeout: 10000,
  });
  const existing = (list.data || []).find((user) => user.email_addresses?.some(
    (address) => address.email_address.toLowerCase() === account.email.toLowerCase()
  ));
  const public_metadata = {
    ...(existing?.public_metadata || {}),
    role: account.role,
    ...(account.department ? { department: account.department } : {}),
  };

  if (existing) {
    await axios.patch(`https://api.clerk.com/v1/users/${existing.id}`, {
      password: 'SecureFrigga2026!',
      public_metadata,
    }, { headers, timeout: 10000 });
    return 'updated';
  }

  await axios.post('https://api.clerk.com/v1/users', {
    email_address: [account.email],
    password: 'SecureFrigga2026!',
    first_name: account.role === 'admin' ? 'Frigga Admin' : account.email.split('@')[0].replace(/[_0-9]+/g, ' '),
    public_metadata,
  }, { headers, timeout: 10000 });
  return 'created';
}

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
async function ensureClerkAccountWithRetry(account) {
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    try {
      return await ensureClerkAccount(account);
    } catch (error) {
      if (error?.response?.status !== 429 || attempt === 6) throw error;
      const retryAfter = Number(error.response.headers?.['retry-after']);
      await wait(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : attempt * 5000);
    }
  }
}

async function seed() {
  await mongoose.connect(env.MONGODB_URI, { dbName: env.MONGODB_DB_NAME });

  // 1. Provision Clerk accounts, which are the identities used by the UI.
  const results = [];
  for (const account of demoAccounts) {
    results.push({ email: account.email, result: await ensureClerkAccountWithRetry(account) });
    await wait(2500);
  }
  console.log(`Provisioned ${results.length} Clerk accounts (${results.filter((row) => row.result === 'created').length} created, ${results.filter((row) => row.result === 'updated').length} updated).`);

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
        embedding: `${summary}\n${desc}`,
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
    console.log(`Seeded ${docs.length} sample tickets.`);
  }

  await mongoose.connection.close();
}

seed().catch((err) => {
  const status = err?.response?.status;
  const message = err?.response?.data?.errors?.[0]?.message || err?.message || 'Unknown seed error';
  console.error(`Seed failed${status ? ` (${status})` : ''}: ${message}`);
  process.exit(1);
});
