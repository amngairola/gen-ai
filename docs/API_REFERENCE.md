# API Reference

Base URL: `http://localhost:2000` (configurable via `VITE_API_URL`)

## Health Check

### `GET /api/health`
Returns server status and boolean presence flags for configured provider credentials (never leaks values).

**Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Pragya AI Backend is running",
  "timestamp": "2026-12-08T07:30:00.000Z",
  "services": {
    "supabase": true,
    "groq": true,
    "tavily": true,
    "gemini": true,
    "pinecone": true
  }
}
```

---

## Agent Endpoints (`/api/agent`)

### `POST /api/agent/invoke`
Invokes Pragya AI for a user query and/or uploaded question image.

- **Auth:**
  - `Authorization: Bearer <supabase_jwt>` — persisted guest or authenticated user chat.
  - `x-auth-mode: ephemeral` (or omitted token in production) — unauthenticated ephemeral trial chat (no DB/memory reads or writes).
- **Headers:** `Content-Type: application/json`, `x-timezone: Asia/Kolkata` (IANA timezone)
- **Rate Limit:** 60 requests/minute per user/IP (`X-RateLimit-*` headers returned).
- **Request Body:**
```json
{
  "query": "Explain photosynthesis",
  "conversationId": "optional-uuid-v4",
  "timeZone": "Asia/Kolkata",
  "studyContext": {
    "classLevel": "10",
    "subject": "Science",
    "stream": "",
    "language": "Auto"
  },
  "questionImage": "optional-base64-string",
  "imageMimeType": "image/jpeg",
  "clientHistory": [
    { "role": "user", "content": "Hi" }
  ]
}
```
- **Validation Limits:** `query <= 8000` chars (or `questionImage` required); `questionImage <= 6 MB` (`image/jpeg`, `image/png`, `image/webp`); `clientHistory <= 12` entries.
- **Response (`200 OK`):**
```json
{
  "success": true,
  "conversationId": "uuid-or-null-if-ephemeral",
  "ephemeral": false,
  "query": "Explain photosynthesis",
  "response": "Markdown answer...",
  "intent": "UBSE_STUDENT_RAG",
  "sources": [],
  "dateResolved": null,
  "studyContext": { "classLevel": "10", "subject": "Science", "stream": "", "language": "Auto" }
}
```
- **Errors:** `400` (validation), `401` (invalid/malformed Bearer token), `403` (conversation belongs to another user), `413` (image > 6 MB), `429` (rate limit), `503` (Supabase unreachable).

---

### `GET /api/agent/conversations`
Lists saved conversations owned by the authenticated or anonymous-guest caller, ordered by `updated_at DESC`.

- **Auth:** Required (`Authorization: Bearer <supabase_jwt>` in production; rejects `x-auth-mode: ephemeral` with `401`).
- **Response (`200 OK`):**
```json
{
  "success": true,
  "conversations": [
    {
      "id": "uuid",
      "title": "Postgres hosting pricing",
      "created_at": "2026-11-10T10:00:00.000Z",
      "updated_at": "2026-11-10T10:01:00.000Z"
    }
  ]
}
```

---

### `GET /api/agent/conversations/:conversationId/messages`
Returns chronological messages (including `metadata`) for an owned conversation.

- **Auth:** Required (`Authorization: Bearer <supabase_jwt>` in production).
- **Response (`200 OK`):**
```json
{
  "success": true,
  "conversation": { "id": "uuid", "title": "Postgres hosting pricing" },
  "messages": [
    {
      "id": "uuid",
      "role": "assistant",
      "content": "...",
      "created_at": "2026-11-10T10:00:05.000Z",
      "metadata": { "sources": [], "intent": "HISTORICAL_VERIFICATION", "dateResolved": "Last Tuesday" }
    }
  ]
}
```
- **Errors:** `401` (unauthorized), `404` (not found or owned by another user).
