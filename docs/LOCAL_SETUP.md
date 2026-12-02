# Local setup

## Prerequisites

- Node.js and npm compatible with the lockfiles; use a currently supported Node LTS. The repository does not declare a Node engine range, so the exact minimum is **unverified**.
- A Supabase project with expected base `conversations` and `messages` tables for persisted chat.
- Provider credentials for features being exercised: Groq, Tavily, Gemini and Pinecone. Missing Gemini silently produces zero vectors, which are not suitable for meaningful retrieval (`server/rag/embeddingModel.js`).

## Install

From repository root:

```powershell
npm ci
npm --prefix server ci
npm --prefix clint ci
```

Each folder has a package manifest and lockfile. If running in a POSIX shell, the same npm commands apply.

## Environment

Copy `.env.example` to `.env` at the root or `server/.env.example` to `server/.env`; the API loads both locations (`server/app.js`, provider config modules). Configure server values privately. Do not put server secrets in `clint/.env`; Vite exposes `VITE_*` variables to browser bundles. For a non-default API origin, create `clint/.env` with `VITE_API_URL=http://localhost:2000` replaced by the local API URL. See [ENVIRONMENT.md](ENVIRONMENT.md).

Google sign-in uses Supabase Auth. The Vite config reads only the public Supabase URL and anon key from `server/.env` for local development (or from `clint/.env` as `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`). In Supabase Dashboard, enable the Google provider and configure its client credentials. Add the Supabase callback URL shown in provider settings to Google's authorized redirect URIs, and allow `http://localhost:5173` and `http://127.0.0.1:5173` in Supabase Auth redirect URLs. Google sign-in cannot complete until these dashboard settings and a resolvable project URL are correct.

## Database migration

Inspect `server/database/migrations/001_upgrade_pragya_schema.sql` before applying. It alters existing tables, backfills NULL user IDs, creates indexes, and may create a vector table if pgvector is enabled. Apply through the Supabase SQL editor or your controlled migration process only after confirming expected base tables and taking the appropriate backup. The repo has no migration CLI/script. The migration file does not create the base tables or RLS policies. Remote application and RLS state are currently **unverified**; a prior report said the migration was not yet applied remotely. The latest Supabase audit returned a fetch error, so confirm connectivity/schema before proceeding.

## Development commands

```powershell
npm run dev                 # root devRunner starts server and clint Vite
npm run dev:server          # nodemon server/index.js
npm run dev:client          # Vite in clint/
npm test                    # Node test runner suite
npm --prefix clint run build
npm --prefix clint run lint
```

The API defaults to port 2000; Vite selects its normal available development port. `clint/vite.config.js` defines no proxy, so set `VITE_API_URL` if the API is not at localhost:2000.

## Troubleshooting

- **401 from Groq:** the latest reported audit received HTTP 401 for the configured key; validate/rotate it through the provider console without printing it. Chat inference is blocked until fixed.
- **Supabase fetch error:** check URL, outbound network/DNS, service role configuration and project availability, then check schema and auth. The latest audit is failed, not verified.
- **Empty history/RAG:** confirm migration/schema, Pinecone index/host, and embedding dimensions/model. Missing Gemini falls back to 768 zeros, which can make similarity search meaningless.
- **CORS:** API currently uses wildcard origin; local browser calls work broadly, but production should use an explicit allowed-origin policy.
- **PDF has no text:** scanned/image-only PDFs fail extraction in `server/rag/prepare.js`; OCR is not implemented.
- **Client cannot reach API:** check `VITE_API_URL` and API port, then call `/api/health`. Health reports configuration presence only.
