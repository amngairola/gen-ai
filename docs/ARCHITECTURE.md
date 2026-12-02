# Architecture

## Runtime overview

`clint/` is a Vite/React single-page client; `server/` is an Express API. The root `devRunner.js` launches each subproject's development script. Root-level `app.js`, `invoke_LLM/`, and `tool_calling/` are additional/older standalone implementations and are not mounted by `server/index.js`; the active application path is `server/` plus `clint/`.

```mermaid
flowchart LR
  UI[React client: clint/src] -->|HTTP JSON /api/agent| API[Express: server/app.js]
  API --> Auth[authenticate + validation]
  Auth --> Controller[agentController]
  Controller --> DB[(Supabase conversations/messages)]
  Controller --> Agent[orchestrator]
  Agent --> Groq[Groq chat completion]
  Agent --> Tavily[Tavily search tool]
  Agent --> Memory[conversationMemory]
  Memory --> Embed[Gemini 768D embeddings]
  Memory --> Pinecone[(Pinecone vectors)]
  Memory --> DB
  Agent --> RAG[documentService]
  RAG --> Pinecone
```

The diagram reflects the active invoke path. PDF indexing is a separate script path and there is no file upload HTTP endpoint in the active routes.

## Modules and key files

| Area | Files | Responsibility |
|---|---|---|
| Bootstrap | `devRunner.js`, `server/index.js`, `server/app.js` | Launches both dev processes, listens on `PORT`, loads env files, installs CORS/JSON/logging, health route and API router. |
| HTTP routes | `server/routes/agentRoute.js`, `server/controllers/agentController.js` | Authenticated invoke, conversation list, and message history endpoints. |
| Agent | `server/agents/orchestrator.js`, `server/services/comparisonService.js`, `server/tools/tavilySearch.js` | Heuristic intent classification, memory/document enrichment, Groq tool loop, web search, comparison prompt, response metadata. |
| Persistence | `server/config/supabase.js`, `server/database/supabaseService.js`, `server/database/migrations/001_upgrade_pragya_schema.sql` | Supabase client and conversation/message operations; migration adds user ownership fields, metadata, indexes, and optional pgvector table. |
| Conversation memory | `server/memory/conversationMemory.js`, `server/rag/embeddingModel.js`, `server/config/pineconeClient.js` | Embeds/indexes messages, retrieves historical vectors, filters stale vector IDs against Supabase. |
| Document RAG | `server/rag/prepare.js`, `server/rag/documentService.js`, `server/config/vectorStore.js`, `server/indexPdf.js` | Extracts/splits PDF and stores chunks; retrieves chunks for relevant document queries. |
| Security/operations | `server/middleware/auth.js`, `security.js`, `errorHandler.js`, `server/utils/logger.js` | Identity resolution, rate limit/input validation, errors and logging. |
| Client | `clint/src/App.jsx`, `agentService.js`, `components/*`, `vite.config.js` | Chat UI, history, fetch wrapper and timezone header. |

## Dependencies

The client uses React 19, Vite 8, Tailwind Vite integration, `react-markdown`, and `remark-gfm` (`clint/package.json`). The API uses Express 5, Supabase JS, Google GenAI, Pinecone SDK/LangChain adapters, LangChain text splitters/PDF loader, Groq SDK, Tavily, dotenv, CORS and node-cache (`server/package.json`; root dependencies also contain a separate legacy stack). Lockfiles exist at root and in both subprojects. Use the corresponding package lock when installing each package.

## Data path

The client posts JSON to the API and sends its detected IANA timezone in `x-timezone` (`clint/src/agentService.js`). The controller creates or finds a conversation, obtains up to 20 recent messages, persists the incoming message, invokes the orchestrator, persists the assistant message with sources/intent/date metadata, asynchronously schedules both messages for vector indexing, updates the conversation timestamp, and returns the response. The orchestrator conditionally queries conversation memory and document RAG, then asks Groq to respond and call Tavily when its tool is selected (`server/controllers/agentController.js`, `server/agents/orchestrator.js`).

## Data stores and schema caveats

Supabase stores `conversations` and `messages`. The migration expects those base tables to exist; it adds `user_id`, message `metadata`, indexes, and creates `conversation_memory` only if the `vector` extension is installed. The running memory implementation uses Pinecone rather than that optional table (`server/memory/conversationMemory.js`). The migration source includes no RLS policies. Remote schema and RLS application therefore require independent confirmation; the present live Supabase check failed.

Pinecone uses the index name `rag-documents-v2` and the configured host. `server/createIndex.js` provisions 768 dimensions with cosine metric; Gemini embeddings explicitly request `gemini-embedding-001` at 768 dimensions (`server/rag/embeddingModel.js`). Confirm the deployed index actually matches and that existing vectors were generated with compatible settings; repo configuration alone cannot prove that.

## Security boundary

In production, `server/middleware/auth.js` requires a bearer token validated through Supabase Auth. Outside production, it also supports `x-user-id` and local default identity. The Supabase service-role credential is loaded only in server config. Never expose it through Vite `VITE_*` variables. `server/app.js` currently sets `origin: "*"`; restrict this before production, especially when browser authentication is used.
