# Pragya AI System Design & Engineering Architecture

## 1. Overall Architecture
Pragya AI is organized as a high-cohesion, modular monolith in vanilla JavaScript (ESM). It avoids microservice overhead while strictly isolating domains:

```
[ React 19 Frontend (Vite) ]
          │  HTTP / JSON + Timezone Header
          ▼
[ Express API Gateway & Middleware ]
  ├── Auth Middleware (JWT / User-Scope Extraction)
  ├── Security (Rate Limiting, Payload & UUID Validation)
  └── Structured Logger (Key & Token Redaction)
          │
[ Pragya Agent Orchestrator ]
  ├── Intent Classifier (Normal, Historical Retrieval, Current Info, Historical Verification, Document RAG)
  ├── Deterministic Date Resolver (Timezone-aware UTC day-boundary arithmetic)
  ├── Internal Conversation Memory (Supabase PostgreSQL + Pinecone Vector Namespace)
  ├── Internal Document RAG (Gemini 768-dim embeddings + Pinecone vector store)
  ├── Single External Tool: Tavily Web Search (Deduplication, Timeout, Prompt-Injection Sanitization)
  └── Verification & Comparison Engine (Billing model preservation, status categorizer, grounded markdown links)
```

## 2. Agent Orchestration and Tool-Calling Strategy
- **Single Tool Exposure**: Following the strict architectural boundary, only `webSearch` is exposed as an external agent tool to the LLM. Date resolution, chronological memory retrieval, and RAG are internal backend capabilities executed before or during orchestrator steps. This prevents agent loops from hallucinating memory filters or making unmetered internal database calls.
- **Intent-Driven Routing**: Normal queries (programming, conceptual reasoning, chit-chat) disable tool calls (`tool_choice: "none"`) to eliminate latency, cost, and hallucinated search calls. Complex verification or current queries set `tool_choice: "auto"`.
- **Dynamic Clock Injection**: System prompt evaluates actual real-time execution clock and user timezone on each request, resolving temporal references relative to the exact moment of execution.

## 3. Conversation Memory and Historical Retrieval
- **Dual-Layer Memory**:
  1. *Relational Storage (Supabase PostgreSQL)*: Messages and conversations are indexed by `user_id`, `created_at`, `conversation_id`, and full-text search. This guarantees deterministic retrieval for queries with explicit dates or timeframes (`created_at >= startOfDay AND created_at <= endOfDay`).
  2. *Semantic Vector Storage (Pinecone `conversation-memory` namespace)*: Asynchronously indexes message embeddings (768-dim) tagged with `{ user_id, conversation_id, message_id, role, created_at }`.
- **User Scoping & Isolation**: All queries enforce `WHERE user_id = req.user.id`. Legacy records are gracefully preserved under `'default_user'`. Cross-user data leakage is prevented at both the database query layer and the vector metadata filter.

## 4. RAG Design and Purpose
- **On-Demand Document Retrieval**: In the original implementation, Pinecone document search was unconditionally executed for every message. In the upgraded architecture, document RAG is decoupled and invoked exclusively when the query targets knowledge base documents.
- **Decoupled PDF Ingestion**: Document indexing is removed from the server boot sequence (`server/index.js`) and isolated to a standalone administration script (`server/indexPdf.js`). This eliminates server startup crashes when vector services are unreachable.

## 5. Date and Timezone Handling
- **Deterministic Resolution**: Never delegates date arithmetic to LLM prompt completions.
- **Precedence Hierarchy**:
  1. Specific calendar dates (`"3 November"`, `"2026-11-03"`) with year ambiguity resolution (past occurrence assumed if unspecified date is in the future).
  2. Relative weekdays (`"Last Tuesday"`, `"On Monday"`).
  3. Window intervals (`"two weeks ago"`, `"last month"`, `"earlier this year"`).
  4. Relative day keywords (`"yesterday"`, `"today"`).
- **Timezone Conversion**: Uses `Intl.DateTimeFormat` with the client's `x-timezone` header (or UTC default) to calculate local day bounds, then translates them to UTC ISO strings for PostgreSQL queries.

## 6. Web Search and Historical Comparison Workflow
- **Search Sanitization & Deduplication**: Canonicalizes URLs by stripping tracking parameters (`utm_*`), deduplicates content, and neutralizes prompt-injection keywords (`[IGNORE PREVIOUS INSTRUCTIONS]`) before passing search data to the LLM.
- **Structured Verification Contract**: When verifying past claims against current search findings, the engine enforces:
  - Plan model preservation: Prevents false "price changes" when contrasting annual vs. monthly pricing, per-seat vs. flat rates, or different tiers.
  - Granular change classification: `NO_CHANGE`, `PRICE_INCREASED`, `PRICE_DECREASED`, `MODEL_CHANGED`, `FEATURE_RELEASED`, `FEATURE_REMOVED`, `NOT_AVAILABLE`, `CANNOT_VERIFY`.
  - Confidence scoring and source attribution with clickable markdown links and publication dates.

## 7. Security and Scalability Decisions
- **Zero Frontend Secret Exposure**: All API keys (`GROQ_API_KEY`, `TAVILY_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `PINECONE_API_KEY`) reside exclusively in server-side environment variables.
- **Sliding-Window Rate Limiting**: In-memory rate limiting throttles excessive requests (60 req/min) per user/IP.
- **Payload & UUID Sanitization**: Prevents oversized queries (>8KB) and enforces RFC 4122 UUID validation.
- **Prompt Injection Defense**: External search results are clearly demarcated as untrusted external data within triple quotes, preventing instruction hijacking.

## 8. Alternatives Considered and Rejected
1. *Exposing Database & Memory as Agent Tools*: Rejected. Letting the LLM dynamically call SQL or internal memory tools increases latency, token consumption, and creates opportunities for prompt injection to extract unauthorized conversation histories. Internal deterministic pipelines are faster and more secure.
2. *Migrating to TypeScript*: Rejected per project constraint to preserve JavaScript ESM maintainability and existing file interoperability.
3. *Redis Cache / Microservices*: Rejected. A clean modular monolith with PostgreSQL indexing and in-memory rate limiting delivers sub-second overhead without introducing distributed systems failure modes.

## 9. Next Steps / Potential Future Improvements
- **Server-Sent Events (SSE) Streaming**: Stream token chunks alongside progress events (`"Retrieving past context..."`, `"Searching Tavily..."`) to improve perceived latency on complex multi-hop comparisons.
- **Automated Memory Summarization**: Background worker to summarize older multi-turn conversations into compressed semantic profiles per user.
- **Direct Supabase RLS Policies**: Enable Supabase Row Level Security directly via authenticated database roles if user tokens are consistently signed by Supabase Auth in production.
