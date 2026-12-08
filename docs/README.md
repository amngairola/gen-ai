# Pragya AI Documentation

Central index for Pragya AI's architecture, user flows, security model, database schema, and operations.

## Documentation Map

| Guide | Covers |
|---|---|
| [Architecture](ARCHITECTURE.md) | System overview, module boundaries, and runtime dependencies |
| [Application Flows](APP_FLOWS.md) | End-to-end user journeys (ephemeral, guest, Google, search, memory, UBSE) |
| [Authentication](AUTHENTICATION.md) | Ephemeral trial mode, Supabase anonymous guests, Google OAuth & linking |
| [Database](DATABASE.md) | Supabase schema, `001_upgrade_pragya_schema.sql`, indexes & parent-scoped RLS |
| [AI Pipeline](AI_PIPELINE.md) | Intent classification, orchestrator loop, Tavily tool & comparison service |
| [Memory & RAG](MEMORY_AND_RAG.md) | Date/timezone resolution, cross-conversation memory, Document RAG & UBSE RAG |
| [API Reference](API_REFERENCE.md) | HTTP endpoints, headers, validation rules, and JSON payloads |
| [Environment](ENVIRONMENT.md) | Server-only secrets vs. public `VITE_*` client variables |
| [Local Setup](LOCAL_SETUP.md) | Installation, local dev startup, and troubleshooting |
| [Deployment](DEPLOYMENT.md) | Production deployment checklist for Render/Vercel and Supabase |
| [Testing](TESTING.md) | Automated suites (57 tests) and read-only live integration checks |
| [Security](SECURITY.md) | Auth gates, tenant isolation, prompt-injection defense & log redaction |
| [Feature Audit Report](FEATURE_AUDIT_REPORT.md) | Pre- vs. post-remediation audit status and verification snapshot |
