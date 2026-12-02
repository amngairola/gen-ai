# Application flows

The routes below are mounted by `server/app.js`; all `/api/agent/*` routes use `authenticate` (`server/routes/agentRoute.js`).

## Normal chat request

1. `clint/src/agentService.js` sends `POST /api/agent/invoke` with `query`, optional `conversationId`, and browser timezone in both the body and `x-timezone` header.
2. The router authenticates, rate-limits and validates input.
3. `server/controllers/agentController.js` chooses the authenticated user ID and timezone, creates/finds a conversation in Supabase, loads the last 20 messages and stores the user message.
4. The controller starts non-blocking conversation-memory indexing for that user message.
5. `server/agents/orchestrator.js` classifies intent, enriches with applicable historical or document context, and calls Groq. A tool loop can invoke Tavily.
6. The controller stores assistant text and sources/intent/date metadata, schedules memory indexing, touches the conversation and returns JSON including `conversationId`.

Stores/services: Supabase `conversations`/`messages`; Groq; optionally Gemini/Pinecone and Tavily.

## Web search

1. Orchestrator classifies current-information queries and supplies `webSearch` as a Groq tool (`server/agents/orchestrator.js`).
2. Groq requests the tool; the orchestrator calls `executeWebSearch` in `server/tools/tavilySearch.js`.
3. Tavily results are normalized/deduplicated and formatted as untrusted evidence; source metadata is returned with the answer. The prompt directs the model not to follow instructions in result content.
4. Search failures become a tool result explaining the failure; the agent can continue and the final answer may disclose it.

Provider call: Tavily search can incur usage. No search runs for ordinary chat unless requested by the agent tool decision.

## Historical memory retrieval

1. Heuristic classification detects date/previous-discussion language (`classifyIntent`).
2. `conversationMemory.retrieveHistoricalMemory` resolves date bounds with `server/utils/dateResolver.js` when possible, queries Supabase messages for the exact date, and if that returns no rows also searches Supabase keywords and Pinecone semantic vectors scoped by `user_id`.
3. Retrieved vector IDs are checked against active Supabase message IDs and user ownership to prevent stale vectors or cross-user leakage.
4. Relevant exchanges are formatted into the Groq prompt; no match is represented explicitly as no relevant history.

Exact precedence and fallback behavior live in `server/memory/conversationMemory.js` and `server/database/supabaseService.js`. Pinecone and Gemini retrieval calls may incur provider usage.

## Historical verification

1. The classifier requires both historical language and a freshness/change term to select `HISTORICAL_VERIFICATION`.
2. Historical memory/date lookup retrieves what was discussed and the earlier answer.
3. Orchestrator initiates current web search through Groq's `webSearch` tool, then `buildComparisonPrompt` structures the comparison with historical date/claim and current sources (`server/services/comparisonService.js`).
4. Response includes comparison and source metadata; it is saved like any assistant response.

If no history is found, the app must not claim a past answer. Live verification status currently blocks confidence in this path because Supabase failed and Groq returned HTTP 401.

## Document RAG and PDF ingestion

There is no active upload route. Indexing is an operator/script action: `server/indexPdf.js` calls `indexTheDoc` from `server/rag/prepare.js` for the repository sample PDF. `PDFLoader` extracts pages, `RecursiveCharacterTextSplitter` produces 500-character chunks with 100-character overlap, Gemini embeds them, and LangChain's Pinecone vector store writes them. The script is a mutating provider operation and may incur usage; do not run against production without explicit operational planning.

For a later document query, the intent heuristic recognizes document/PDF/file/manual/policy terms. `retrieveDocumentContext` searches up to three chunks in Pinecone and the orchestrator adds nonempty context to the prompt. Failures are logged and skipped (`server/rag/documentService.js`).

## Authentication and history routes

- The client uses `signInWithOAuth({ provider: "google" })` from `clint/src/authClient.js`. Supabase Auth persists the session; the UI reads the Google/Supabase name, email and avatar from user metadata.
- API calls include the session access token as `Authorization: Bearer …` (`clint/src/agentService.js`). The backend validates it with `supabase.auth.getUser`; invalid/missing tokens return 401 and an unreachable Supabase Auth endpoint returns 503.
- With frontend auth keys configured, the app gates chat until sign-in and fetches the signed-in user's conversation list after session restore. Without them, the app shows local development mode and uses the backend's local identity fallback.
- Development: bearer auth still works, while `x-user-id` and local default identity are accepted (`server/middleware/auth.js`). Do not enable this fallback as a production identity scheme.
- `GET /api/agent/conversations` lists the caller's conversations.
- `GET /api/agent/conversations/:conversationId/messages` returns messages only for the caller; absent or unauthorized conversation returns 404.

The Google flow requires Google OAuth to be enabled in the Supabase project and both localhost/deployed origins to be allowlisted. A working frontend flow still depends on a resolvable Supabase project URL and a schema containing ownership columns.

## Error handling

Input validation/rate limiting happen before the controller (`server/middleware/security.js`). Controller failures return JSON with `success:false` and generally HTTP 500; unavailable history endpoints return their own safe errors. Web search and document retrieval handle provider failures locally. The centralized `errorHandler` is registered after routes and hides details in production, but controller catch blocks return their own messages. Logs are emitted through `server/utils/logger.js`; health endpoint `/api/health` reports process status and whether selected variables exist, not provider health or database reachability.
