# Frigga Cloud Labs — AI-Powered Service Desk

## 1. Project Name & Description
**Frigga Cloud Labs — AI-Powered Service Desk** is a full-stack MERN (**MongoDB, Express.js, React.js/Next.js, Node.js**) engineering and IT service desk platform. It connects fragmented engineering workflows—cloud infrastructure, CI/CD, observability, incident response, identity/access, and business applications—into a unified, AI-automated triage and resolution layer.

> **React.js Note:** The frontend is built with **Next.js (App Router)**, which is a React.js framework providing client/server components, file-based routing, and SSR on top of React.

---

## 2. Features & Functionality
- **Zero-Touch AI Triage**: Automatically classifies incoming tickets into `network`, `identity`, `endpoint`, or `business_apps` with `classification_confidence` and a `needs_triage` flag for low-confidence items.
- **Severity & SLA Engine**: Extracts P1–P4 severity with a one-line reason, computes `sla_due_at`, flags SLA breaches via a background sweeper, and sends Slack alerts (when `SLACK_WEBHOOK_URL` is configured).
- **Self-Service RAG Chat**: Streams answers grounded in Qdrant `kb_embeddings` (`gemini-embedding-2`, `score_threshold: 0.7`) with source citations, thumbs up/down feedback, and automatic ticket escalation when no KB match exists.
- **Duplicate Detection & Merging**: Embeds tickets into Qdrant `ticket_embeddings` (`0.88` threshold) and lets engineers merge duplicates into a parent incident (`affected_users_count`).
- **Full Ticket Lifecycle**: Atomic ticket acceptance (preventing duplicate Jira creation), comments, resolution notes, reopen, audit `history[]`, and one-click "Add to Knowledge Base".
- **Bidirectional Jira & Alert Webhooks**: Creates Jira tasks on accept, syncs Jira status via `POST /webhooks/jira`, and ingests Datadog/Grafana/CloudWatch alerts via `POST /webhooks/alerts`.
- **Admin Analytics API & OWASP Security**: MongoDB aggregation analytics (`GET /admin/analytics` API endpoint), Helmet, origin-restricted CORS, rate limiting, NoSQL injection sanitization, secret redaction, and Clerk JWT verification.

---

## 3. Technologies Used
- **Frontend**: Next.js (React.js), TypeScript, Tailwind CSS, Clerk (`@clerk/nextjs`)
- **Backend**: Node.js (ESM), Express.js 5, Mongoose, Zod
- **Databases & Caching**: MongoDB, Qdrant (Vector DB), Upstash Redis
- **AI & Embeddings**: Google Gemini (`gemini-3.5-flash-lite` via `GEMINI_MODEL` env var for LLM, `gemini-embedding-2` for 768-dim vectors)
- **Integrations & DevOps**: Jira REST API & Webhooks, Slack Incoming Webhooks, Docker Compose, GitHub Actions, `node:test`

---

## 4. Application Architecture (HLD & LLD)

### High-Level Design (HLD)

<img width="2688" height="1512" alt="Gemini_Generated_Image_3e82e343c5fcf925" src="https://github.com/user-attachments/assets/fda4e980-d9d6-4cd9-990f-8755d38d9a2d" />


### Design Decisions
- **0.7 & 0.88 Thresholds**: Chat RAG uses `0.7` in `kb_embeddings` to skip the LLM and escalate directly when no relevant KB article exists; duplicate detection uses a stricter `0.88` in `ticket_embeddings` to avoid false merges.
- **Atomic Accept**: `findOneAndUpdate({ _id, status: 'open' }, ...)` guarantees only one engineer can claim a ticket and create a Jira issue.
- See [ARCHITECTURE.md](file:///c:/frigga%20cloud%20labs/ARCHITECTURE.md) for full HLD/LLD reasoning.

---

## 5. End-to-End User Workflows
1. **End User (Requester)**: Signs in via Clerk → asks `ChatWidget` (`POST /chat`) → receives cited KB answer or auto-escalated ticket → tracks status, SLA, and comments (`GET /tickets`, `POST /tickets/:id/comments`).
2. **Department Engineer**: Views department queue (`GET /tickets/department/:dept`) → atomically accepts ticket (`POST /tickets/:id/accept`, creating a Jira Task) → merges duplicates or resolves (`POST /tickets/:id/resolve`, optionally embedding into `kb_embeddings`).
3. **Admin & Automated Webhooks**: Queries `GET /admin/analytics` for SLA breach and AI deflection metrics; monitoring tools trigger `POST /webhooks/alerts`; Jira status updates trigger `POST /webhooks/jira` (verified with `crypto.timingSafeEqual`).

---

## 6. Setup & Installation

### External Services
- **Required**: MongoDB, Google Gemini API key (`GEMINI_API_KEY`), Clerk (`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`).
- **Optional (graceful degradation)**: Qdrant, Upstash Redis, Jira, Slack (`SLACK_WEBHOOK_URL`).

### Environment Files
1. **Backend**: Copy `.env.example` to `backend/.env` and fill in your keys.
2. **Frontend**: Create `client/.env.local` with:
   ```env
   NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
   CLERK_SECRET_KEY=sk_test_...
   NEXT_PUBLIC_BACKEND_URL=http://localhost:8000
   ```
3. **Install & Seed**:
   ```bash
   cd backend && npm install && npm run seed
   cd ../client && npm install
   ```
   > **Demo logins**: run `cd backend && npm run seed:clerk` to create or reset the Clerk demo accounts listed in `creds.txt`. These accounts use the Clerk instance configured by `backend/.env`. Worker accounts complete the required profile setup on first sign-in; admins go directly to the dashboard. `npm run seed` also provisions these accounts before loading sample tickets.
   > **Real Jira demo issues**: configure `JIRA_DOMAIN`, `JIRA_USER_EMAIL`, `JIRA_API_TOKEN`, and `JIRA_PROJECT_KEY`, then run `cd backend && npm run seed:demo-tickets`. This creates real Jira Tasks for every seeded account and saves each returned Jira key on the matching MongoDB ticket. The operation uses stable demo labels and is safe to rerun.

---

## 7. Running the Application & Tests
- **Local Development**:
  ```bash
  # Terminal 1 (Backend on port 8000)
  cd backend && npm run dev

  # Terminal 2 (Frontend on port 3000)
  cd client && npm run dev
  ```
- **Docker Compose**:
  ```bash
  docker-compose up --build
  ```
- **Run Tests** (external services are mocked, so tests run without API keys):
  ```bash
  cd backend && npm test
  ```

---

## 8. Demonstration
```bash
# Health check (reports MongoDB, Redis, Qdrant, Gemini status)
curl http://localhost:8000/health

# Inbound monitoring alert webhook
curl -X POST http://localhost:8000/webhooks/alerts \
  -H "Content-Type: application/json" \
  -H "x-alerts-webhook-secret: your_alerts_webhook_secret" \
  -d '{"source":"datadog","title":"EKS Pod OOMKilled","description":"payment-service pod restarting","severity":"P1"}'
```

---

## 9. AI Development Experience (Code0)
Used **Code0** as an AI pair-programming assistant alongside **Google Gemini** for runtime AI features. Key tasks and corrections where AI output was fixed and verified:
1. **Express 5 `express-mongo-sanitize` Fix**: Rejected the initial `app.use(mongoSanitize())` setup after it threw `Cannot set property query of #<IncomingMessage> which has only a getter` in Express 5; replaced it with in-place sanitization of `req.body`, `req.params`, and `req.query`.
2. **Structured RAG Escalation**: Replaced brittle `"I do not know"` string matching with Zod-validated JSON (`{ answer, confidence, usedSources, shouldEscalate }`) and a Qdrant `0.7` score threshold short-circuit.
3. **Atomic Accept & Sweeper**: Replaced non-atomic `findById` + `update` and fake fallback emails with atomic `findOneAndUpdate` and a background sweeper.

See [AI_USAGE.md](file:///c:/frigga%20cloud%20labs/AI_USAGE.md) for the full log and verification steps.

---

## 10. Known Limitations
- **Jira Sync**: Eventually consistent via webhooks; a failed Jira API call during `/accept` leaves the ticket in `in_progress` with `jira_sync: "failed"`.
- **Chat History TTL**: Stored in Upstash Redis and expires after 30 minutes.
- **Department Scope**: Auto-classification is limited to four departments (`network`, `identity`, `endpoint`, `business_apps`).
- **AI Review**: AI-generated severity, classification, and KB answers can be wrong and should be reviewed by engineers.
- **Sweeper Scaling**: Runs in-process inside the API server and would require a distributed lock for multi-instance deployments.
- **Frontend Tests**: Automated tests cover backend routes, utilities, and logical flows (`cd backend && npm test`); there are no automated browser/UI tests for the Next.js frontend.


---

# SCREENSHOTS : 

<img width="1998" height="1609" alt="image" src="https://github.com/user-attachments/assets/e7941dd9-1ae5-4145-a0db-88001afc0212" />

---

<img width="1096" height="912" alt="image" src="https://github.com/user-attachments/assets/70231171-3c0f-4131-8df9-2cf8cb3d3a3f" />


---

<img width="556" height="750" alt="image" src="https://github.com/user-attachments/assets/4553c5d0-e898-458e-bdd4-217f5bcbda2e" />




