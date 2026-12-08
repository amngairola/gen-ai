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
- `tests/unit/ubsePaperService.test.js`: subject normalization (including Hindi), query filter parsing (`year`, `yearFrom..yearTo`, `section`, `language`), deduplication, question/page citation formatting, Gemini embedder retrieval integration, and mocked Pinecone Inference adapter (10 tests).
- `tests/unit/pyqPipeline.test.js`: UBSE public link discovery, metadata normalization & deduplication, HTML-to-PDF conversion & `%PDF-` validation, PDF extraction & mocked Gemini OCR fallback (`gemini_ocr`), question/subquestion/section/marks chunking, strict 768D vector validation, deterministic IDs & SHA-256 skip-unchanged / `--reingest` pipeline state, and explicit PYQ intent routing (7 tests).
- `tests/integration/agentOrchestration.test.js`: intent classification (`NORMAL`, `UBSE_STUDENT_RAG`, `CURRENT_INFO`, `HISTORICAL_RETRIEVAL`, `HISTORICAL_VERIFICATION`) and markdown source formatting (6 tests).
- `tests/integration/endToEndScenarios.test.js`: all 12 core functional/security scenarios (12 tests).
- `tests/integration/productionReadinessVerification.test.js`: SQL migration idempotency/RLS checks, in-memory Express HTTP tests for `/api/health`, CORS allowlist, `401` on ephemeral/spoofed/malformed auth, payload validation, image validation, and UBSE manifest path checks (7 tests).

**Latest local automated result:** **68/68 passed** across **8 suites**.

## Backend & Frontend Checks

```powershell
# Backend JS syntax check (checks all server/*.js files)
npm.cmd --prefix server run check

# Frontend ESLint & Vite production build
npm.cmd --prefix clint run lint
npm.cmd --prefix clint run build
```

## Live Integration Checks (Outside Network Sandbox)

- `scripts/verifyLiveIntegrations.js` (read-only): Verified live connectivity for Supabase (`conversations`), Gemini embeddings (`gemini-embedding-001`, 768-dim), Pinecone (`rag-documents-v2`, 78 records), Tavily, and Groq (`openai/gpt-oss-120b`).
- `scripts/testRealMemoryRetrieval.js`: Verified live two-conversation IST date-range retrieval (`2026-11-15T18:30:00.000Z` to `2026-11-16T18:29:59.999Z`) and confirmed unauthorized user isolation blocks intruder retrieval.
- Live Express HTTP & End-to-End PYQ verification confirmed:
  - `GET /api/health` (`200`), `GET /api/agent/conversations` without auth in production mode (`401`), and empty payload rejection (`400`).
  - Live `NORMAL` (`1403 ms`), `DOCUMENT_RAG` against default Pinecone namespace (`4619 ms`, 1 source), and `CURRENT_INFO` with Tavily (`4` verified sources; one subsequent multi-search run hit the 30s Groq inference timeout guard cleanly returning HTTP `500`).
  - Live PYQ end-to-end sample flow: HTML-to-PDF conversion -> chunking -> live Gemini 768D embeddings -> Pinecone `ubse_papers` upsert -> `retrieveUbsePaperContext` filter match -> grounded `UBSE_STUDENT_RAG` answer -> cleanup of temporary test vectors.
- **Not verified end-to-end in live browser / bulk production:** Interactive Google OAuth redirect & `linkIdentity` upgrade in browser, live `imageQuestionService.js` image upload in UI, live Gemini scanned-PDF OCR call (tested via mocked runner in unit suite), and bulk official UBSE corpus ingestion (`--discover` on UBSE's exam category URL returned `0` direct PDF links on that index page; use `--file=`, `--files=`, `--url=`, or reviewed `manifest.json`).
