# Existing Feature Audit Report — Pragya AI

**Audit Date:** 2026-12-08  
**Scope:** Complete read-only audit of the repository *prior* to any new code modifications in this session.  
**Verification Basis:** Direct source-code inspection across `server/`, `clint/`, `tests/`, `scripts/`, and `docs/`, plus local read-only command execution (`npm test`, `node server/scripts/build.js`, `npm --prefix clint run lint`, `npm --prefix clint run build`, and live read-only checks against configured Supabase, Pinecone, Gemini, Tavily, and Groq).

---

## Status Classification Key

- **Complete:** Implementation and execution flow are verified end-to-end.
- **Partial:** Some implementation exists, but functionality is incomplete or disconnected.
- **Code Present – Unverified:** Implementation exists in code, but live runtime behavior could not be fully confirmed.
- **Missing:** No meaningful implementation exists.
- **Needs Fix:** Feature exists in code, but inspection/testing revealed a confirmed bug or incorrect behavior.

---

## 1. Executive Summary of Pre-Existing Codebase

The repository already contains a substantial modular Express 5 backend (`server/`), a React 19 + Vite frontend (`clint/`), a unit/integration test suite (`tests/`), and operational documentation (`docs/`). In addition to the general conversational web search and memory architecture, the repository also includes a **UBSE (Uttarakhand Board) Class 10/12 Study Assistant** layer (`ubsePaperService.js`, `pineconeEmbeddingModel.js`, `imageQuestionService.js`, and Supabase anonymous/Google auth in `clint/`).

While most architectural modules exist and pass local mocked/unit tests (**44/44 tests passing**), deep code tracing revealed **10 concrete bugs and integration gaps** between modules that prevent several features from working reliably in real end-to-end execution.

---

## 2. Feature-by-Feature Audit Matrix

| # | Feature Area | Status | Key Files & Functions | Summary of Current State |
|---|---|---|---|---|
| 1 | **Conversational Memory (Short-Term & Cross-Conversation)** | **Needs Fix** | `server/controllers/agentController.js` (`invokeAgent`), `server/memory/conversationMemory.js` (`retrieveHistoricalMemory`, `indexMessageForMemory`), `server/database/supabaseService.js` (`getRecentMessages`, `updateMessageMetadata`, `getConversationMessages`) | Cross-conversation retrieval and async Pinecone indexing exist, **but** `updateMessageMetadata` overwrites `sources`/`studyContext` metadata, `getConversationMessages` omits `metadata` from `SELECT`, and `getOrCreateConversation` crashes (500) on cross-user conversation ID collision. |
| 2 | **Date-Based Queries & Timezone Handling** | **Needs Fix** | `server/utils/dateResolver.js` (`resolveDateReference`, `getUTCDayBounds`, `getTimezoneOffsetMs`), `clint/src/agentService.js` | Deterministic UTC/IST/DST day-bound math works and client sends `x-timezone`, **but** `resolveDateReference` computes `localNow.weekday` with `now.getDay()` (server OS local time) instead of the user's `timeZone`, and invalid ISO dates silently roll over. |
| 3 | **Intent Classification & AI Orchestration** | **Needs Fix** | `server/agents/orchestrator.js` (`classifyIntent`, `runPragyaAgent`, `getRuntimeSystemPrompt`) | Single-tool loop (`webSearch` only) and dynamic runtime clock exist, **but** `clint` defaults `boardContext.classLevel` to `"10"`, causing `classifyIntent` to route normal/coding questions to `UBSE_STUDENT_RAG` (running Pinecone Inference and enabling `tool_choice: "auto"` on every normal chat). Also, `MAX_ITERATIONS` exhaustion leaves `finalResponse` empty (throwing 500), and historical regexes miss several date patterns. |
| 4 | **Historical vs. Current Comparison** | **Partial / Needs Fix** | `server/services/comparisonService.js` (`buildComparisonPrompt`, `structureComparisonItem`), `server/agents/orchestrator.js` | `comparisonService.js` defines billing-context rules and status codes, **but** `orchestrator.js` imports `buildComparisonPrompt` on line 6 and **never calls it** during `HISTORICAL_VERIFICATION`. |
| 5 | **Web Search Tool (Tavily)** | **Complete (Minor Hardening Needed)** | `server/tools/tavilySearch.js` (`executeWebSearch`, `normalizeSearchResults`, `webSearchToolDefinition`) | Live Tavily search verified working. Implements 10s timeout, 3-query cap, URL canonicalization, deduplication, and basic prompt-injection filtering. Could benefit from broader tracking-param stripping, stronger untrusted fencing, and 1 transient retry. |
| 6 | **Generic Document RAG** | **Needs Fix** | `server/rag/documentService.js` (`retrieveDocumentContext`), `server/rag/prepare.js` (`indexTheDoc`), `server/indexPdf.js`, `server/config/vectorStore.js` | Startup PDF re-indexing was already removed from `server/index.js` and moved to `server/indexPdf.js`. Live Pinecone `rag-documents-v2` holds 78 vectors. **Bug:** `retrieveDocumentContext` uses `similaritySearch` without a relevance threshold and discards `doc.metadata` (source/page attribution). |
| 7 | **UBSE Previous-Paper RAG** | **Code Present – Unverified (Data Missing)** | `server/rag/ubsePaperService.js`, `server/rag/pineconeEmbeddingModel.js`, `server/scripts/ingest-ubse-papers.js`, `server/data/ubse-papers/README.md` | Filter builder, subject normalization (incl. Hindi), Pinecone Inference (`llama-text-embed-v2`, 768D) adapter, and estimate-first ingestion script are implemented and unit-tested (mocked). **Gap:** No `manifest.json` exists yet, `ubse_papers` Pinecone namespace currently has **0 records**, and live Pinecone Inference was not verified. |
| 8 | **Question Image Transcription** | **Code Present – Unverified** | `server/rag/imageQuestionService.js` (`extractQuestionFromImage`), `clint/src/components/ChatInput.jsx`, `server/middleware/security.js` | Validates JPG/PNG/WebP up to 6 MB and calls Gemini Vision (`gemini-2.5-flash`) before orchestrator invocation. Code is wired end-to-end, but runtime image extraction was not verified against a live image upload. |
| 9 | **Authentication & User Isolation** | **Needs Fix** | `server/middleware/auth.js` (`authenticate`), `clint/src/authClient.js`, `clint/src/App.jsx`, `server/database/supabaseService.js`, `server/database/migrations/001_upgrade_pragya_schema.sql` | Production JWT verification via `supabase.auth.getUser(token)`, `x-user-id` production block, and client anonymous/Google OAuth flow exist. **Gaps:** (1) `001_upgrade_pragya_schema.sql` has **not** been applied to live Supabase (`conversations.user_id` does not exist yet); (2) `001_upgrade_pragya_schema.sql` contains **no RLS policies**; (3) `getOrCreateConversation` throws 500 on cross-user ID collision; (4) `getRecentMessages` omits `user_id` filter. |
| 10 | **Security, Rate Limiting & Error Handling** | **Complete** | `server/middleware/security.js`, `server/middleware/errorHandler.js`, `server/utils/logger.js`, `server/app.js` | CORS allowlist, 9 MB JSON limit, 8 KB query limit, UUID validation, 60 req/min rate limiter, and log secret redaction are implemented and clean. No secrets exposed in `clint/src/`. |
| 11 | **Frontend Chat UI & Source Display** | **Partial / Needs Fix** | `clint/src/App.jsx`, `clint/src/agentService.js`, `clint/src/components/Message.jsx`, `Header.jsx`, `Sidebar.jsx`, `WelcomeScreen.jsx`, `ChatInput.jsx` | Modern React UI with guest/Google menu, UBSE study selectors, image attachment, clickable sources, and copy button. **Gap:** `Message.jsx` does not surface `dateResolved` or historical-context badges to distinguish retrieved memory from web-verified facts, and history reload lacks `metadata`. |

---

## 3. Detailed Findings & Execution Trace per Subsystem

### 3.1 Conversational Memory & Database Persistence
- **Execution Flow:** `POST /api/agent/invoke` → `agentController.invokeAgent` → `supabaseService.getOrCreateConversation` → `supabaseService.getRecentMessages(id, 20)` → `supabaseService.saveMessage` (user) → async `conversationMemory.indexMessageForMemory` → `runPragyaAgent` → `supabaseService.saveMessage` (assistant with `metadata`) → async `conversationMemory.indexMessageForMemory` → `supabaseService.touchConversation`.
- **Live DB Inspection (Read-Only):**
  - `conversations` columns: `id`, `title`, `created_at`, `updated_at` (3 rows).
  - `messages` columns: `id`, `conversation_id`, `role`, `content`, `created_at`.
  - `user_id` and `metadata` columns **do not exist yet** in live Supabase because `001_upgrade_pragya_schema.sql` has not been executed remotely.
  - Pinecone `rag-documents-v2` currently contains 78 vectors in the default `""` namespace and **0 vectors** in `"conversation-memory"`.
- **Confirmed Bugs:**
  1. **Metadata Clobbering (`conversationMemory.js:199` & `supabaseService.js:148`):** `agentController.js` saves `metadata: { sources, intent, dateResolved, studyContext }` on the assistant message, then `indexMessageForMemory` calls `updateMessageMetadata(messageId, { vector_indexed, vector_namespace, indexed_at })`, which overwrites the entire `metadata` JSONB column instead of merging.
  2. **Missing `metadata` on History Load (`supabaseService.js:254`):** `getConversationMessages` queries `.select("id, role, content, created_at")` without `metadata`, breaking source links and `studyContext` restoration in `clint/src/App.jsx` and `Message.jsx`.
  3. **Cross-User Conversation ID Collision (`supabaseService.js:44-80`):** If User B sends an existing `conversationId` owned by User A, `.eq("id", id).eq("user_id", userB)` returns `null`, and the subsequent `.insert({ id, ... })` fails with a Postgres PK violation (HTTP 500) instead of returning 403/404.

### 3.2 Date & Time Intelligence
- **Execution Flow:** `clint/src/agentService.js` sends `Intl.DateTimeFormat().resolvedOptions().timeZone` in `x-timezone` header and body. `agentController.js` passes it to `runPragyaAgent` → `conversationMemory.retrieveHistoricalMemory` → `resolveDateReference`.
- **Confirmed Bugs:**
  1. **Server-Timezone Weekday Bug (`server/utils/dateResolver.js:119`):** `resolveDateReference` passes `weekday: "short"` to `Intl.DateTimeFormat`, never reads it, and assigns `weekday: now.getDay()`. When server local timezone differs from `timeZone` (e.g., UTC cloud server vs `Asia/Kolkata` near midnight), weekday calculations (`"last Tuesday"`, `"on Monday"`) can be off by a day.
  2. **Silent Rollover on Invalid ISO Dates (`dateResolver.js:172-183`):** `"2026-02-30"` silently becomes March 2 instead of returning `null`.
  3. **Ambiguous Date Handling:** Bare month references or non-specific expressions (e.g., `"in November"` without a day, or `"earlier"` without anchor) return `null` without flagging ambiguity to the orchestrator.

### 3.3 Intent Classification, Orchestration & Historical Comparison
- **Confirmed Bugs:**
  1. **`UBSE_STUDENT_RAG` Hijacks General Chat (`orchestrator.js:50` + `App.jsx:14`):** Because `clint/src/App.jsx` sets `DEFAULT_BOARD.classLevel = "10"`, every message without historical/current/doc keywords hits `if (["10", "12"].includes(...)) return "UBSE_STUDENT_RAG"`. This causes normal coding/general queries to execute Pinecone Inference calls and run Groq with `tool_choice: "auto"` instead of `"none"`.
  2. **Unused `buildComparisonPrompt` (`orchestrator.js:6`):** `comparisonService.js` is imported in `orchestrator.js` and never invoked. `HISTORICAL_VERIFICATION` relies solely on generic system prompt instructions.
  3. **Empty Response Crash on Loop Exhaustion (`orchestrator.js:225-298`):** If 4 iterations all end with tool calls, `finalResponse` remains `""` and the controller throws a 500 error.
  4. **Incomplete Intent Patterns (`orchestrator.js:28-44`):** Misses `"last month"`, `"earlier this year"`, `"last wednesday/thursday/friday/saturday/sunday"`, `"on saturday/sunday"`, `"november 3"`, `"remember when"`, and `"latest pricing"` / `"current price"`.
  5. **No Groq Request Timeout:** `groq.chat.completions.create` has no timeout guard.

### 3.4 Document RAG & UBSE Papers
- **Working Properly (Do Not Rewrite):**
  - `server/index.js` does **not** run `indexTheDoc` on startup.
  - `server/rag/prepare.js` and `server/indexPdf.js` work as an explicit CLI ingestion pipeline.
  - `server/rag/ubsePaperService.js` and `server/rag/pineconeEmbeddingModel.js` cleanly separate `ubse_papers` from legacy `embeddingModel.js` vectors.
- **Confirmed Bug:**
  - `server/rag/documentService.js` calls `similaritySearch` without a minimum similarity score threshold and strips chunk metadata (`source`, `page`), so irrelevant chunks can be injected without source attribution.

### 3.5 Authentication, RLS & Security
- **Working Properly (Do Not Rewrite):**
  - `server/middleware/auth.js` enforces JWT verification via `supabase.auth.getUser` in production and blocks `x-user-id` / `default_user` when `NODE_ENV === "production"`.
  - `server/app.js` enforces `CORS_ORIGINS` allowlist and 9 MB JSON cap.
  - `server/middleware/security.js` enforces input bounds, image MIME/size limits, and sliding-window rate limiting.
  - `server/utils/logger.js` redacts API keys and tokens.
  - `clint/src/` contains zero server secrets.
- **Confirmed Gaps:**
  - `server/database/migrations/001_upgrade_pragya_schema.sql` lacks `ENABLE ROW LEVEL SECURITY` and `CREATE POLICY` statements.
  - Remote Supabase database has not yet had `001_upgrade_pragya_schema.sql` applied.

---

## 4. Baseline Verification Results (Pre-Modification)

- **`npm test`:** 44/44 tests passed across 6 suites (mocked/deterministic unit & simulated integration tests; `memoryAndUserIsolation` fail-closed test hit sandbox network isolation).
- **`node server/scripts/build.js`:** Passed (35 JavaScript files passed syntax checks).
- **`npm --prefix clint run lint`:** Passed (0 errors).
- **`npm --prefix clint run build`:** Passed (`clint/dist` built cleanly; chunk > 500 kB advisory).
- **Live Connectivity (`node scripts/verifyLiveIntegrations.js`, outside sandbox):**
  - Supabase: Connected (`conversations` count: 3; `user_id` column missing).
  - Gemini Embeddings: Connected (`768`-dim vector returned).
  - Pinecone: Connected (`rag-documents-v2`, 78 vectors in `""` namespace).
  - Tavily: Connected (returned live URL).
  - Groq: Connected (`openai/gpt-oss-120b` responded).

---

## 5. Targeted Remediation Plan (Based Strictly on Audit Findings)

Only confirmed bugs and genuine gaps will be fixed; working modules (`auth.js`, `security.js`, `logger.js`, `ubsePaperService.js`, `pineconeEmbeddingModel.js`, `imageQuestionService.js`, `prepare.js`) will be preserved intact:

1. **Fix Metadata Preservation & History Reload (`supabaseService.js`, `conversationMemory.js`):**
   - Merge existing `metadata` in `updateMessageMetadata` instead of overwriting.
   - Conditionally include `metadata` in `getConversationMessages` when the column exists.
   - Fix cross-user `conversationId` collision in `getOrCreateConversation` and scope `getRecentMessages` by `userId`.
2. **Fix Date Resolver Timezone Weekday & Validation (`server/utils/dateResolver.js`):**
   - Derive `localNow.weekday` strictly from `Intl.DateTimeFormat` in `timeZone`.
   - Validate ISO calendar dates (reject `"2026-02-30"`) and handle `"3rd of November"` / ambiguous month-only phrasing.
3. **Fix Orchestrator Routing, Comparison Wiring & Loop Safety (`server/agents/orchestrator.js`):**
   - Prevent `DEFAULT_BOARD.classLevel = "10"` from hijacking general/coding queries into `UBSE_STUDENT_RAG` and disable unnecessary tool calls on `NORMAL` / `DOCUMENT_RAG` / `HISTORICAL_RETRIEVAL` / general `UBSE_STUDENT_RAG` queries.
   - Wire `comparisonService.buildComparisonPrompt` directly into `HISTORICAL_VERIFICATION` synthesis.
   - Expand `classifyIntent` patterns for missing relative/calendar dates and pricing/current queries.
   - Add bounded timeout on Groq calls and a final `tool_choice: "none"` fallback if `MAX_ITERATIONS` is reached.
4. **Hardening Web Search & Document RAG (`server/tools/tavilySearch.js`, `server/rag/documentService.js`):**
   - Add 1 transient retry in `executeWebSearch` and expand URL tracking param / prompt-injection sanitization.
   - Add relevance score filtering (`similaritySearchWithScore`) and chunk source/page attribution in `documentService.js`.
5. **Add RLS Policies to Migration SQL (`server/database/migrations/001_upgrade_pragya_schema.sql`):**
   - Add idempotent `ENABLE ROW LEVEL SECURITY` and user-ownership `CREATE POLICY` rules.
6. **Frontend Historical/Web Context Distinction (`clint/src/components/Message.jsx`):**
   - Display subtle `dateResolved` / `Web verified` indicator badges when present, preserving the existing UI design.
7. **Tests & Documentation:**
   - Add unit/integration tests covering the fixed bugs (metadata merge, weekday timezone parity, invalid ISO dates, UBSE vs normal routing, comparison prompt integration, RAG score filtering).
   - Create `docs/PROJECT_DOCUMENTATION.md` and update this audit report with final post-fix verification results.

---

## 6. Post-Remediation Implementation & Verification Summary (Updated After Fixes)

All targeted fixes from Section 5 were implemented without rebuilding existing working subsystems (`auth.js`, `security.js`, `logger.js`, `ubsePaperService.js`, `pineconeEmbeddingModel.js`, `imageQuestionService.js`, `prepare.js` were preserved).

### Changes Applied
- **`server/database/supabaseService.js` & `server/controllers/agentController.js`:**
  - Fixed `getOrCreateConversation` cross-user ID collision to throw HTTP `403` instead of a 500 duplicate-key failure; scoped `getRecentMessages` by `userId`.
  - Updated `updateMessageMetadata` to merge patches instead of overwriting `sources`/`intent`/`dateResolved`/`studyContext`; added `metadata` to `getConversationMessages` select list when migrated.
- **`server/utils/dateResolver.js`:**
  - Fixed `localNow.weekday` to read `Intl.DateTimeFormat` weekday parts in the user's `timeZone` instead of server `now.getDay()`.
  - Added calendar validity checks for ISO dates (`2026-02-30` returns `null`), `"3rd of November"` matching, and ambiguity flags for bare month phrases (`"in November"`).
- **`server/agents/orchestrator.js`:**
  - Prevented `DEFAULT_BOARD.classLevel = "10"` from routing general/coding queries into `UBSE_STUDENT_RAG` and restricted `tool_choice: "auto"` strictly to `CURRENT_INFO` and `HISTORICAL_VERIFICATION`.
  - Wired `comparisonService.buildComparisonPrompt` into `HISTORICAL_VERIFICATION` once web search evidence is collected, and added explicit missing-baseline / ambiguous-date guidance.
  - Added a 30s timeout guard on Groq calls and a `tool_choice: "none"` synthesis fallback when `MAX_ITERATIONS` is reached.
- **`server/rag/documentService.js`:**
  - Added `similaritySearchWithScore` (`>= 0.3` threshold), source/page metadata attribution, and an optional `vectorStore` test-injection hook.
- **`server/scripts/ingest-ubse-papers.js`:**
  - Fixed default `manifestPath` to resolve `server/data/ubse-papers/manifest.json` (matching `server/data/ubse-papers/README.md`).
- **`server/database/migrations/001_upgrade_pragya_schema.sql` & `server/database/supabaseService.js`:**
  - Removed arbitrary `'default_user'` default/backfill so legacy rows remain preserved with `user_id IS NULL` and inaccessible to client roles.
  - Added idempotent `ENABLE ROW LEVEL SECURITY` on `conversations` and `messages`, with `messages` RLS inheriting ownership through its parent `conversations` row.
  - Configured `checkUserIdColumnSupport` to re-check when `user_id` is absent so applying the migration takes effect without a server restart.
- **Guest-First Experience & Homepage Redesign (`clint/src/App.jsx`, `Header.jsx`, `Sidebar.jsx`, `WelcomeScreen.jsx`, `agentService.js`, `server/middleware/auth.js`, `server/routes/agentRoute.js`, `server/controllers/agentController.js`):**
  - Chat UI now renders immediately on initial page open without auto-creating an anonymous session or triggering `/api/agent/conversations`.
  - Added explicit **Use as Guest** and **Continue with Google** actions in the top-right header, preserving guest-to-Google `linkIdentity` account linking, OAuth URL parameter cleanup, and duplicate-history-request protection.
  - Added ephemeral unauthenticated `POST /api/agent/invoke` support (`authenticateInvoke`) so visitors can test the AI before logging in, while keeping `/api/agent/conversations*` strictly authenticated.
  - Redesigned `WelcomeScreen.jsx` around Pragya AI's actual capabilities (`Ask Anything`, `Search the Web`, `Explore Past Conversations`, `Compare Information`, `Ask Your Documents`, `Study with Pragya`) plus a compact UBSE Study Settings drawer.
- **`clint/src/components/Message.jsx`:**
  - Added subtle `History: <dateResolved>` and `Web verified` badges alongside source publication dates.
- **Tests (`tests/unit/dateResolver.test.js`, `tests/unit/tavilySearch.test.js`, `tests/unit/documentRag.test.js`, `tests/integration/agentOrchestration.test.js`, `tests/integration/productionReadinessVerification.test.js`):**
  - Expanded test coverage to **57 tests** across **8 suites**.

- **Cleanup & Dependency Synchronization:**
  - Removed obsolete root prototype scripts (`app.js`, `prompt.js`, `invoke_LLM/`, `tool_calling/`), unused legacy server stubs (`server/agent/`, `server/controllers/user.js`, `server/routes/userRoute.js`, `server/rag/chat.js`, `server/rag/prompt.js`, `server/rag/retrieval.js`), temporary local dev logs, and unused Vite template starter assets.
  - Added `groq-sdk`, `@tavily/core`, `@langchain/community`, and `pdf-parse` directly to `server/package.json` and removed unused `@langchain/ollama` and `node-cache` from `server/package.json`.
  - Removed unused imports in `orchestrator.js` and `verifyLiveIntegrations.js`, updated `server/testRetrieval.js` to use `documentService.js`, and cleaned unused CSS rules in `clint/src/App.css`.
  - Organized documentation across `README.md` and `docs/*` (`AUTHENTICATION.md`, `DATABASE.md`, `AI_PIPELINE.md`, `MEMORY_AND_RAG.md`, `API_REFERENCE.md`, `SECURITY.md`, etc.).

### Final Post-Fix Verification Results
- **`npm.cmd test`:** **57/57 passed** across 8 suites (0 failures).
- **`node server/scripts/build.js`:** **Passed** (`35 JavaScript files passed syntax checks`).
- **`npm.cmd --prefix clint run lint`:** **Passed** (`eslint .`, 0 errors).
- **`npm.cmd --prefix clint run build`:** **Passed** (`clint/dist` built in 3.58s).
- **Live Read-Only Checks (outside network sandbox):**
  - Live `retrieveDocumentContext`: Returned 1,241 chars with source `docs.pdf`.
  - Live Pinecone Inference (`ubseEmbeddings.embedQuery`): Returned 768D non-zero Hindi embedding.
  - Live `runPragyaAgent` (`NORMAL` & `CURRENT_INFO`): `NORMAL` completed in 894 ms with 0 web searches; `CURRENT_INFO` invoked Tavily and returned 4 verified sources.
- **Still Pending Remote/Operator Actions (Not Production-Ready Until Completed):**
  - Remote execution of `server/database/migrations/001_upgrade_pragya_schema.sql` in the hosted Supabase SQL Editor (`conversations.user_id` and `messages.metadata` are still absent remotely).
  - Enabling Supabase Anonymous Sign-Ins, Google OAuth provider, and Identity Linking in the hosted Supabase dashboard.
  - UBSE PDF manifest creation (`server/data/ubse-papers/manifest.json`) and ingestion into Pinecone namespace `ubse_papers` (currently 0 records).
  - Live end-to-end verification of `imageQuestionService.js` against an actual uploaded question image.

