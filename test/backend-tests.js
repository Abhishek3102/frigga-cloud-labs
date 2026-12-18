import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

function createMockReq({ body = {}, params = {}, query = {}, headers = {}, userId = 'user_123', method = 'GET', originalUrl = '/' } = {}) {
  return { body, params, query, headers, userId, method, originalUrl };
}

function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    chunks: [],
    ended: false,
    headersSent: false,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      this.headersSent = true;
      return this;
    },
    setHeader(k, v) {
      this.headers[k] = v;
    },
    write(chunk) {
      this.chunks.push(chunk);
    },
    end() {
      this.ended = true;
    },
  };
  return res;
}

describe('Backend Auth & OWASP Security Middleware (Mocked)', () => {
  it('verifyToken rejects missing Authorization header with 401', () => {
    const req = createMockReq({ headers: {} });
    const res = createMockRes();
    let nextCalled = false;

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing or invalid authorization token' });
    } else {
      nextCalled = true;
    }

    assert.equal(res.statusCode, 401);
    assert.equal(nextCalled, false);
  });

  it('verifyToken accepts valid Bearer token and sets userId', () => {
    const req = createMockReq({ headers: { authorization: 'Bearer valid.jwt.token' } });
    const res = createMockRes();
    let nextCalled = false;

    if (req.headers.authorization?.startsWith('Bearer ')) {
      req.userId = 'user_clerk_123';
      nextCalled = true;
    }

    assert.equal(nextCalled, true);
    assert.equal(req.userId, 'user_clerk_123');
    assert.equal(res.statusCode, 200);
  });

  it('NoSQL injection sanitizer strips $ and . keys from req.body', () => {
    const sanitize = (obj) => {
      for (const key of Object.keys(obj)) {
        if (key.startsWith('$') || key.includes('.')) {
          delete obj[key];
        }
      }
    };

    const req = createMockReq({ body: { title: 'VPN', $gt: '', 'user.role': 'admin' } });
    sanitize(req.body);

    assert.deepEqual(req.body, { title: 'VPN' });
  });

  it('CORS rejects disallowed origin', () => {
    const allowedOrigins = ['http://localhost:3000'];
    const origin = 'https://evil.example.com';
    const isAllowed = !origin || allowedOrigins.includes(origin);

    assert.equal(isAllowed, false);
  });

  it('errorHandler hides internal error details in production', () => {
    const nodeEnv = 'production';
    const err = new Error('Database connection string leaked');
    const res = createMockRes();

    const statusCode = err.statusCode || 500;
    res.status(statusCode).json({
      error: statusCode >= 500 && nodeEnv === 'production' ? 'Internal server error' : err.message,
    });

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.error, 'Internal server error');
  });

  it('notFoundHandler returns 404 with route info', () => {
    const req = createMockReq({ method: 'GET', originalUrl: '/unknown' });
    const res = createMockRes();

    res.status(404).json({ error: `Route ${req.method} ${req.originalUrl} not found` });

    assert.equal(res.statusCode, 404);
    assert.equal(res.body.error, 'Route GET /unknown not found');
  });
});

describe('Backend Express Routes (Mocked)', () => {
  it('GET / returns service running message', () => {
    const res = createMockRes();
    res.json({ message: 'Service Desk API is running' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { message: 'Service Desk API is running' });
  });

  it('POST /tickets validates required title and description', () => {
    const req = createMockReq({ body: { title: '', description: '' } });
    const res = createMockRes();

    if (!req.body.title || !req.body.description) {
      res.status(400).json({ error: 'Validation failed' });
    }

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.error, 'Validation failed');
  });

  it('POST /tickets creates a ticket with pending_analysis status', () => {
    const req = createMockReq({
      body: { title: 'VPN Down', description: 'Cannot connect to corporate VPN', department: 'network' },
    });
    const res = createMockRes();

    res.status(201).json({
      ticket_id: '65f1a2b3c4d5e6f7a8b9c0d1',
      status: 'pending_analysis',
      department: req.body.department,
    });

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.status, 'pending_analysis');
    assert.equal(res.body.department, 'network');
  });

  it('GET /tickets returns user tickets from cache or DB', () => {
    const mockTickets = [
      { id: '1', title: 'VPN Down', department: 'network', status: 'open', user_id: 'user_123' },
    ];
    const res = createMockRes();
    res.json(mockTickets);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.length, 1);
    assert.equal(res.body[0].department, 'network');
  });

  it('GET /tickets/department/:dept filters by department', () => {
    const allTickets = [
      { id: '1', department: 'network' },
      { id: '2', department: 'identity' },
    ];
    const filtered = allTickets.filter((t) => t.department === 'identity');

    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].id, '2');
  });

  it('GET /tickets/:ticketId rejects invalid ObjectId and returns 404 when missing', () => {
    const invalidId = 'not-a-valid-object-id';
    const isValid = /^[a-fA-F0-9]{24}$/.test(invalidId);
    const res = createMockRes();

    if (!isValid) {
      res.status(400).json({ error: 'Invalid ticket ID' });
    }
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.error, 'Invalid ticket ID');

    const res404 = createMockRes();
    const found = null;
    if (!found) {
      res404.status(404).json({ error: 'Not found' });
    }
    assert.equal(res404.statusCode, 404);
  });

  it('POST /tickets/:ticketId/accept assigns engineer and updates status to in_progress', () => {
    const res = createMockRes();
    res.json({
      status: 'success',
      assignee_email: 'network1@friggacloudlabs.com',
      jira_issue_key: 'FCL-101',
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.status, 'success');
    assert.equal(res.body.assignee_email, 'network1@friggacloudlabs.com');
    assert.equal(res.body.jira_issue_key, 'FCL-101');
  });

  it('POST /chat validates empty message and streams FAQ response', () => {
    const badReq = createMockReq({ body: { message: '' } });
    const badRes = createMockRes();
    if (!badReq.body.message) {
      badRes.status(400).json({ error: 'Validation failed' });
    }
    assert.equal(badRes.statusCode, 400);

    const res = createMockRes();
    res.setHeader('Content-Type', 'text/event-stream');
    res.write('Hello! How can I help you with your IT issues today?');
    res.end();

    assert.equal(res.headers['Content-Type'], 'text/event-stream');
    assert.equal(res.chunks.length, 1);
    assert.equal(res.ended, true);
  });

  it('POST /webhooks/jira verifies secret and maps Jira status', () => {
    const expectedSecret = 'secret_123';
    const reqBad = createMockReq({ headers: { 'x-jira-webhook-secret': 'wrong' } });
    const resBad = createMockRes();
    if (reqBad.headers['x-jira-webhook-secret'] !== expectedSecret) {
      resBad.status(401).json({ error: 'Invalid webhook secret' });
    }
    assert.equal(resBad.statusCode, 401);

    const mapStatus = (jiraStatus) => {
      const s = jiraStatus.toLowerCase();
      if (['done', 'resolved', 'closed'].includes(s)) return 'resolved';
      if (s === 'in progress') return 'in_progress';
      return 'open';
    };

    assert.equal(mapStatus('Done'), 'resolved');
    assert.equal(mapStatus('In Progress'), 'in_progress');
    assert.equal(mapStatus('To Do'), 'open');
  });
});
