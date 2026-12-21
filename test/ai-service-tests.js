import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { env } from '../backend/src/config/env.js';

const require = createRequire(new URL('../backend/package.json', import.meta.url));
const mongoose = require('mongoose');

// Keep Qdrant out of these tests; Gemini and MongoDB remain real.
env.QDRANT_URL = '';
env.QDRANT_API_KEY = '';

const { getEmbedding, classifyDepartment, runTicketAnalysisPipeline } = await import('../backend/src/services/aiService.js');
const { Ticket } = await import('../backend/src/models/Ticket.js');
const marker = `frigga_ai_test_${Date.now()}_${process.pid}`;

before(async () => {
  await mongoose.connect(env.MONGODB_URI, { dbName: env.MONGODB_DB_NAME, serverSelectionTimeoutMS: 15000 });
});

after(async () => {
  await Ticket.deleteMany({ seed_tag: marker });
  await mongoose.disconnect();
});

describe('Real Gemini AI integration', () => {
  it('classifies a real network support request', { timeout: 45000 }, async () => {
    const result = await classifyDepartment('The corporate VPN tunnel times out every few minutes.');
    assert.equal(result.department, 'network');
    assert.ok(result.confidence >= 0 && result.confidence <= 1);
    assert.equal(typeof result.needs_triage, 'boolean');
  });

  it('returns a real Gemini embedding vector', { timeout: 45000 }, async () => {
    const vector = await getEmbedding('Integration check for an employee VPN connection issue.');
    assert.ok(Array.isArray(vector));
    assert.ok(vector.length > 0);
    assert.ok(vector.every(Number.isFinite));
  });

  it('runs Gemini ticket analysis and persists the result in MongoDB', { timeout: 60000 }, async () => {
    const ticket = await Ticket.create({
      seed_tag: marker,
      title: 'AI integration test: VPN failure',
      description: 'A user cannot keep the corporate VPN connected during work calls.',
      department: 'network',
      user_id: `test_${process.pid}`,
      status: 'pending_analysis',
    });

    await runTicketAnalysisPipeline(ticket._id.toString(), ticket.description);
    const analyzed = await Ticket.findById(ticket._id);
    assert.ok(analyzed?.analysis?.category);
    assert.ok(['P1', 'P2', 'P3', 'P4'].includes(analyzed.severity));
    assert.ok(analyzed.suggestions);
    assert.equal(analyzed.status, 'open');
  });
});
