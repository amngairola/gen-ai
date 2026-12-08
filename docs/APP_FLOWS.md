# Application Flows

## 1. Guest-First Opening & Ephemeral Chat
1. User opens Pragya AI and immediately sees the redesigned homepage ([WelcomeScreen.jsx](../clint/src/components/WelcomeScreen.jsx)) with no login wall and no history API request.
2. Sending a query calls `POST /api/agent/invoke` with `x-auth-mode: ephemeral`, `x-timezone`, and up to 10 recent in-memory turns (`clientHistory`).
3. [authenticateInvoke](../server/middleware/auth.js) marks the request `isEphemeral: true`; [agentController.js](../server/controllers/agentController.js) executes `runPragyaAgent` without reading or writing Supabase or Pinecone memory.

## 2. Guest Mode & Google Sign-In
1. **Use as Guest:** Top-right action invokes `authClient.auth.signInAnonymously()`, establishing an isolated anonymous `user.id` that survives refreshes.
2. **Continue with Google:**
   - From Guest mode: calls `linkIdentity({ provider: "google" })` to preserve guest conversations under the same `user.id`.
   - From Unauthenticated mode: calls `signInWithOAuth({ provider: "google" })`.
3. OAuth callback parameters (`?code=` / `#access_token=`) are cleaned from the URL, and `GET /api/agent/conversations` loads only that user's saved conversations (deduplicated via `lastFetchedSessionKeyRef`).
4. **Sign Out:** Clears session and chat state and returns to the unauthenticated chat homepage.

## 3. Web Search & Historical Verification
1. For `CURRENT_INFO`, Groq receives `webSearch` (`tool_choice: "auto"`), queries Tavily, deduplicates/sanitizes snippets, and returns grounded answers with clickable source links.
2. For `HISTORICAL_RETRIEVAL`, `conversationMemory.retrieveHistoricalMemory` queries date bounds (`dateResolver.js`), keywords, and Pinecone `"conversation-memory"` (verified against active Supabase IDs).
3. For `HISTORICAL_VERIFICATION`, the orchestrator retrieves past history first, calls Tavily via `webSearch`, then injects [comparisonService.js](../server/services/comparisonService.js) rules (`buildComparisonPrompt`) to compare old vs. current pricing/features while preserving plan/billing context.

## 4. Document RAG, Question Images & UBSE Papers
1. **Question Image:** `ChatInput.jsx` encodes JPG/PNG/WebP (`<= 6 MB`); `imageQuestionService.js` transcribes text via Gemini Vision (`gemini-2.5-flash`). Raw image bytes are not persisted.
2. **Document RAG:** Triggered for document/PDF queries (`DOCUMENT_RAG`); `documentService.js` filters chunks below cosine similarity `0.3` and returns filename/page source attribution.
3. **UBSE Previous Papers:** Triggered for Class 10/12 academic queries (`UBSE_STUDENT_RAG`); `ubsePaperService.js` embeds with Pinecone Inference (`llama-text-embed-v2`) and queries namespace `ubse_papers` with class/subject filters.
