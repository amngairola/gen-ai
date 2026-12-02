# Pragya AI documentation

Pragya AI is a React chat client and Express API for conversational responses, Tavily web search, historical conversation retrieval/verification, and PDF/document retrieval. Conversation records are stored through Supabase; embeddings and vector lookup use Gemini and Pinecone. The implementation and limits are described in these pages, based on the current repository.

## Guides

- [Architecture](ARCHITECTURE.md): runtime components, dependencies, and data path.
- [Application flows](APP_FLOWS.md): chat, search, memory, verification, PDF, authentication, and failures.
- [Local setup](LOCAL_SETUP.md): installation, environment, migrations, commands, and troubleshooting.
- [Environment variables](ENVIRONMENT.md): variable inventory and safe checks.
- [Deployment](DEPLOYMENT.md): production readiness checklist and known blockers.
- [Testing](TESTING.md): automated tests and careful live integration audit instructions.

## Current verification snapshot

The supplied latest live audit reports unit/integration tests **38/38 passed**, the frontend production build passed, Gemini embeddings/Pinecone/Tavily succeeded, Groq returned HTTP 401 for the configured key, and Supabase returned a fetch error. Treat Supabase as **unverified and blocked pending investigation**. The remote application of `server/database/migrations/001_upgrade_pragya_schema.sql`, including its RLS state, is also **unverified**; an earlier report said the migration had not yet been applied remotely. Do not infer it has since been applied. The audit's date examples explicitly use UTC. Timezone behavior is a separate tested capability (see [testing](TESTING.md)).

The provider results above were the reported audit results. On 2026-12-01, a credential-free GET to the configured Supabase Auth health path failed DNS resolution (`ENOTFOUND`); a read-only conversations route returned HTTP 503 with a Supabase connectivity message. A separate minimal Groq completion returned HTTP 401. Neither check inspected or exposed credentials. No application chat request or data-writing integration run was performed in this follow-up.

## Repository shape

The browser client directory is actually named `clint/`. Root scripts coordinate the client and API; see the package manifests for the authoritative command list. The client now supports Supabase Google OAuth when its public project configuration and provider settings are enabled.
