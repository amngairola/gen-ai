# Testing and verification

## Automated suites

The root manifest defines `npm test` as `node --test tests/**/*.test.js` (`package.json`). It discovers Node's built-in test suites:

- `tests/unit/dateResolver.test.js`: relative and explicit calendar date resolution, IST offset/bounds, New York DST, month/year boundaries and invalid input. It calls `resolveDateReference` with fixed clocks; these are deterministic unit checks, not provider or live database checks.
- `tests/unit/tavilySearch.test.js`: normalization, injection-neutralization and empty-result behavior using local fixtures/mocks.
- `tests/unit/memoryAndUserIsolation.test.js`: formatting and ownership assertions; its fail-closed historical-memory case calls `supabaseService.getMessagesByDateRange` and can issue a read-only schema probe to configured Supabase. It does not create or alter records.
- `tests/unit/comparisonService.test.js`: comparison prompt/contract formatting.
- `tests/integration/agentOrchestration.test.js`: intent and orchestration-oriented behavior with mocked dependencies.
- `tests/integration/endToEndScenarios.test.js`: simulated normal/search/date/memory/verification/error/isolation scenarios. Despite the filename, this does not call live production providers or write to a real database.

Latest reported test result is **38/38 passed**. Tests were not rerun for this documentation task, to honor the instruction not to run data-altering audits and because the reported result is the current supplied verification snapshot.

## Frontend checks

Commands present in `clint/package.json`:

```powershell
npm --prefix clint run build
npm --prefix clint run lint
```

The supplied latest report says frontend production build passed. No lint result was supplied; do not infer it passed. The server package's `test` script is a placeholder that exits with an error; use root `npm test` for the available suite.

## Live integration audit

`scripts/verifyLiveIntegrations.js` runs provider calls and deterministic examples. It is **not a pure test**:

| Check | Operation | Data/usage impact |
|---|---|---|
| Supabase | Selects a count from `conversations` | Read-only; latest audit returned fetch error. |
| Gemini | Embeds one synthetic sentence | Read-only with respect to app data; may incur provider usage. |
| Pinecone | Describes index stats | Read-only; latest audit succeeded. |
| Tavily | Executes one search for a synthetic query | No app data write; may incur search usage. Latest audit succeeded. |
| Groq | Sends a short `Ping` completion | No app data write; may incur inference usage. Latest audit returned HTTP 401. |
| Date examples | Calls classifier/date resolver with a fixed clock | Local deterministic only. Explicit timezone is UTC for all three audit examples. |

The latest reported live results: Gemini embeddings, Pinecone, and Tavily succeeded; Groq returned HTTP 401 for the configured key; Supabase returned a fetch error and needs investigation. These are not freshly run by this task.

To run a **fresh** audit only in an isolated/non-production environment after confirming credentials and accepting possible provider charges, run:

```powershell
node scripts/verifyLiveIntegrations.js
```

It makes only the calls listed above; it does not test the full authenticated chat endpoint or write conversation rows. However, Supabase query/RLS behavior depends on the configured credential and project, and provider calls can incur usage. Do not run data-writing helpers against real user data.

`scripts/testRealMemoryRetrieval.js` creates conversations/messages and indexes vectors as part of its retrieval demonstration. It is **data-mutating** and must only be used with a dedicated disposable project/index; it is intentionally not included as a routine production smoke test. `server/indexPdf.js` also writes vector records and may incur embedding usage. `server/testRetrieval.js` and `server/createIndex.js` are operational scripts; inspect their effects before use.

## Timezone behavior

The live audit's fixed-clock date examples use UTC; they are not IST tests. Separately, `dateResolver.test.js` checks `Asia/Kolkata` (+05:30) day bounds and `America/New_York` seasonal offsets. `server/utils/dateResolver.js` uses `Intl.DateTimeFormat` and a caller-supplied IANA zone, defaulting to UTC. The client sends the browser's detected timezone; the controller prefers the `x-timezone` header, then body timezone, then UTC. Actual production behavior therefore depends on the browser header and runtime timezone data.

## Mock and live limitations

Most tests establish deterministic application logic and expected query construction; the memory fail-closed test has a read-only Supabase dependency. Tests cannot establish that a real Supabase migration/RLS policy exists, provider credentials work, a Pinecone index has compatible dimensions, network egress succeeds, or production CORS/auth is correctly configured. Live health and provider checks provide only narrow evidence and must not be described as an end-to-end production verification.
