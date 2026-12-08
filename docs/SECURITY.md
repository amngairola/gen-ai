# Security & Isolation Model

## 1. Authentication & Authorization
- **Strict Production JWT Validation ([server/middleware/auth.js](../server/middleware/auth.js)):** When `NODE_ENV=production`, all history endpoints (`/api/agent/conversations*`) require a valid Supabase JWT verified via `supabase.auth.getUser(token)`. Client-supplied `x-user-id` headers and `default_user` fallbacks are strictly rejected.
- **Ephemeral vs. Persisted Boundary:** Unauthenticated visitors on `POST /api/agent/invoke` execute in stateless `ephemeral` mode (`user.id = null`) with zero database or Pinecone memory access. Sending an invalid/malformed `Authorization: Bearer` header always returns `401` instead of silently downgrading to ephemeral mode.

## 2. Multi-Tenant Data Isolation
- **PostgreSQL Row Level Security ([001_upgrade_pragya_schema.sql](../server/database/migrations/001_upgrade_pragya_schema.sql)):** RLS is enabled on `conversations` (`auth.uid() IS NOT NULL AND user_id = auth.uid()::text`) and `messages` (parent-conversation ownership check via `EXISTS`). Pre-migration legacy rows retain `user_id IS NULL` and are inaccessible to client accounts.
- **Application-Layer Ownership Enforcement ([supabaseService.js](../server/database/supabaseService.js)):** Because server requests use `SUPABASE_SERVICE_ROLE_KEY`, every conversation, message, date-range, and keyword query explicitly filters by `user_id` and returns `403`/`404` on cross-user access attempts.
- **Vector Isolation & Stale-Vector Filtering ([conversationMemory.js](../server/memory/conversationMemory.js)):** Pinecone memory queries filter by `{ user_id: { $eq: userId } }` and cross-verify returned IDs against active PostgreSQL rows (`filterActiveMessageIds`) so deleted conversations cannot be resurrected.

## 3. Secret Protection & Input Hardening
- **Zero Browser Secret Exposure:** `GROQ_API_KEY`, `TAVILY_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, and `PINECONE_API_KEY` are loaded exclusively on the backend. `clint/vite.config.js` exposes only `VITE_API_URL`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY`.
- **Log Redaction ([server/utils/logger.js](../server/utils/logger.js)):** Automatically redacts `authorization`, `api_key`, `secret`, `password`, `token`, and provider keys from structured JSON logs.
- **CORS, Rate Limiting & Payload Validation ([server/app.js](../server/app.js), [security.js](../server/middleware/security.js)):** Enforces `CORS_ORIGINS` allowlist, 9 MB JSON limit, 60 req/min sliding-window rate limiter, 8,000-char query limit, UUID validation, and 6 MB JPG/PNG/WebP image validation.
- **Prompt Injection Defense ([tavilySearch.js](../server/tools/tavilySearch.js)):** Strips injection markers (`[SYSTEM_INSTRUCTION]`, `[IGNORE PREVIOUS INSTRUCTIONS]`, `<|system|>`) and wraps web snippets in triple-quoted untrusted evidence blocks.
