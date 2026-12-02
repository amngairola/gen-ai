# Deployment checklist

Status labels describe current repository evidence. External project settings cannot be established from code alone.

## Build and start

- [ ] Install from lockfiles: `npm ci`, `npm --prefix server ci`, `npm --prefix clint ci`.
- [ ] For the Render API service, set **Root Directory** to `server`, **Build Command** to `npm run build`, and **Start Command** to `npm start`. The build script runs `npm ci` from `server/` before the syntax check, so the runtime dependencies (including Express) are installed from `server/package-lock.json`.
- [ ] Build frontend: `npm --prefix clint run build`; publish `clint/dist` using a static host. The latest supplied report says this build passed; not rerun for this documentation task.
- [ ] Start API with `npm --prefix server start` (`node index.js`); platform must provide a listening port through `PORT` or allow default 2000.
- [ ] Configure static host fallback to `clint/index.html` for client-side routes if needed; no hosted routing configuration is present in this repo.

## Secrets and configuration

- [ ] Configure server environment variables from [ENVIRONMENT.md](ENVIRONMENT.md) in the backend secret manager. Keep Groq, Tavily, Gemini, Pinecone and Supabase service role credentials server-side.
- [ ] Set `NODE_ENV=production` so development identity fallbacks are disabled.
- [ ] Set `VITE_API_URL` at frontend build time to the public API URL. It is browser-visible and must contain no secrets.
- [ ] Set public `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for the client build, enable Google as a Supabase Auth provider, configure Google's authorized Supabase callback, and allow the deployed frontend origin in Supabase Auth redirect URLs.
- [ ] Resolve Groq credential rejection (latest reported HTTP 401) before chat deployment.
- [ ] Investigate Supabase fetch error and verify auth/database connectivity before deployment.

## CORS and authentication

- [ ] Replace wildcard CORS in `server/app.js` with the exact production frontend origin(s). Current `origin: "*"` is a production blocker.
- [ ] Complete the frontend's Supabase Google OAuth configuration and verify it attaches `Authorization: Bearer …` (`clint/src/authClient.js`, `clint/src/agentService.js`).
- [ ] Confirm Supabase Auth `getUser` accepts the deployed token flow (`server/middleware/auth.js`). Never depend on development `x-user-id` or default-user fallbacks.
- [ ] Confirm authorization for every history access and verify tenant isolation in the production schema.

## Database and RLS

- [ ] Confirm Supabase project URL and server-only service role credential.
- [ ] Inspect base `conversations`/`messages` columns, constraints, and existing data before applying `server/database/migrations/001_upgrade_pragya_schema.sql`.
- [ ] Earlier report said this RLS/schema migration had not yet been applied remotely. Current remote state is **unverified**, and latest read-only audit failed with a fetch error. Do not mark migrated until an authorized schema inspection confirms it.
- [ ] Migration adds user IDs/metadata/indexes and optional pgvector table but defines no RLS policies. Design/apply explicit policies and test them independently. Because the active server uses a service-role key, database RLS may be bypassed for server calls; application-level ownership filters remain critical.
- [ ] Resolve migration/table naming and user ID type compatibility against actual Supabase schema before applying.

## Vector store and providers

- [ ] Confirm Pinecone index `rag-documents-v2`, host, dimension 768, and cosine metric are compatible with `gemini-embedding-001` configured at 768 dimensions. `server/createIndex.js` specifies these values. Latest supplied audit says embeddings and Pinecone succeeded; that does not by itself verify all existing vectors were generated identically.
- [ ] Confirm Tavily access; latest supplied audit says it succeeded.
- [ ] Resolve Groq HTTP 401; latest supplied audit says inference failed.
- [ ] Verify Gemini embedding calls and billing/quota settings; latest supplied audit says embedding call succeeded.
- [ ] Verify Supabase URL/network/schema; latest supplied audit says fetch error, so Supabase remains unverified.

## Health and smoke checks

- [ ] `GET /api/health` returns process status. It only reports whether selected variables are nonempty; it is not a provider health check.
- [ ] After provider/schema checks, make a minimal authenticated chat request with a disposable test identity/project. It writes a conversation and messages, so do not run against real user data.
- [ ] Test `GET /api/agent/conversations` and one owned conversation's messages, plus rejection of a different user's ID/token.
- [ ] Exercise a tiny web query (may incur Tavily usage), synthetic embedding (may incur Gemini usage), and read-only Pinecone stats.
- [ ] Verify production browser requests succeed only from the configured origin, and confirm built assets contain no server secrets.

Deployment is **blocked** until Supabase connectivity/schema/RLS and frontend bearer-token integration are confirmed, wildcard CORS is restricted, and Groq credentials succeed. These are implementation/configuration findings, not changes made by this documentation task.
