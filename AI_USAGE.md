# AI Usage & Verification Log

## Tools Used
- **Google Gemini (`@google/genai`)**: Used at runtime for department classification, structured ticket analysis (severity P1–P4, tags, suggestions), embeddings (`gemini-embedding-2`), and RAG chat responses.
- **AI Coding Assistant**: Used during development to scaffold Express.js routes, Mongoose schemas, OWASP middleware, and test suites.

## Examples Where AI Output Was Fixed or Rejected
1. **Express 5 `express-mongo-sanitize` incompatibility**: The initial middleware setup used `app.use(mongoSanitize())`, which threw `TypeError: Cannot set property query of #<IncomingMessage> which has only a getter` in Express 5. Fixed by sanitizing `req.body`, `req.params`, and `req.query` in-place.
2. **Brittle `"I do not know"` string matching**: Replaced literal string matching in `/chat` with Zod-validated structured JSON (`{ answer, confidence, usedSources, shouldEscalate }`) and a Qdrant `0.7` score threshold short-circuit.
3. **Accept race condition & fake fallback email**: Replaced non-atomic `findById` + `update` and `worker@friggacloudlabs.com` fallback with atomic `findOneAndUpdate({ _id, status: 'open' }, ...)` and Clerk `assignee_id` tracking.

## Verification
- Syntax-checked all backend files with `node --check`.
- Verified live server startup, MongoDB connection, `/health`, and `401` auth enforcement.
- Executed `node --test test/*.js` (25/25 tests passing).
