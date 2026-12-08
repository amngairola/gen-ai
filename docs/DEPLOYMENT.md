# Deployment checklist

Status labels describe current repository evidence. External project settings cannot be established from code alone.

## Build and start

- [ ] Install from lockfiles: `npm ci`, `npm --prefix server ci`, `npm --prefix clint ci`.
- [ ] For the Render API service, set **Root Directory** to `server`, **Build Command** to `npm run build`, and **Start Command** to `npm start`. The build script runs `npm ci` from `server/` before the syntax check, so the runtime dependencies (including Express) are installed from `server/package-lock.json`.
- [ ] Build frontend: `npm --prefix clint run build`; publish `clint/dist` using a static host. Production builds now stop with a list of missing public frontend settings instead of silently bundling an unusable auth/API configuration (`clint/vite.config.js`).
- [ ] Start API with `npm --prefix server start` (`node index.js`); platform must provide a listening port through `PORT` or allow default 2000.
- [ ] Configure static host fallback to `clint/index.html` for client-side routes if needed; no hosted routing configuration is present in this repo.

## Secrets and configuration

- [ ] Configure server environment variables from [ENVIRONMENT.md](ENVIRONMENT.md) in the backend secret manager. Keep Groq, Tavily, Gemini, Pinecone and Supabase service role credentials server-side.
- [ ] Set `NODE_ENV=production` so development identity fallbacks are disabled.
- [ ] Set `VITE_API_URL` at frontend build time to the public API URL. The local default is `http://localhost:2000`, which is not suitable for a hosted frontend. It is browser-visible and must contain no secrets.
- [ ] In Vercel, add `VITE_API_URL`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY` under **Project Settings → Environment Variables** for Production (and Preview if used), then redeploy. Use the backend's public HTTPS URL for `VITE_API_URL`, the Supabase project URL for `VITE_SUPABASE_URL`, and only the Supabase public anon/publishable key for `VITE_SUPABASE_ANON_KEY`. Never use the service-role key in a `VITE_` variable.
- [ ] Set backend `CORS_ORIGINS` to the exact frontend origin(s), comma-separated. Local development automatically allows localhost:5173 and 127.0.0.1:5173.
- [ ] Set public `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for the client build, enable Google as a Supabase Auth provider, configure Google's authorized Supabase callback, and allow the deployed frontend origin in Supabase Auth redirect URLs.
- [ ] Enable Supabase **Anonymous Sign-Ins** for guest access. Enable identity linking if Google sign-in should preserve a guest's chat history when they upgrade.
- [ ] Resolve Groq credential rejection (latest reported HTTP 401) before chat deployment.
- [ ] Earlier audit reported a Supabase fetch error. A fresh local read-only conversation-list request returned HTTP 200 on 2026-12-02; hosted auth, schema, and RLS state remain unverified and must be checked against the deployed project.

## CORS and authentication

- [ ] `server/app.js` uses the `CORS_ORIGINS` allowlist (with backward-compatible `CLIENT_URL`/`CLINT_URL` aliases). Verify the hosted backend has the intended frontend origin; an unset or mismatched origin is blocked by the browser.
- [ ] Local smoke check on 2026-12-02: frontend root returned HTTP 200, backend `/api/health` returned 200, local `OPTIONS` preflight returned 204 with `Authorization` allowed, and read-only `GET /api/agent/conversations` returned 200 with CORS headers. This verifies local configuration only, not the hosted deployment.
- [ ] Complete the frontend's Supabase Google OAuth configuration and verify it attaches `Authorization: Bearer …` (`clint/src/authClient.js`, `clint/src/agentService.js`).
- [ ] Confirm Supabase Auth `getUser` accepts the deployed token flow (`server/middleware/auth.js`). Never depend on development `x-user-id` or default-user fallbacks.
- [ ] Confirm authorization for every history access and verify tenant isolation in the production schema.

## Database and RLS

- [ ] Confirm Supabase project URL and server-only service role credential.
- [ ] Apply [server/database/migrations/001_upgrade_pragya_schema.sql](../server/database/migrations/001_upgrade_pragya_schema.sql) in the Supabase SQL Editor (adds nullable `user_id`, `metadata`, indexes, and parent-scoped RLS policies without reassigning legacy rows).
- [ ] Verify in Supabase Table Editor that `conversations` and `messages` have `user_id` and RLS enabled. Because the active server uses `SUPABASE_SERVICE_ROLE_KEY`, application-level ownership filters in `supabaseService.js` remain strictly enforced alongside database RLS.

## Vector store and providers

- [ ] Confirm Pinecone index `rag-documents-v2`, host, dimension 768, and cosine metric (`server/createIndex.js`). UBSE paper RAG uses Pinecone Inference `llama-text-embed-v2` at 768 dimensions; the model supports Hindi and 26 languages. The Pinecone model gallery lists this model with 768 as a supported dimension, and its model card lists $0.16/1M input tokens; verify account plan/quota and run a synthetic inference check before ingestion. Existing memory/document vectors still use Gemini `gemini-embedding-001` and must not be mixed with UBSE vectors.
- [ ] Confirm Tavily access; latest supplied audit says it succeeded.
- [ ] Resolve Groq HTTP 401; latest supplied audit says inference failed.
- [ ] Verify Gemini embedding calls and billing/quota for existing memory/document RAG; latest supplied audit says that call succeeded.
- [ ] Verify Pinecone Inference `llama-text-embed-v2` availability with one synthetic text; this calls Pinecone Inference and may incur token usage. A 2026-12-02 attempt failed DNS resolution (`ENOTFOUND api.pinecone.io`) before the service was reached, so model/account connectivity remains unverified.
- [ ] Verify Supabase URL/network/schema in the hosted environment. The earlier fetch failure was not reproduced by the fresh local read-only conversation-list request; hosted connectivity and schema remain unverified.

## Health and smoke checks

- [ ] `GET /api/health` returns process status. It only reports whether selected variables are nonempty; it is not a provider health check.
- [ ] After provider/schema checks, make a minimal authenticated chat request with a disposable test identity/project. It writes a conversation and messages, so do not run against real user data.
- [ ] Test `GET /api/agent/conversations` and one owned conversation's messages, plus rejection of a different user's ID/token.
- [ ] Exercise a tiny web query (may incur Tavily usage), synthetic Gemini embedding for legacy RAG (may incur Gemini usage), synthetic Pinecone inference for UBSE (may incur Pinecone usage), and read-only Pinecone stats.
- [ ] Verify production browser requests succeed only from the configured origin, and confirm built assets contain no server secrets.

For the UBSE feature, deployment also depends on a reviewed paper manifest, a successful estimate-first ingestion into `ubse_papers`, and a live Pinecone Inference smoke check. No UBSE papers are indexed yet.

Deployment remains **blocked** until hosted `VITE_API_URL` and `CORS_ORIGINS` are verified, Supabase connectivity/schema/RLS and frontend bearer-token integration are confirmed, and Groq credentials succeed. Local HTTP/CORS success does not establish hosted configuration.
