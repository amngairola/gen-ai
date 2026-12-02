# Environment variables

Inventory source: `.env.example`, `server/.env.example`, and all `process.env.*`/`import.meta.env.*` references in tracked application code. The two examples contain the same server variables; no actual credential values are reproduced here. “Required” below is feature-specific unless stated.

| Variable | Used by | Required / purpose | Safe verification |
|---|---|---|---|
| `PORT` | API (`server/index.js`) | Optional; listen port, defaults to 2000. | Check listening URL or `/api/health`; do not expose env dump. |
| `NODE_ENV` | API auth, errors, request logging | Set `production` in deployment; changes auth fallback, errors and logging. | Inspect deployment setting name/value in platform config; never print all env. |
| `DEBUG` | `server/utils/logger.js` | Optional; enables debug logging when `true`. | Confirm expected log verbosity; avoid logging request secrets. |
| `GROQ_API_KEY` | Active orchestrator; also legacy root/agent scripts and live audit | Required for generated answers. Latest reported audit: HTTP 401; blocked until provider accepts configured credential. | Use provider dashboard or a bounded server-side inference ping; never echo credential. |
| `GROQ_MODEL` | Orchestrator and live audit | Optional; defaults to `openai/gpt-oss-120b`, verified against the configured Groq account during the 2026-12-02 recheck. | Confirm the model remains available using a minimal provider request. |
| `TAVILY_KEY` | `server/tools/tavilySearch.js` and legacy code | Required for web search; not required for plain chat. | One small search request; may incur usage. |
| `SUPABASE_URL` | `server/config/supabase.js`, health presence | Required for database/Auth connectivity. | GET `/api/health` only checks presence; a read-only `conversations` count/select is a stronger connectivity check. Latest audit had fetch error. |
| `SUPABASE_ANON_KEY` | Examples only in current active server code | Optional/unused by active server. No anon client reference found in current source. | No runtime check; avoid assuming it is used. |
| `SUPABASE_SERVICE_ROLE_KEY` | `server/config/supabase.js` | Required for current server Supabase client; privileged credential, server-only. | Verify secret is configured in server secret manager; never reveal or send to client. |
| `GEMINI_API_KEY` | `server/rag/embeddingModel.js`, health presence | Required for real 768D embeddings in memory/document indexing; missing value returns zero vectors. | Embed one synthetic phrase; creates provider usage. Latest report says Gemini embeddings succeeded. |
| `PINECONE_API_KEY` | Pinecone clients, index setup, health presence | Required for vector retrieval/indexing. | Read-only `describeIndexStats`; latest report says Pinecone succeeded. |
| `PINECONE_INDEX_HOST` | Pinecone client/vector store | Required with API key; host for index named `rag-documents-v2`. | Confirm host/index name and dimension in Pinecone console. |
| `VITE_API_URL` | `clint/src/agentService.js` | Optional client build variable; defaults to `http://localhost:2000`. Not a secret. | Inspect built config/origin without including secret values. |
| `VITE_SUPABASE_URL` | `clint/vite.config.js`, `clint/src/authClient.js` | Optional public client config; enables browser Google OAuth with `VITE_SUPABASE_ANON_KEY`. For local builds, Vite may use the server's `SUPABASE_URL` as a fallback. | Check project URL format and a read-only Supabase Auth health request; do not print environment values. |
| `VITE_SUPABASE_ANON_KEY` | `clint/vite.config.js`, `clint/src/authClient.js` | Optional public anon key; used only in browser Supabase Auth. Local Vite can fall back to `SUPABASE_ANON_KEY`. This key is designed for public clients; never substitute a service-role key. | Confirm presence in frontend build configuration; verify bundles contain no server secrets. |

The root and server `.env.example` files show intended server variables; source additionally uses `DEBUG`. `clint/.env.example` documents the client API URL and public Supabase auth values. The Vite config exposes only the Supabase URL and anon key; it never defines the service-role key. Never put any server secret, especially `SUPABASE_SERVICE_ROLE_KEY`, in a Vite variable or browser bundle.

## Safe checks

The health endpoint returns only boolean presence for selected configuration, not values or provider reachability (`server/app.js`). For actual connectivity, use the read-only/service-specific checks described in [testing](TESTING.md). Avoid commands such as printing the complete environment or `.env` file, and redact provider output that might echo credentials.
