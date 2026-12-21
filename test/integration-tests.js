import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { env } from '../backend/src/config/env.js';
import { connectToMongo, closeMongoConnection } from '../backend/src/config/db.js';

// The HTTP integration suite does not exercise Qdrant.
env.QDRANT_URL = '';
env.QDRANT_API_KEY = '';

const { default: app } = await import('../backend/src/app.js');
let server;
let baseUrl;

before(async () => {
  await connectToMongo();
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server?.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  await closeMongoConnection();
});

describe('Real Express HTTP integration', () => {
  it('serves the API health endpoint', async () => {
    const response = await fetch(`${baseUrl}/health`);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.status, 'ok');
    assert.equal(body.services.mongodb, 'connected');
  });

  it('rejects unauthenticated ticket reads with 401', async () => {
    const response = await fetch(`${baseUrl}/tickets`);
    const body = await response.json();
    assert.equal(response.status, 401);
    assert.match(body.error, /authorization token/i);
  });

  it('rejects malformed bearer tokens instead of accepting a fabricated identity', async () => {
    const response = await fetch(`${baseUrl}/tickets`, {
      headers: { Authorization: 'Bearer not-a-real-clerk-token' },
    });
    assert.equal(response.status, 401);
  });
});
