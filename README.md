# Pragya AI

Pragya AI is a full-stack conversational AI agent built with **React 19**, **Express 5**, **Groq**, **Tavily**, **Supabase**, **Google Gemini**, and **Pinecone**. It offers a guest-first chat experience where visitors can try the AI immediately, optionally switch to **Guest mode** or **Continue with Google**, search the live web, recall and verify past conversations across dates and timezones, query indexed documents, upload question photos, and study with Uttarakhand Board (UBSE) Class 10/12 support.

---

## Key Features

- **Guest-First Experience**: Opens directly to the chat workspace with zero forced login wall. Unauthenticated visitors run in stateless ephemeral mode; users can switch to **Guest mode** or **Continue with Google** anytime from the top-right header.
- **Google OAuth & Guest Account Linking**: Supports Supabase Anonymous Sign-Ins for guest sessions and upgrades guest identities to Google OAuth via `linkIdentity` without losing guest conversations.
- **Long-Term Conversation Memory & Date Intelligence**: Retrieves past discussions across conversations using deterministic timezone-aware date/DST bounds (`dateResolver.js`), PostgreSQL keyword search, and user-scoped Pinecone vector similarity with stale-vector filtering.
- **Live Web Search & Prompt-Injection Defense**: Exposes `webSearch` (Tavily) as the sole external LLM tool with URL canonicalization, deduplication, transient retry, 10s timeouts, and injection sanitization.
- **Historical vs. Current Verification**: Compares previously discussed facts/pricing against current web findings (`comparisonService.js`), preserving billing terms (monthly/annual, per-seat/flat, tier, currency) and reporting missing baselines honestly.
- **On-Demand Document RAG & Automated UBSE PYQ Pipeline**: Retrieves relevant chunks (`similaritySearchWithScore >= 0.3`) from Pinecone with source/page attribution; discovers, acquires, converts HTML-to-PDF, extracts/OCRs (Gemini Vision fallback), question-chunks, embeds (`gemini-embedding-001` 768D), and queries UBSE Class 10/12 previous-year question papers in the isolated `ubse_papers` namespace; and transcribes uploaded question photos via Gemini Vision.

---

## Screenshots

> *Screenshots placeholder — add UI captures of the Guest-First Chat Homepage, Top-Right Auth Controls, and Historical Verification Response with Sources below before publishing.*
>
> - `docs/assets/homepage.png` *(placeholder)*
> - `docs/assets/web-verification.png` *(placeholder)*

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, Vite 8, Tailwind CSS v4, `react-markdown`, `remark-gfm`, `lucide-react`, `@supabase/supabase-js` |
| **Backend** | Node.js (ESM), Express 5, CORS, custom rate limiter & structured logger |
| **LLM & Web Search** | Groq SDK (`openai/gpt-oss-120b` default), Tavily (`@tavily/core`) |
| **Database & Auth** | Supabase PostgreSQL (with RLS) + Supabase Auth (Anonymous & Google OAuth JWTs) |
| **Embeddings & Vector DB** | Google Gemini (`gemini-embedding-001` 768D & `gemini-2.5-flash` Vision / PDF OCR), Pinecone (`rag-documents-v2`) |
| **Testing & Tooling** | Node.js native test runner (`node --test`), ESLint, Vite build |

---

## Architecture Overview

```text
React 19 SPA (clint/)
  ├── Immediate chat UI (Ephemeral trial / Guest / Google Auth)
  └── Sends x-timezone + Bearer JWT (or x-auth-mode: ephemeral)
          │
          ▼
Express 5 API (server/)
  ├── Auth & Security (JWT validation, CORS allowlist, 60 req/min limiter, input bounds)
  ├── Agent Orchestrator (Intent classifier + single external tool: webSearch)
  │     ├── Internal Memory (Date resolver + Supabase + Pinecone conversation-memory)
  │     ├── Internal Document RAG (Pinecone default namespace, score >= 0.3)
  │     ├── Internal UBSE RAG (Pinecone ubse_papers namespace)
  │     └── Comparison Engine (Billing-model & baseline verification rules)
  └── Persistence (Supabase conversations & messages with user_id + RLS)
```

For full architectural details, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/AI_PIPELINE.md](docs/AI_PIPELINE.md).

---

## Project Structure

```text
.
├── clint/                               # React 19 + Vite frontend
│   ├── public/favicon.svg
│   ├── src/
│   │   ├── components/                  # ChatInput, ChatWindow, Header, Message, Sidebar, WelcomeScreen
│   │   ├── App.jsx                      # Auth lifecycle, guest/Google state, chat controller
│   │   ├── agentService.js              # Fetch client (Bearer / ephemeral mode + x-timezone)
│   │   └── authClient.js                # Supabase browser auth client
│   ├── .env.example
│   ├── package.json
│   └── vite.config.js
├── server/                              # Express 5 backend
│   ├── agents/orchestrator.js           # Intent classification & Groq tool-calling loop
│   ├── config/                          # supabase.js, pineconeClient.js, vectorStore.js
│   ├── controllers/agentController.js   # /invoke, /conversations, /messages handlers
│   ├── database/
│   │   ├── migrations/001_upgrade_pragya_schema.sql
│   │   └── supabaseService.js
│   ├── memory/conversationMemory.js     # Chronological, keyword & vector memory retrieval
│   ├── middleware/                      # auth.js, security.js, errorHandler.js
│   ├── rag/                             # documentService.js, ubsePaperService.js, pyq/* pipeline, embeddingModel.js, imageQuestionService.js, prepare.js
│   ├── routes/agentRoute.js
│   ├── scripts/                         # build.js (syntax check), ingest-ubse-papers.js
│   ├── services/comparisonService.js    # Historical vs. current verification rules
│   ├── tools/tavilySearch.js            # Single external web search tool
│   ├── utils/                           # dateResolver.js, logger.js
│   ├── .env.example
│   ├── index.js & app.js
│   └── package.json
├── scripts/                             # verifyLiveIntegrations.js, testRealMemoryRetrieval.js
├── tests/                               # Unit & integration tests (68 tests across 8 suites)
├── docs/                                # Detailed technical documentation
├── .env.example
├── DESIGN.md
├── devRunner.js
└── package.json
```

---

## Prerequisites

- **Node.js** (v20+ / LTS recommended; tested on Node.js v22.17.0) and **npm**
- **Supabase** project (PostgreSQL + Auth)
- **Groq API key** (`https://console.groq.com`)
- **Tavily API key** (`https://tavily.com`)
- **Google Gemini API key** (`https://aistudio.google.com`) for embeddings & image question transcription
- **Pinecone** account & 768-dimensional cosine index (`rag-documents-v2`)

---

## Installation & Setup

### 1. Clone and install dependencies
```bash
git clone https://github.com/amngairola/gen-ai.git
cd gen-ai

npm install
npm --prefix server install
npm --prefix clint install
```

### 2. Configure environment variables
Copy the example templates and fill in your credentials (never commit `.env` files):

```bash
cp .env.example .env
cp server/.env.example server/.env
cp clint/.env.example clint/.env
```

- **Backend variables (`server/.env`)** — kept strictly server-side:
  - `PORT`, `NODE_ENV`, `DEBUG`, `CORS_ORIGINS`
  - `GROQ_API_KEY`, `GROQ_MODEL`
  - `TAVILY_KEY`
  - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
  - `GEMINI_API_KEY`, `GEMINI_VISION_MODEL`
  - `PINECONE_API_KEY`, `PINECONE_INDEX_HOST`
- **Frontend variables (`clint/.env`)** — browser-safe public values only:
  - `VITE_API_URL=http://localhost:2000`
  - `VITE_SUPABASE_URL=https://your-project-id.supabase.co`
  - `VITE_SUPABASE_ANON_KEY=your_supabase_anon_public_key`

See [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) for full variable descriptions.

---

## Database & Authentication Setup

### 1. Supabase Schema Migration
1. Open your Supabase Dashboard $\rightarrow$ **SQL Editor** $\rightarrow$ **New Query**.
2. Execute [server/database/migrations/001_upgrade_pragya_schema.sql](server/database/migrations/001_upgrade_pragya_schema.sql).
3. This safely adds nullable `user_id` (`TEXT`) and `metadata` (`JSONB`) columns, creates B-tree and Full-Text Search indexes, and enables Row Level Security (RLS) on `conversations` and `messages` without reassigning legacy rows. See [docs/DATABASE.md](docs/DATABASE.md).

### 2. Supabase Authentication Configuration
1. **Anonymous Sign-Ins**: Enable under **Authentication $\rightarrow$ Providers $\rightarrow$ Anonymous Sign-Ins** (required for **Use as Guest**).
2. **Google OAuth**: Enable **Google** provider with your Google Cloud OAuth Client ID and Secret, and register Supabase's callback URL in Google Cloud Console.
3. **Redirect URLs**: Under **Authentication $\rightarrow$ URL Configuration**, allow `http://localhost:5173` and your production frontend origin.
4. **Account Linking**: Keep **Manual Identity Linking** enabled so guest users upgrading via **Continue with Google** retain their guest conversations. See [docs/AUTHENTICATION.md](docs/AUTHENTICATION.md).

---

## AI Integrations & RAG Setup

- **Groq & Tavily**: Configured via `GROQ_API_KEY`, `GROQ_MODEL` (default `openai/gpt-oss-120b`), and `TAVILY_KEY`. Normal chat skips Tavily; current-info and historical-verification intents enable `webSearch`.
- **Pinecone Index Setup**: Create a 768-dimensional cosine index named `rag-documents-v2`:
  ```bash
  node --env-file=server/.env server/createIndex.js
  ```
- **Generic Document Ingestion (`server/assets/docs.pdf`)**:
  ```bash
  node --env-file=server/.env server/indexPdf.js
  ```
- **UBSE Past-Paper PYQ Pipeline (`ubse_papers` namespace)**:
  1. Supply local PDFs/HTML/TXT (`--file=`, `--files=`), direct public URLs (`--url=`), public UBSE portal discovery (`--discover`), or a reviewed `server/data/ubse-papers/manifest.json` per [server/data/ubse-papers/README.md](server/data/ubse-papers/README.md).
  2. Estimate chunks and pages first (dry run — no embedding or Pinecone writes):
     ```bash
     npm --prefix server run estimate:ubse
     # or with a direct file/URL:
     node server/scripts/ingest-ubse-papers.js --file=path/to/paper.pdf --class=10 --subject=Science --year=2025
     ```
  3. Ingest into Pinecone `ubse_papers` (`gemini-embedding-001`, 768D):
     ```bash
     npm --prefix server run ingest:ubse
     # or with flags (--reingest removes stale vectors for updated papers):
     node server/scripts/ingest-ubse-papers.js --file=path/to/paper.pdf --class=10 --subject=Science --year=2025 --ingest
     ```

See [docs/MEMORY_AND_RAG.md](docs/MEMORY_AND_RAG.md).

---

## Local Development

Start both backend (`http://localhost:2000`) and frontend (`http://localhost:5173`) together:
```bash
npm run dev
```

Or run individually:
```bash
npm run dev:server
npm run dev:client
```
*(On Windows PowerShell with script execution policies enabled, use `npm.cmd` instead of `npm`.)*

---

## Testing

```bash
# Run automated unit & integration tests (68 tests across 8 suites)
npm test

# Backend JavaScript syntax validation
npm --prefix server run check

# Frontend ESLint & Vite production build
npm --prefix clint run lint
npm --prefix clint run build
```

See [docs/TESTING.md](docs/TESTING.md) for live connectivity audit scripts and coverage details.

---

## Deployment

- **Backend (Render / Node host):** Set Root Directory to `server`, Build Command to `npm run build`, Start Command to `npm start`, `NODE_ENV=production`, and `CORS_ORIGINS` to your deployed frontend URL.
- **Frontend (Vercel / Static host):** Build from `clint/` with `npm run build` (`clint/dist`), setting `VITE_API_URL`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY`.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

---

## Known Limitations & Future Improvements

- **UBSE Corpus Ingestion Pending**: The `ubse_papers` Pinecone namespace currently holds 0 records until a reviewed `manifest.json` is assembled and ingested.
- **No UI PDF Upload Yet**: Document RAG currently queries documents indexed via CLI (`server/indexPdf.js`); UI upload supports question images (`JPG`/`PNG`/`WebP`) via Gemini Vision.
- **Future Improvements**: Server-Sent Events (SSE) response streaming, UI-based multi-document upload, and background summarization for very long multi-month histories.

---

## License

This project is licensed under the **ISC License** as declared in `package.json` and `server/package.json`.
