# AI Pipeline & Orchestration

All LLM reasoning and tool execution are coordinated inside [server/agents/orchestrator.js](../server/agents/orchestrator.js) using the **Groq SDK** (`GROQ_MODEL`, default `openai/gpt-oss-120b`).

## 1. Intent Classification (`classifyIntent`)

Queries are classified deterministically before calling Groq to avoid unnecessary tool calls and external API latency:

| Intent | Trigger Signals | Internal Context Loaded | `webSearch` Tool |
|---|---|---|---|
| `NORMAL` | General reasoning, coding, greetings (including default `classLevel: "10"` when non-academic) | Active conversation recent 20 messages | Disabled (`"none"`) |
| `HISTORICAL_RETRIEVAL` | Date phrases, `"what did I ask"`, `"we discussed"`, `"last month"`, etc. | `conversationMemory` (date/keyword/vector) | Disabled (`"none"`) |
| `HISTORICAL_VERIFICATION` | Historical signals + `"still accurate"`, `"pricing changed"`, `"any updates"`, `"today"`, etc. | `conversationMemory` + `comparisonService` | Enabled (`"auto"`) |
| `CURRENT_INFO` | `"current"`, `"latest"`, `"today"`, `"weather"`, `"latest pricing"`, `"changelog"` | Active history only | Enabled (`"auto"`) |
| `DOCUMENT_RAG` | `"document"`, `"pdf"`, `"file"`, `"uploaded"`, `"manual"`, `"policy"` | `retrieveDocumentContext` (`score >= 0.3`) | Disabled (`"none"`) |
| `UBSE_STUDENT_RAG` | Class `10`/`12` with selected subject/academic signals, or explicit PYQ/previous-year/board-paper/section/year queries | `retrieveUbsePaperContext` (`ubse_papers`, with year/range/section/language filters) | Disabled (`"none"`) |

## 2. Single External Tool Restriction (`webSearch`)
- Only **one** external tool (`webSearch`, implemented in [server/tools/tavilySearch.js](../server/tools/tavilySearch.js)) is exposed to Groq.
- Conversation memory, date filtering, document RAG, and UBSE paper RAG run exclusively as internal backend steps prior to inference.
- `executeWebSearch` caps queries at 3 per call, enforces a 10-second timeout with 1 transient retry, strips tracking params (`utm_*`, `fbclid`, `gclid`), deduplicates canonical URLs, and neutralizes prompt-injection tokens inside triple-quoted untrusted blocks.

## 3. Historical vs. Current Comparison (`comparisonService.js`)
When `intent === "HISTORICAL_VERIFICATION"` and web evidence returns, `orchestrator.js` invokes `buildComparisonPrompt` ([server/services/comparisonService.js](../server/services/comparisonService.js)) to enforce:
- Billing context preservation (monthly vs. annual, per-seat vs. flat rate, tier, currency).
- Explicit missing-baseline honesty (`"Not previously discussed"` when no history matches).
- Structured 5-part synthesis with clickable source links and dates.

## 4. Loop & Timeout Guardrails
- Dynamic runtime clock and caller `timeZone` are injected via `getRuntimeSystemPrompt(timeZone, now, studyContext)` on every request.
- Groq calls have a 30-second timeout (`callGroqWithTimeout`).
- Execution is bounded to `MAX_ITERATIONS = 4`. If all 4 turns invoke tools without final text, a final `tool_choice: "none"` synthesis call runs to prevent empty-response errors.
