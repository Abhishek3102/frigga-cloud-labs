# Frigga Cloud Labs: what the platform does

This guide describes the current implementation in this repository. It focuses on what happens when someone uses the site and which service stores or processes each part.

## What runs where

- **`client/`** is the Next.js site. It renders the public landing page, sign-in and onboarding, dashboards, ticket forms, ticket previews, and admin views.
- **`backend/`** is an Express API. It verifies Clerk bearer tokens, checks profiles and roles, applies ticket rules, calls AI/Jira services, and reads or writes MongoDB and Redis.
- **Clerk** signs users in and supplies the authenticated identity and public role metadata. The browser does not send a user ID to decide who owns a ticket; the API gets that ID from the verified token.
- **MongoDB** is the durable store for user profiles, tickets, ticket history/comments, and chat feedback.
- **Gemini** classifies submitted requests and creates ticket analysis and answer text.
- **MongoDB Atlas Vector Search** searches the `tickets.embedding` text field through the Atlas `autoembed_index`. Atlas Automated Embedding creates the document and query embeddings. The old Qdrant runtime path is commented out and is not used.
- **Upstash Redis** is used for short lived chat history and a short lived cache of a signed in user's ticket list. It is optional in the current backend.
- **Jira** is connected through the configured Jira REST API and an inbound webhook. Details about the current direction of synchronization are below.

## Run it locally

Use separate terminals from the repository root:

```powershell
cd backend
npm install
npm run dev
```

```powershell
cd client
npm install
npm run dev
```

The site defaults to `http://localhost:3000`; the API defaults to port `8000`. The backend loads `backend/.env`. The client needs its own local Next.js environment file for Clerk and the public API origin. Keep actual credentials in environment files or the hosting provider's secret settings. Do not put secrets in this guide or in client `NEXT_PUBLIC_*` variables.

For a production build of the site, run `npm run build` from `client/`. For the backend, `npm start` runs `backend/src/server.js`; the API connects to MongoDB before it starts accepting traffic. The old Qdrant initialization import and call are commented out.

## Sign in, roles, and onboarding

1. Clerk handles sign in and provides a signed token to the site.
2. The Next.js proxy sends signed-in users without `publicMetadata.profile_complete === true` to `/onboarding`. Admins are exempt.
3. The onboarding form posts name, age, gender, and department to `POST /profile` with the Clerk token.
4. The API validates the fields, fetches the user's account from Clerk, and derives the role from Clerk public metadata. It does not accept a role from the form.
5. A worker's department is taken from their Clerk assignment and must match the submitted department. The profile is saved in MongoDB and Clerk metadata is marked complete.
6. Protected API routes verify the token using Clerk's JWKS and load/check the profile. Admin-only and worker-only routes enforce their roles on the API, so changing a URL or request body does not grant access.

The four department slugs used by the app are `network`, `identity`, `endpoint`, and `business_apps`.

## A normal ticket: from request to analysis

1. A signed-in user submits a title and description from `/dashboard/tickets/new`. The form posts to `POST /tickets`.
2. The API validates and redacts the supplied text. If a department is not supplied, Gemini classifies it into one of the four supported departments and returns a confidence score. Low confidence marks the ticket for triage.
3. The API creates a MongoDB ticket with `pending_analysis` status and a history entry. It returns the new MongoDB ID to the site.
4. In the background, Gemini extracts category, priority, severity, affected system, tags, and suggested troubleshooting steps.
5. The ticket's `embedding` field stores searchable text (title, description, and later AI suggestions/resolution). Atlas indexes that field and produces embeddings automatically. The backend uses MongoDB `$vectorSearch` to retrieve similar tickets. It calculates an SLA due time and stores the analysis and suggestions on the ticket.
6. On success, the ticket becomes `open` (shown in the UI as **Received**). The user's ticket list can be cached briefly in Redis; creating a ticket invalidates that cache.
7. A periodic backend sweeper retries tickets stuck in analysis and flags SLA breaches. It can post an SLA alert to Slack when `SLACK_WEBHOOK_URL` is configured.

The ticket record is the source of truth for this app. It includes the original description, department, status, severity, assignment, optional Jira key, analysis, suggestions, comments, and an audit history.

Ticket form submissions and chatbot escalations now share the same `createAndAnalyzeTicket` workflow. Both classify the request, create a `pending_analysis` MongoDB ticket, and start the same Gemini analysis and Atlas similarity search. Tickets created from chat include a `chat escalation` history detail so the origin is visible in the audit trail.

### Platform knowledge used by chat

`run.md` is also the source document for platform knowledge. It explains the actual routes, roles, ticket lifecycle, Jira behavior, chat limits, and services in this repository. Run `npm run seed:platform-knowledge` from `backend/` to split the guide into searchable sections and upsert them into the existing MongoDB `tickets` collection as records with `record_type: "knowledge"`. Their `embedding` field contains the section text and `knowledge_content` holds the answer source; the existing Atlas auto-embedding index generates and refreshes the vectors. This uses the current `MONGODB_VECTOR_INDEX` and needs no new credentials or additional vector index.

Chat searches these knowledge records alongside resolved support tickets. It sends retrieved text to Gemini, which answers platform questions only from that evidence and cites the retrieved section titles. Knowledge records are excluded from ticket queues, worker actions, and admin ticket analytics. If a recognizable platform question has no matching guide section, the assistant says it could not verify the answer instead of opening an unrelated IT ticket. New or edited sections in this guide become searchable after rerunning the seed command and waiting for Atlas to refresh its index.

## Worker ticket queue and status changes

Workers' dashboard summary includes unassigned `open` tickets from their own department, plus tickets assigned to that worker that are in progress or awaiting analysis. A worker can open a ticket preview without leaving the dashboard.

The preview's status choices use the database statuses already used by the backend:

| Label in preview | Stored status | What the API allows |
| --- | --- | --- |
| Received | `open` | A worker can claim it, changing it to `in_progress`. Returning a ticket to `open` is allowed only for its current assignee. |
| In progress | `in_progress` | The worker who claimed it can mark it done. |
| Done | `resolved` | The assigned worker can reopen it to `open`. |

The new `PATCH /tickets/:ticketId/status` route verifies the Clerk worker role, loads their MongoDB profile, checks that the ticket is in their department, validates the requested status, and applies ownership rules. Claiming an open issue records the worker ID, available email, first response time, and a history event. Resolving records the resolution time and another history event. Updates use a status-conditioned MongoDB write so two workers cannot both claim the same open issue. The ticket owner's cached list is invalidated after a successful update.

`pending_analysis` and `analysis_failed` tickets display as received, but cannot be claimed from the dropdown until analysis makes them open. If a ticket is assigned to another worker, the API rejects the claim. Admin previews are read-only; the backend status route requires a worker role regardless of UI.

## Ticket previews and 404 behavior

Dashboard and admin department ticket cards now open an in-page preview. The preview loads `GET /tickets/:ticketId` using the signed Clerk token and shows request details, department, severity, status, assignee, AI suggestions, resolution note, and Jira link when available. Escape or clicking the backdrop closes it.

The API's ticket detail route checks access: admins may view any ticket, a worker may view tickets in their department, and a regular user may view only tickets they submitted. A request outside those rules is rejected by the backend even if someone manually edits the ticket ID. The card preview avoids taking users to a route that previously rendered as a 404 in their browser.

## Chat assistant behavior

The chat UI posts each user message to `POST /chat`. The API redacts secrets and first handles a few exact basic greetings/FAQ prompts. For other messages, it searches the MongoDB tickets collection with Atlas Vector Search using the `embedding` field and the index named by `MONGODB_VECTOR_INDEX` (default `autoembed_index`).

- The search retrieves resolved tickets with resolution notes or AI troubleshooting suggestions, plus seeded `record_type: "knowledge"` sections from this guide. Gemini drafts an evidence based answer from whichever relevant context Atlas returns.
- If no relevant resolved ticket or platform-guide section matches, or Gemini says the evidence for an IT issue is insufficient, the API classifies the issue and creates a ticket for the appropriate department. Recognized platform questions with insufficient guide evidence get a clear fallback and do not create an unrelated IT ticket.
- Redis, when configured, stores only the latest 20 chat messages per user with a 30 minute expiry.
- Each authenticated user's quota is stored in MongoDB: four chat requests per UTC day, with at least 20 seconds between requests. The limit includes the simple greeting/FAQ responses. The API rejects extra requests with HTTP 429 and a retry time; the site displays the remaining count and countdown.
- `POST /chat/feedback` stores a rating and resolution/escalation flags in MongoDB for later admin analytics.

Chat escalation now uses the shared ticket creation and analysis workflow described above. It does not create a Jira issue at escalation time; Jira creation still happens when a worker accepts the ticket.

## Admin and department views

Admin department totals are aggregated from MongoDB ticket records. Worker lists combine saved worker profiles with Clerk's worker metadata, then count tickets assigned to each worker and sort workers by resolved ticket count. Admin department issue cards use the read-only ticket preview.

The analytics API aggregates ticket counts by department/severity, SLA breach counts, and chat feedback. Its AI deflection rate is calculated from stored feedback flags; it is not a live measurement of every assistant response.

## Jira integration: what is connected today

- The demo seeding script creates/finds actual Jira issues and stores their keys in the MongoDB ticket records.
- The worker accept endpoint can create a Jira issue for an accepted ticket when the Jira domain, account email, API token, and project key are configured. It stores the Jira issue key and sync result on the ticket.
- `POST /webhooks/jira` accepts Jira issue status events, checks `x-jira-webhook-secret` when configured, maps Jira's Done/Resolved/Closed to `resolved` and In Progress to `in_progress`, then updates the matching MongoDB ticket by Jira key.
- The status dropdown updates MongoDB and history, then attempts the matching Jira transition for linked issues (`open` to Open/To Do/Backlog, `in_progress` to In Progress, and `resolved` to Done/Resolved/Closed). A worker's first claim also syncs the newly created Jira issue to In Progress. Comments added through the app are sent to the linked Jira issue as well. Jira failures do not roll back the MongoDB operation; they are logged and `jira_sync` is set to `failed`, while successful calls set it to `synced`. This is best-effort synchronous synchronization; there is no durable retry queue or in-app retry action yet, so failed syncs need manual reconciliation. The inbound webhook remains Jira-to-app synchronization and does not echo changes back to Jira.

For Jira webhook events to match a ticket, that ticket needs a `jira_issue_key`. Configure Jira to send issue status events to the deployed backend's `/webhooks/jira` URL and configure the same shared secret in Jira and `JIRA_WEBHOOK_SECRET` in the backend environment.

## Operations reliability and incident response

### Live updates

Socket.IO source defines authenticated rooms for ticket and incident update notifications. The browser bridge is not currently mounted because package installation is blocked (see below), so the page uses manual refresh today. Once enabled, the connection presents its Clerk token during the handshake; the server verifies it and joins only the user's private room, their worker department room, or the admin room. Events contain IDs, status, department, and action metadata, not ticket descriptions or personal data.

The Socket.IO backend and browser bridge source is present but inactive in this checkout because the configured npm registry returned HTTP 403 for `socket.io` and `socket.io-client`. Install those two packages, mount the bridge in the root layout, and commit the generated lockfile before expecting live events. Set client `NEXT_PUBLIC_REALTIME_URL` to the public backend origin when it differs from `NEXT_PUBLIC_API_URL`. Render supports WebSockets; allow the client origin in `ALLOWED_ORIGINS`. For multiple backend instances, configure a Socket.IO Redis adapter and sticky sessions; this repository currently uses process-local rooms, so broadcasts across instances are not guaranteed.

### Durable jobs and Jira reconciliation

The BullMQ integration defines separate `frigga-ticket-analysis` and `frigga-jira-sync` queues. Ticket analysis retries transient failures with exponential backoff. Jira changes/comments are written as MongoDB outbox tasks before they are queued; workers retry them and periodically reconcile MongoDB tasks left failed. Comment retries add a stable operation marker and check Jira comments first to avoid duplicate comments. MongoDB remains the app's status source of truth; Jira sync is best effort and its task state records errors.

BullMQ requires a Redis TCP/TLS connection string, not `UPSTASH_REDIS_REST_URL` or `UPSTASH_REDIS_REST_TOKEN`. Configure `REDIS_URL` from a Redis provider's wire-protocol host/port/password/TLS details. Upstash REST credentials alone do not enable BullMQ. This repository's registry currently blocks BullMQ and ioredis with HTTP 403, so the code is optional-load guarded and falls back to the existing in-process ticket analysis and inline Jira sync until those dependencies can be installed and locked. When enabled on Render, use the same `REDIS_URL` on the web service and a separate worker service running `npm run worker`; set `QUEUE_WORKER_ENABLED=false` on the web service to prevent duplicate workers. Configure Redis persistence/eviction so queue keys are not discarded. The health endpoint reports `durable_queue` as configured only when Redis URL is supplied; confirm worker logs and a successful job before relying on durability.

### Incident correlation and monitoring intake

`POST /webhooks/alerts`, `/webhooks/datadog`, and `/webhooks/grafana` normalize incoming alert payloads. The app fingerprints source, service, and alert title, groups repeated active alerts into one incident, appends a timeline event, and creates one linked support ticket for a new incident. Recovery events resolve the matching active incident. The dashboard at `/incidents` is available to admins and workers; workers see only incidents assigned to their department. It supports status updates and incident evidence review.

Set a long random `ALERTS_WEBHOOK_SECRET` and configure the monitoring sender to pass it as `X-Alerts-Webhook-Secret` or `Authorization: Bearer <secret>`. The current adapters accept Datadog webhook payloads and Grafana Alertmanager webhook payloads. Configure a shared secret on each sender, point it to the appropriate backend URL, and send a test alert and recovery to check both grouping and recovery. Avoid forwarding secret-bearing labels or descriptions; incoming text is redacted before storage.

CloudWatch alarm JSON can be normalized at `/webhooks/cloudwatch`, but direct SNS HTTP/S delivery includes signed subscription confirmation and notification envelopes. This endpoint is not an SNS signature verifier. Use an authenticated relay/API Gateway/Lambda that verifies SNS signatures and forwards the parsed alarm with the configured shared secret, or implement and review SNS signature verification before connecting SNS directly. Do not expose the endpoint without the shared secret. No Datadog, Grafana, or AWS credentials are needed by Frigga for webhook intake; the monitoring platform needs only its outbound destination and shared secret. These are event-intake integrations, not metric/log query integrations.

Incidents are stored in MongoDB (`incidents`) and linked to tickets in the existing ticket collection. Repeat events use stable event IDs where available; alerts with no stable ID can still cause duplicate timeline rows, so configure provider event IDs/fingerprints. Incident creation performs department classification and ticket analysis. If those services fail, the request can fail; queue-backed recovery depends on the BullMQ setup above.

### AI investigation and approved runbooks

An authorized admin or worker can ask the investigation endpoint to retrieve related ticket evidence using Atlas Vector Search and request Gemini to summarize likely causes, confidence, evidence gaps, and next checks. Reports are stored on the incident with the evidence count and are guidance, not proof of root cause. Platform guide knowledge records may be considered only when retrieved by the current Atlas search. Do not feed credentials or sensitive production logs into incident descriptions.

Runbooks currently contain department-specific manual triage checklists and a safe AI evidence review. Workers/admins request a runbook; an admin approves or rejects the request. The AI evidence review runs automatically after approval. Manual triage only records the engineer's submitted notes after approval. It does not execute shell commands, change cloud resources, restart services, or mutate Jira. Real automation needs an explicit allowlist, scoped service identity, approvals, audit trail, dry-run/rollback behavior, and platform-specific permissions; none are configured here.

## Observability integrations

The current backend has request logging, `/health` dependency state, and optional Slack SLA alerts. Datadog/Grafana/CloudWatch can currently send alert events as described above. There is no Datadog API client, Grafana datasource, CloudWatch Logs/Metrics reader, OpenTelemetry exporter, or dashboard provisioning in this repository. Those require additional endpoint/agent configuration and usually service credentials or an installed collector. An outbound webhook URL is needed only if you want alerts/notifications sent back to one of those systems. Do not describe the present webhook adapters as full metrics/log integrations.

## Test and validation commands

The repository's existing test command is `npm test` from `backend/`; frontend production typing/build is `npm run build` from `client/`. Existing suites include backend, integration, and frontend checks. The integration suite may need live MongoDB, Clerk, Jira, Redis, and Gemini credentials and can create/update test records, so review its configured fixture IDs before running against production. Operations-specific pure tests should cover payload normalization, alert fingerprints, runbook catalog rules, queue retry policy, and access boundaries. This feature set was implemented in source, but a clean dependency install/build could not be verified in this environment because the npm registry returned HTTP 403 for the new real-time/queue packages. Do not deploy those optional integrations until installation and CI pass.

## Important environment variables

Use the variable names in the provider dashboard, with real values kept private:

- Backend core: `NODE_ENV`, `PORT`, `ALLOWED_ORIGINS`, `MONGODB_URI`, `MONGODB_DB_NAME`.
- Clerk backend verification/profile updates: `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`.
- Gemini: `GEMINI_API_KEY`, optional `GEMINI_MODEL`.
- Jira: `JIRA_DOMAIN`, `JIRA_USER_EMAIL`, `JIRA_API_TOKEN`, `JIRA_PROJECT_KEY`, and production-required `JIRA_WEBHOOK_SECRET`.
- Optional integrations: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `SLACK_WEBHOOK_URL`, `ALERTS_WEBHOOK_SECRET`.
- MongoDB Vector Search: `MONGODB_VECTOR_INDEX` (defaults to `autoembed_index`). Atlas must have an auto-embedding Vector Search index on `service_desk.tickets.embedding` so queries can use `{ query: { text: ... } }`.
- Client: Clerk public key/URL variables used by the app and `NEXT_PUBLIC_API_URL` set to the backend origin that the browser can reach. Server-rendered client pages use `API_URL` for backend-to-backend fetches.

The backend exits at startup in production when `JIRA_WEBHOOK_SECRET` is missing. Never paste secret values into issue reports, screenshots, or this file.

## Routes used by the site

| Route | Purpose |
| --- | --- |
| `POST /profile`, `GET /profile` | Read and complete an authenticated profile |
| `POST /tickets` | Create and queue a ticket for analysis |
| `GET /tickets` | Get the signed-in user's own tickets |
| `GET /tickets/worker/summary` | Worker resolution chart and department queue |
| `GET /tickets/department/:dept` | Department tickets (admin or matching worker) |
| `GET /tickets/:ticketId` | Authorized ticket details for the preview |
| `PATCH /tickets/:ticketId/status` | Worker-only status/assignment transition |
| `POST /tickets/:ticketId/accept`, `/resolve` | Existing worker accept/resolve actions |
| `POST /chat`, `GET /chat/quota`, `POST /chat/feedback` | Assistant response/escalation, per-user quota and feedback |
| `GET /admin/departments`, `/admin/departments/:dept/workers` | Admin overview and worker leaderboard data |
| `POST /webhooks/jira`, `/webhooks/alerts` | Jira status events and monitoring alerts |

Incident and response routes: `GET /incidents` lists incidents visible to the signed-in role; `POST /incidents` creates an admin incident; `GET /incidents/:id` loads authorized details; `PATCH /incidents/:id/status` changes incident status; `POST /incidents/:id/investigation` stores an AI evidence report; `GET /incidents/:id/runbooks` lists department runbooks and executions; `POST /incidents/:id/runbooks/:key/requests` requests approval; admin `GET /incidents/runbook-requests` lists pending approvals; admin `POST /incidents/runbook-requests/:id/approve|reject` decides; and an authorized worker/admin `POST /incidents/runbook-requests/:id/complete` records approved manual findings. Monitoring adapters are mounted at `/webhooks/datadog`, `/webhooks/grafana`, and `/webhooks/cloudwatch`.

The Express app mounts these directly at the backend origin (for example, `/tickets`), not under an `/api` prefix.

## Existing ticket records and the Atlas index

New tickets, chat escalations, monitoring alerts, CSV seed records, and demo tickets populate the `embedding` text field. To backfill older ticket records once, run this from `backend/`:

```powershell
npm run backfill:vector-search
```

It fills only records whose `embedding` field is missing or empty. Atlas refreshes its auto-embedding index asynchronously after those MongoDB writes. Wait for the index's indexed-document count to catch up before judging search results.
