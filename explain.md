# Frigga Cloud Labs — AI-Powered Service Desk

## 1. Platform Overview & Purpose
**Frigga Cloud Labs** is an AI-powered engineering and IT service desk platform built with a **Next.js** frontend and a **Node.js + Express.js + MongoDB** backend. It connects disconnected engineering workflows—cloud infrastructure, CI/CD, observability, incident response, identity/access, and business applications—into a unified triage and resolution layer.

Instead of manual ticket routing, the platform uses **Google Gemini** for automated department classification, structured root-cause analysis, and RAG-based troubleshooting, **Qdrant** for semantic knowledge-base retrieval and duplicate ticket detection, **Upstash Redis** for low-latency caching and chat history, **Clerk** for authentication, and **Jira** for bidirectional issue tracking.

---

## 2. User Types & Roles
| Role | Example Credentials | Responsibilities |
| :--- | :--- | :--- |
| **End User / Requester** | Authenticated via Clerk | Submits IT/engineering issues via the portal or AI Chat Widget, receives instant KB-grounded troubleshooting, and tracks ticket status. |
| **Department Engineer** | `identity1@friggacloudlabs.com`, `network1@friggacloudlabs.com`, `endpoint1@friggacloudlabs.com`, `business_apps1@friggacloudlabs.com` | Views tickets routed to their department (`identity`, `network`, `endpoint`, `business apps`), inspects AI analysis and similar tickets, and accepts tickets (triggering Jira issue creation). |
| **Admin** | `admin@friggacloudlabs.com` | Oversees platform operations, user access, and cross-department ticket workflows. |

---

## 3. End-to-End Workflows

### A. AI Chat & Self-Service Workflow
1. **User opens ChatWidget** in the Next.js frontend and enters a question or issue.
2. **Frontend sends `POST /chat`** with `{ message }` and a Clerk `Bearer` JWT.
3. **Backend authenticates** the user (`verifyToken`) and checks **FAQ fast-path** (`hi`, `hello`, `what can you do`).
4. **RAG Retrieval**: Backend generates a 768-dim embedding (`gemini-embedding-2`) and queries **Qdrant (`kb_embeddings`)** for relevant knowledge-base articles (`score_threshold: 0.7`).
5. **Streaming Response**: Gemini streams the answer back to the client via `text/event-stream`.
6. **Auto-Escalation**: If Gemini responds `"I do not know"`, the backend classifies the issue into a department, creates a ticket in **MongoDB**, and notifies the user in the stream.
7. **Chat History**: Both user and assistant messages are persisted in **Upstash Redis** (`chat:<userId>`, 30-minute TTL).

### B. Ticket Creation & AI Triage Workflow
1. **User submits a ticket** via `POST /tickets` with `{ title, description, department? }`.
2. **Validation & Classification**: `zod` validates the payload. If `department` is omitted, Gemini classifies it into `network`, `identity`, `endpoint`, or `business apps`.
3. **Persistence**: Ticket is saved in **MongoDB** with `status: "pending_analysis"`, and the user's Redis cache (`tickets:<userId>`) is invalidated.
4. **Background AI Pipeline** (`runTicketAnalysisPipeline`):
   - Extracts structured JSON (`category`, `priority`, `affected_system`, `tags`, `suggestions`).
   - Embeds the ticket into **Qdrant (`ticket_embeddings`)** and searches for duplicates (`score_threshold: 0.88`).
   - Updates the MongoDB ticket with `analysis`, `similar_tickets`, `suggestions`, and `status: "open"`.

### C. Engineer Acceptance & Jira Sync Workflow
1. **Engineer views department queue** via `GET /tickets/department/:dept` and opens a ticket (`GET /tickets/:ticketId`).
2. **Engineer clicks Accept** (`AcceptButton.tsx`), calling `POST /tickets/:ticketId/accept`.
3. **Backend fetches engineer email** from Clerk API (falling back to `worker@friggacloudlabs.com`).
4. **Jira Integration**: Backend creates a Jira Task via `/rest/api/3/issue` and stores `jira_issue_key` on the ticket.
5. **Status Update**: Ticket status updates to `in_progress` with `assignee_email`.
6. **Jira Webhook**: When the Jira issue moves to `In Progress` or `Done`/`Resolved`/`Closed`, Jira calls `POST /webhooks/jira`, which updates the MongoDB ticket status to `in_progress` or `resolved`.

---

## 4. Technical Architecture
- **Frontend (`client/`)**: Next.js (App Router), React, Tailwind CSS, Clerk (`@clerk/nextjs`).
- **Backend (`backend/src/`)**: Node.js (ESM), Express.js 5, Mongoose (MongoDB), `@google/genai`, `@qdrant/js-client-rest`, `@upstash/redis`, `axios`, `zod`.
- **Security (OWASP)**: `helmet` headers, origin-restricted `cors`, `express-rate-limit` (global + AI-specific), `express-mongo-sanitize` (NoSQL injection protection), `hpp`, `100kb` body limits, Clerk JWKS JWT verification, and centralized error handling.

---

## 5. Key Features & Benefits
- **Zero-touch triage**: Automatic department routing and priority/category extraction.
- **Duplicate detection**: Vector similarity search prevents redundant engineering work.
- **Instant self-service**: Streaming RAG answers resolve common issues before a ticket is needed.
- **Bidirectional Jira sync**: Engineers work in Jira while the portal stays up to date automatically.

---

## 6. Risks & Mitigations
- **External API outages (Gemini / Qdrant / Redis / Jira)**: Services degrade gracefully (e.g., fallback department `endpoint`, optional Qdrant/Redis checks).
- **AI rate limits & cost**: Mitigated with `aiRateLimiter` (20 req/min) and Redis caching.
- **Webhook spoofing**: Mitigated with optional `x-jira-webhook-secret` header verification.
