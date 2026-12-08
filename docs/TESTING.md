# Testing and verification

## Automated suites

Run the Node.js native test runner from the repository root (`npm test`, or `npm.cmd test` on Windows PowerShell):

```powershell
npm.cmd test
```

Suites included under `tests/`:
- `tests/unit/dateResolver.test.js`: deterministic relative and explicit calendar date resolution, IST (`+05:30`) day bounds, `America/New_York` DST shifts, month/year boundaries, midnight UTC weekday parity, invalid ISO dates, and bare-month ambiguity flags (13 tests).
- `tests/unit/tavilySearch.test.js`: URL tracking param cleanup, canonical deduplication, `<|system|>` and prompt-injection neutralization, and empty-result handling (4 tests).
- `tests/unit/comparisonService.test.js`: billing-model preservation prompt and comparison item contracts (3 tests).
- `tests/unit/documentRag.test.js`: similarity score threshold filtering (`>= 0.3`), deduplication, and source/page attribution using mocked vector store (2 tests).
- `tests/unit/memoryAndUserIsolation.test.js`: chronological exchange formatting, cross-user isolation, and fail-closed unmigrated DB test (4 tests).
- `tests/unit/ubsePaperService.test.js`: subject normalization (including Hindi), class/subject filters, deduplication, and mocked Pinecone Inference adapter (6 tests).
- `tests/integration/agentOrchestration.test.js`: intent classification (`NORMAL`, `UBSE_STUDENT_RAG`, `CURRENT_INFO`, `HISTORICAL_RETRIEVAL`, `HISTORICAL_VERIFICATION`) and markdown source formatting (6 tests).
- `tests/integration/endToEndScenarios.test.js`: all 12 core functional/security scenarios (12 tests).
- `tests/integration/productionReadinessVerification.test.js`: SQL migration idempotency/RLS checks, in-memory Express HTTP tests for `/api/health`, CORS allowlist, `401` on ephemeral/spoofed/malformed auth, payload validation, image validation, and UBSE manifest path checks (7 tests).

**Latest local automated result:** **57/57 passed** across **8 suites**.

## Backend & Frontend Checks

```powershell
# Backend JS syntax check (checks active server/*.js files)
node server/scripts/build.js

# Frontend ESLint & Vite production build
npm.cmd --prefix clint run lint
npm.cmd --prefix clint run build
```

## Live Integration Checks (Outside Network Sandbox)

- `scripts/verifyLiveIntegrations.js` (read-only): Verified live connectivity for Supabase, Gemini embeddings (`768`-dim), Pinecone (`rag-documents-v2`, 78 records), Tavily, and Groq (`openai/gpt-oss-120b`).
- Live read-only checks confirmed:
  - `retrieveDocumentContext` against Pinecone (`1,241` chars, source `docs.pdf`).
  - `ubseEmbeddings.embedQuery` against Pinecone Inference (`llama-text-embed-v2`, `768`-dim Hindi vector).
  - Live `runPragyaAgent` (`NORMAL` completed in `894 ms` with 0 searches; `CURRENT_INFO` invoked Tavily and returned 4 verified sources).
  - Live ephemeral Express `POST /api/agent/invoke` (`x-auth-mode: ephemeral`, `NODE_ENV=production`) succeeded with HTTP `200`, while `GET /api/agent/conversations` returned HTTP `401`.
- **Not verified end-to-end in live browser:** Interactive Google OAuth redirect, Guest-to-Google `linkIdentity` upgrade, post-migration cross-user Supabase persistence (requires remote execution of `001_upgrade_pragya_schema.sql`), live `imageQuestionService.js` upload, and `ubse_papers` corpus queries (0 records ingested).
