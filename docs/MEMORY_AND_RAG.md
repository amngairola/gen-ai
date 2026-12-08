# Memory, Date Intelligence & RAG

## 1. Deterministic Date & Timezone Resolution ([server/utils/dateResolver.js](../server/utils/dateResolver.js))
Dates are never computed by the LLM. `resolveDateReference(query, { timeZone, now })` resolves temporal phrases deterministically:
1. **Explicit Calendar Dates:** `"3 November"`, `"3rd of November"`, `"2026-11-03"` (validates calendar days so invalid dates like `2026-02-30` return `null`; assumes past occurrence on yearless future dates).
2. **Relative Weekdays:** `"this Tuesday"` vs. `"previous Tuesday"` vs. `"last Tuesday"` / `"on Monday"`, computed strictly in the caller's `timeZone` via `Intl.DateTimeFormat`.
3. **Intervals & Relative Days:** `"two weeks ago"`, `"N days ago"`, `"last month"`, `"earlier this year"`, `"yesterday"`, `"today"`.
4. **Ambiguity Detection:** Bare month references (`"in November"`) return `{ resolved: false, ambiguous: true, clarification }` so the assistant asks for an exact day rather than guessing.
5. **UTC Day Boundaries:** `getUTCDayBounds` calculates exact millisecond offsets (handling half-hour offsets like IST `+05:30` and DST shifts like `America/New_York` EDT/EST) to output exact UTC `startISO`–`endISO` ranges for PostgreSQL.

## 2. Conversation Memory ([server/memory/conversationMemory.js](../server/memory/conversationMemory.js))
- **Async Indexing:** User and assistant messages are persisted to Supabase first, then asynchronously embedded (`gemini-embedding-001`, 768D) and upserted to Pinecone namespace `"conversation-memory"` with `{ user_id, conversation_id, message_id, role, content, created_at }`.
- **Deduplication & Failure Tracking:** `recentlyIndexed` avoids redundant computations; failures record `vector_indexed: false` in `messages.metadata` via a non-destructive merge.
- **Hybrid Retrieval (`retrieveHistoricalMemory`):**
  1. Exact date-range query in Supabase (`getMessagesByDateRange`, scoped to `user_id`).
  2. Keyword extraction + PostgreSQL `ilike` fallback (`searchMessagesByKeywords`).
  3. Pinecone `"conversation-memory"` query filtered by `{ user_id: { $eq: userId } }`, cross-checked against `supabaseService.filterActiveMessageIds(matchIds, userId)` to block stale vectors from deleted conversations.

## 3. Document RAG & UBSE Paper RAG
- **Generic Document RAG ([server/rag/documentService.js](../server/rag/documentService.js)):** Queries the default Pinecone namespace using `similaritySearchWithScore`, drops chunks with cosine similarity `< 0.3`, deduplicates content, and attaches filename/page source attribution. Ingestion runs via CLI (`server/indexPdf.js`), never on server startup.
- **UBSE Past-Paper RAG ([server/rag/ubsePaperService.js](../server/rag/ubsePaperService.js)):** Queries isolated namespace `ubse_papers` using Pinecone Inference (`llama-text-embed-v2`, 768D) filtered by `{ board: "UBSE", classLevel, subjectKey }`. Ingestion is controlled via `server/scripts/ingest-ubse-papers.js` (`--ingest` optional after estimate).
