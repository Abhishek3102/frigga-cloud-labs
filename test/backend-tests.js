import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { env } from '../backend/src/config/env.js';
import { Ticket } from '../backend/src/models/Ticket.js';
import { getRedis } from '../backend/src/config/redis.js';

const require = createRequire(new URL('../backend/package.json', import.meta.url));
const axios = require('axios');
const mongoose = require('mongoose');

const marker = `frigga_test_${Date.now()}_${process.pid}`;

before(async () => {
  await mongoose.connect(env.MONGODB_URI, { dbName: env.MONGODB_DB_NAME, serverSelectionTimeoutMS: 15000 });
});

after(async () => {
  await Ticket.deleteMany({ seed_tag: { $regex: `^${marker}` } });
  await mongoose.disconnect();
});

describe('Configured real services', () => {
  it('connects to MongoDB and writes/reads/deletes an isolated ticket', async () => {
    assert.equal(mongoose.connection.readyState, 1);
    const tag = `${marker}_mongo`;
    const ticket = await Ticket.create({
      seed_tag: tag,
      title: 'Integration test ticket',
      description: 'Temporary real MongoDB integration record.',
      department: 'endpoint',
      user_id: `test_${process.pid}`,
      status: 'open',
    });
    const stored = await Ticket.findOne({ seed_tag: tag });
    assert.equal(stored?._id.toString(), ticket._id.toString());
    await Ticket.deleteOne({ _id: ticket._id });
    assert.equal(await Ticket.exists({ _id: ticket._id }), null);
  });

  it('round-trips an expiring key through the configured Redis service', async () => {
    const redis = getRedis();
    assert.ok(redis, 'UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must be configured');
    const key = `${marker}:redis`;
    try {
      await redis.set(key, marker, { ex: 30 });
      assert.equal(await redis.get(key), marker);
    } finally {
      await redis.del(key);
    }
  });

  it('authenticates to Clerk and finds the seeded admin account', async () => {
    assert.ok(env.CLERK_SECRET_KEY, 'CLERK_SECRET_KEY must be configured');
    const response = await axios.get('https://api.clerk.com/v1/users', {
      headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
      params: { query: 'admin@friggacloudlabs.com', limit: 100 },
      timeout: 15000,
    });
    const admin = response.data.find((user) => user.email_addresses?.some(
      (address) => address.email_address.toLowerCase() === 'admin@friggacloudlabs.com'
    ));
    assert.ok(admin, 'The seeded admin must exist in the configured Clerk instance');
    assert.equal(admin.public_metadata?.role, 'admin');
  });

  it('can read the configured Jira project and a real issue', async () => {
    assert.ok(env.JIRA_API_TOKEN && env.JIRA_USER_EMAIL && env.JIRA_DOMAIN && env.JIRA_PROJECT_KEY);
    const auth = Buffer.from(`${env.JIRA_USER_EMAIL}:${env.JIRA_API_TOKEN}`).toString('base64');
    const headers = { Authorization: `Basic ${auth}`, Accept: 'application/json' };
    const base = env.JIRA_DOMAIN.replace(/\/+$/, '');
    const project = await axios.get(`${base}/rest/api/3/project/${env.JIRA_PROJECT_KEY}`, { headers, timeout: 15000 });
    assert.equal(project.data.key, env.JIRA_PROJECT_KEY);
    const issue = await axios.get(`${base}/rest/api/3/issue/${env.JIRA_PROJECT_KEY}-1`, {
      headers,
      params: { fields: 'summary,status' },
      timeout: 15000,
    });
    assert.equal(issue.data.key, `${env.JIRA_PROJECT_KEY}-1`);
    assert.ok(issue.data.fields?.summary);
  });
});
