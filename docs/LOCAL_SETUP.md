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

The client is named `clint/`. The app opens as a guest and, when Supabase Auth is configured, creates a Supabase anonymous session so chat requests have an isolated identity (`clint/src/App.jsx`). Enable **Anonymous Sign-Ins** in Supabase Auth for guest chat. Google sign-in is in the top-right account menu; linking a Google identity upgrades the current anonymous identity so its chat history can remain attached. The Vite config reads only the public Supabase URL and anon key from `server/.env` for local development (or from `clint/.env` as `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`). Enable the Google provider and configure its client credentials. Add the Supabase callback URL shown in provider settings to Google's authorized redirect URIs, and allow `http://localhost:5173` and `http://127.0.0.1:5173` in Supabase Auth redirect URLs. Google sign-in cannot complete until these dashboard settings and a resolvable project URL are correct.

## Database migration

Apply [server/database/migrations/001_upgrade_pragya_schema.sql](../server/database/migrations/001_upgrade_pragya_schema.sql) in your Supabase **SQL Editor**. It idempotently adds nullable `user_id` (`TEXT`) and `metadata` (`JSONB`) columns (preserving existing rows with `user_id IS NULL`), creates performance/FTS indexes, and enables Row Level Security (RLS) on `conversations` and `messages` (with `messages` inheriting parent conversation ownership). See [DATABASE.md](DATABASE.md) and [AUTHENTICATION.md](AUTHENTICATION.md).

## Development commands

```powershell
npm run dev                 # root devRunner starts server and clint Vite
npm run dev:server          # nodemon server/index.js
npm run dev:client          # Vite in clint/
npm test                    # Node test runner suite
npm --prefix clint run build
npm --prefix clint run lint
```

The API defaults to port 2000; Vite selects its normal available development port. `clint/vite.config.js` defines no proxy, so set `VITE_API_URL` if the API is not at localhost:2000. `CORS_ORIGINS` accepts the frontend origin in production; localhost origins are added automatically in non-production mode (`server/app.js`).

## Uttarakhand Board paper RAG

The app can capture class, subject, stream, language, and an optional question image. The backend's image flow uses Gemini Vision to extract question text; the image itself is not persisted. UBSE paper embeddings use Pinecone Inference `llama-text-embed-v2` at 768 dimensions, then vectors are stored and queried in the `ubse_papers` namespace. This model supports Hindi and 26 languages according to Pinecone's [model card](https://docs.pinecone.io/models/llama-text-embed-v2). No paper manifest or ingestion is included yet, so paper-based retrieval remains empty until a source-reviewed manifest is assembled and ingestion is run.

Create `server/data/ubse-papers/manifest.json` using the schema in `server/data/ubse-papers/README.md`, then run `npm --prefix server run estimate:ubse` first. This downloads and parses listed PDFs into a temporary folder but makes no embedding or vector-write calls. Review its measured volume and Pinecone Inference cost before running `npm --prefix server run ingest:ubse`, which embeds chunks through Pinecone and writes vectors to the dedicated namespace. Both commands may fail if public-source downloads are blocked or a PDF is scanned; ingestion does not yet OCR scanned papers.

## Troubleshooting

- **401 from Groq:** the latest reported audit received HTTP 401 for the configured key; validate/rotate it through the provider console without printing it. Chat inference is blocked until fixed.
- **Supabase connectivity/schema:** local read-only conversation listing returned HTTP 200 on 2026-12-02. If deployment fails, check the hosted URL, outbound network/DNS, server credential configuration and project availability, then confirm schema, Auth anonymous sign-in, and RLS separately. Hosted state remains unverified.
- **Empty history/RAG:** confirm migration/schema, Pinecone index/host, and embedding dimensions/model. Missing Gemini falls back to 768 zeros, which can make similarity search meaningless.
- **CORS:** set `CORS_ORIGINS` to the exact deployed frontend origin(s), comma-separated. Production does not automatically allow arbitrary origins.
- **PDF has no text:** scanned/image-only PDFs fail extraction in `server/rag/prepare.js`; OCR is not implemented.
- **Client cannot reach API:** check `VITE_API_URL` and API port, then call `/api/health`. Health reports configuration presence only.
