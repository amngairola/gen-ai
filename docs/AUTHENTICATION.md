# Authentication & Session Architecture

Pragya AI implements a **guest-first, zero-friction entry model** backed by Supabase Auth without blocking unauthenticated visitors behind a login gate.

## Authentication Modes

### 1. Unauthenticated Visitor (Ephemeral Trial Mode)
- **Trigger:** Default state on initial page load (`session === null`).
- **Frontend behavior (`clint/src/App.jsx`, `agentService.js`):**
  - Renders the main chat workspace immediately without calling `authClient.auth.signInAnonymously()` or `GET /api/agent/conversations`.
  - Requests to `POST /api/agent/invoke` omit `Authorization` and include `x-auth-mode: ephemeral` plus up to 10 recent in-memory turns (`clientHistory`).
- **Backend behavior (`server/middleware/auth.js`):**
  - `authenticateInvoke` sets `req.user = { id: null, isEphemeral: true, authMethod: "ephemeral" }`.
  - `agentController.invokeAgent` runs `runPragyaAgent` without reading or writing Supabase `conversations`/`messages` or Pinecone `conversation-memory`.
  - `authenticate` on `GET /api/agent/conversations*` rejects `x-auth-mode: ephemeral` with HTTP `401`.

### 2. Guest Mode ("Use as Guest")
- **Trigger:** Clicking **Use as Guest** in the top-right header (`Header.jsx`).
- **Flow:**
  - Calls `authClient.auth.signInAnonymously()` (falls back to local client guest state if Supabase Auth is not configured).
  - Receives a valid Supabase anonymous JWT (`user.is_anonymous === true`, unique UUID `user.id`).
  - Session persists across page refreshes via `authClient.auth.getSession()`.
  - Conversations and memory are strictly isolated to the guest's `user.id` and never expose any other user's data.

### 3. Authenticated User ("Continue with Google")
- **Trigger:** Clicking **Continue with Google** in the top-right header or guest account menu.
- **Account Linking & OAuth:**
  - From an active anonymous guest session (`session?.user?.is_anonymous`), `App.jsx` calls `authClient.auth.linkIdentity({ provider: "google", options })` so the guest's `user.id` and conversations are preserved without creating duplicate accounts.
  - From an unauthenticated session, `App.jsx` calls `authClient.auth.signInWithOAuth({ provider: "google", options })`.
- **Callback & URL Cleanup:**
  - `authClient` (`detectSessionInUrl: true`) processes the OAuth redirect callback, and `cleanOAuthParamsFromUrl()` strips `?code=` and `#access_token=` fragments from `window.location` via `window.history.replaceState`.
- **History Deduplication:**
  - `App.jsx` tracks `lastFetchedSessionKeyRef` so repeated `onAuthStateChange` events do not issue duplicate `GET /api/agent/conversations` calls.

### 4. Sign Out
- Calls `authClient.auth.signOut()`, clears local `messages`, `conversations`, and `conversationId`, and returns directly to the unauthenticated chat homepage without forcing re-login.
