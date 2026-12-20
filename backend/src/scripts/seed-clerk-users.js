import axios from 'axios';
import { env } from '../config/env.js';

const password = 'SecureFrigga2026!';
const accounts = [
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

async function ensureAccount(account, headers) {
  const response = await axios.get('https://api.clerk.com/v1/users', {
    headers,
    params: { query: account.email, limit: 100 },
    timeout: 10000,
  });
  const existing = (response.data || []).find((user) => user.email_addresses?.some(
    (address) => address.email_address.toLowerCase() === account.email.toLowerCase()
  ));
  const public_metadata = {
    ...(existing?.public_metadata || {}),
    role: account.role,
    ...(account.department ? { department: account.department } : {}),
  };

  if (existing) {
    await axios.patch(`https://api.clerk.com/v1/users/${existing.id}`, {
      password,
      public_metadata,
    }, { headers, timeout: 10000 });
    return 'updated';
  }

  await axios.post('https://api.clerk.com/v1/users', {
    email_address: [account.email],
    password,
    first_name: account.role === 'admin' ? 'Frigga Admin' : account.email.split('@')[0].replace(/[_0-9]+/g, ' '),
    public_metadata,
  }, { headers, timeout: 10000 });
  return 'created';
}

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
async function ensureAccountWithRetry(account, headers) {
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    try {
      return await ensureAccount(account, headers);
    } catch (error) {
      if (error?.response?.status !== 429 || attempt === 6) throw error;
      const retryAfter = Number(error.response.headers?.['retry-after']);
      await wait(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : attempt * 5000);
    }
  }
}

if (!env.CLERK_SECRET_KEY) throw new Error('CLERK_SECRET_KEY is required to seed demo sign-in accounts.');
const headers = { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` };
let created = 0;
let updated = 0;

try {
  for (const account of accounts) {
    const result = await ensureAccountWithRetry(account, headers);
    if (result === 'created') created += 1;
    else updated += 1;
    console.log(`${result}: ${account.email}`);
    await wait(2500);
  }
  console.log(`Finished Clerk demo account seeding (${created} created, ${updated} updated).`);
} catch (error) {
  const status = error?.response?.status;
  const message = error?.response?.data?.errors?.[0]?.message || error?.message || 'Unknown provisioning error';
  console.error(`Clerk account seeding failed${status ? ` (${status})` : ''}: ${message}`);
  process.exitCode = 1;
}
