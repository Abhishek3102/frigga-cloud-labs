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
