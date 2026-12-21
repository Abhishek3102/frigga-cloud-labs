# Architecture & Design Decisions

## 1. Why Express.js Replaced FastAPI
The project targets the **MERN** stack (MongoDB, Express.js, React.js/Next.js, Node.js). Migrating the backend from FastAPI to Express.js unifies the runtime on JavaScript/Node.js, simplifies shared validation (`zod`) and deployment, and integrates directly with Mongoose, `@google/genai`, `@qdrant/js-client-rest`, and `@upstash/redis`.

## 2. Why Next.js Counts as React.js
The frontend is built with **Next.js (App Router)**, which is a React.js framework providing client/server components, file-based routing, and SSR on top of React.

## 3. Why RAG with a 0.7 Score Threshold
In `POST /chat`, user queries are embedded with `gemini-embedding-2` and searched against Qdrant's `kb_embeddings` collection with `score_threshold: 0.7`.
- If **no chunk passes 0.7**, the backend skips the LLM call and escalates directly to a department ticket—saving token cost and preventing hallucinations.
- If chunks pass 0.7, Gemini returns a structured JSON object (`{ answer, confidence, usedSources, shouldEscalate }`) validated by Zod.

## 4. Why Separate Qdrant Collections (`kb_embeddings` vs `ticket_embeddings`)
- `kb_embeddings` stores curated/approved knowledge-base articles for self-service RAG.
- `ticket_embeddings` stores historical tickets for **duplicate detection** at a stricter `0.88` cosine similarity threshold.

## 5. Why Background Analysis + Sweeper
Ticket creation (`POST /tickets`) returns `201` immediately with `pending_analysis` so the UI stays responsive. `runTicketAnalysisPipeline` runs asynchronously, and `sweeper.js` retries stuck `pending_analysis` tickets (up to 3 retries before marking `analysis_failed`) and flags SLA breaches.
# Operations reliability addendum

The existing API remains the source of truth for tickets and worker authorization. This addendum describes the new operations layer and its rollout constraints.

## Incidents and events

`backend/src/services/incidentService.js` normalizes Datadog and Grafana alert payloads, calculates a stable fingerprint from source/service/title, groups firing events into MongoDB `incidents`, and links one ticket to a newly opened incident. Recovery events close the active incident. Incident API access is admin-wide and worker-department scoped. `ALERTS_WEBHOOK_SECRET` is required for alert endpoints. `/webhooks/cloudwatch` currently accepts normalized CloudWatch alarm JSON; direct SNS envelope/signature validation is not implemented.

Socket.IO source authenticates the Clerk bearer token in the handshake and emits minimal ticket/incident update events to role, department, and private rooms. The browser bridge is currently not mounted because the registry blocked its package, so live fanout is inactive until installation. Multi-instance Socket.IO Redis adapter, sticky-session setup, and cross-instance room fanout are not wired yet.

## Queue and integration delivery

The optional BullMQ setup defines ticket-analysis and Jira-sync queues. `JiraSyncTask` is the MongoDB outbox record and BullMQ schedules retries; Jira comment operations use idempotency markers. A dedicated process can run `npm run worker`. Redis protocol credentials in `REDIS_URL` are required, separate from optional Upstash REST cache keys.

The current npm registry rejected the packages `bullmq`, `ioredis`, `socket.io`, and `socket.io-client` with HTTP 403. They are therefore optional dynamic imports and are not in the committed package manifests/lockfiles. The backend falls back to the existing local analysis/inline Jira behavior; Socket.IO events are disabled when its package is absent. Resolve package registry access, install these dependencies, update both lockfiles, then run tests/build before deploying the queue or real-time features. Do not set `REDIS_URL` expecting durability until health and worker logs confirm BullMQ is active.

## AI and runbooks

Incident investigation uses Atlas Vector Search for related ticket evidence and Gemini for a structured hypothesis and next-check report. Runbook execution is deliberately limited: an admin approval gates AI evidence review and guided manual checklists; there is no direct infrastructure mutation. Monitoring alert intake is not equivalent to reading metrics or logs from a vendor API.
