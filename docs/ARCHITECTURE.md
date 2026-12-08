# Architecture

## Runtime overview

`clint/` is a Vite/React 19 single-page client; `server/` is an Express 5 API. The root `devRunner.js` launches both development servers concurrently.

```mermaid
flowchart LR
  UI[React client: clint/src] -->|HTTP JSON /api/agent| API[Express: server/app.js]
  API --> Auth[authenticate / authenticateInvoke + validation]
  Auth --> Controller[agentController]
  Controller --> DB[(Supabase conversations/messages + RLS)]
  Controller --> Agent[orchestrator]
  Agent --> Groq[Groq chat completion]
  Agent --> Tavily[Tavily search tool]
  Agent --> Memory[conversationMemory]
  Memory --> Embed[Gemini 768D embeddings]
  Memory --> Pinecone[(Pinecone vectors)]
  Memory --> DB
  Agent --> RAG[documentService]
  RAG --> Pinecone
  Controller --> Image[Gemini question image transcription]
  Agent --> UBSE[ubsePaperService]
  UBSE --> UBSEIndex[(Pinecone namespace: ubse_papers)]
  UBSE --> PineconeEmbed[Pinecone Inference: llama-text-embed-v2, 768D]
  Visitor[Unauthenticated Ephemeral / Guest / Google User] --> Auth
```

## Modules and key files

| Area | Files | Responsibility |
|---|---|---|
| Bootstrap | `devRunner.js`, `server/index.js`, `server/app.js` | Launches dev processes, listens on `PORT`, loads env files, configures CORS allowlist, JSON limits, and health route. |
| HTTP routes | `server/routes/agentRoute.js`, `server/controllers/agentController.js` | Ephemeral or persisted `/invoke`, strictly authenticated `/conversations` and `/messages` endpoints. |
| Agent | `server/agents/orchestrator.js`, `server/services/comparisonService.js`, `server/tools/tavilySearch.js` | Heuristic intent routing, memory/document/UBSE enrichment, single-tool (`webSearch`) Groq loop, comparison synthesis. |
| Persistence | `server/config/supabase.js`, `server/database/supabaseService.js`, `server/database/migrations/001_upgrade_pragya_schema.sql` | Supabase client, user-scoped operations, metadata merge, indexes, and parent-scoped RLS policies. |
| Conversation memory | `server/memory/conversationMemory.js`, `server/utils/dateResolver.js`, `server/rag/embeddingModel.js`, `server/config/pineconeClient.js` | Deterministic timezone-aware date lookup, keyword/semantic memory retrieval, stale-vector filtering. |
| Document & UBSE RAG | `server/rag/documentService.js`, `server/rag/prepare.js`, `server/rag/ubsePaperService.js`, `server/rag/pineconeEmbeddingModel.js`, `server/scripts/ingest-ubse-papers.js` | On-demand document RAG (`score >= 0.3`), CLI PDF ingestion, and isolated `ubse_papers` retrieval/ingestion. |
| Image questions | `server/rag/imageQuestionService.js`, `server/middleware/security.js` | Validates JPG/PNG/WebP uploads (`<= 6 MB`), extracts text via Gemini Vision, stores only extracted text. |
| Security/ops | `server/middleware/auth.js`, `security.js`, `errorHandler.js`, `server/utils/logger.js` | JWT validation, ephemeral/guest boundaries, rate limiting, validation, safe errors, and secret-redacted logging. |
| Client | `clint/src/App.jsx`, `agentService.js`, `authClient.js`, `components/*`, `vite.config.js` | Guest-first chat homepage, capability suggestions, top-right Guest/Google controls, history sidebar, clickable sources. |

For deeper subsystem guides, see [AI_PIPELINE.md](AI_PIPELINE.md), [MEMORY_AND_RAG.md](MEMORY_AND_RAG.md), [AUTHENTICATION.md](AUTHENTICATION.md), [DATABASE.md](DATABASE.md), and [SECURITY.md](SECURITY.md).
