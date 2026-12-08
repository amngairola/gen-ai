import { useState, useEffect, useCallback, useRef } from "react";

import Sidebar from "./components/Sidebar.jsx";
import ChatWindow from "./components/ChatWindow.jsx";
import Header from "./components/Header.jsx";
import {
  invokeAgent,
  getConversations,
  getConversationMessages,
} from "./agentService.js";
import { authClient, authConfigured } from "./authClient.js";
import "./App.css";

const DEFAULT_BOARD = {
  classLevel: "10",
  subject: "",
  stream: "",
  language: "Auto",
};

function cleanOAuthParamsFromUrl() {
  if (typeof window === "undefined") return;
  const hasAuthHash = /access_token=|refresh_token=|error_description=/.test(window.location.hash || "");
  const hasAuthCode = new URLSearchParams(window.location.search).has("code");
  if (hasAuthHash || hasAuthCode) {
    window.history.replaceState({}, document.title, window.location.pathname);
  }
}

export default function App() {
  const [messages, setMessages] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 900);
  const [session, setSession] = useState(null);
  const [localGuestMode, setLocalGuestMode] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [boardContext, setBoardContext] = useState(DEFAULT_BOARD);
  const lastFetchedSessionKeyRef = useRef(null);

  const accessToken = session?.access_token || null;
  const user = session?.user || null;
  const isGuest = Boolean(user?.is_anonymous) || (!user && localGuestMode);
  const isAuthenticatedUser = Boolean(user && !user.is_anonymous);
  const profile = user?.user_metadata || {};
  const userName = isGuest
    ? "Guest"
    : isAuthenticatedUser
      ? profile.full_name || profile.name || user?.email?.split("@")[0] || "User"
      : "Visitor";

  // Single auth listener: restores existing session (guest or Google) without blocking UI or forcing login
  useEffect(() => {
    if (!authClient) return undefined;

    let active = true;
    const { data: { subscription } } = authClient.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      if (nextSession?.user) {
        setLocalGuestMode(false);
      }
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        cleanOAuthParamsFromUrl();
      }
      setAuthError("");
    });

    const restoreExistingSession = async () => {
      try {
        const { data, error } = await authClient.auth.getSession();
        if (error) throw error;
        if (!active) return;
        if (data.session) {
          setSession(data.session);
          cleanOAuthParamsFromUrl();
        }
      } catch (error) {
        if (!active) return;
        setAuthError(error.message || "Unable to restore session.");
      }
    };

    restoreExistingSession();
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const loadConversations = useCallback(async ({ force = false } = {}) => {
    // Unauthenticated users never trigger history API calls
    if (!accessToken || !user) {
      setConversations([]);
      setHistoryError("");
      lastFetchedSessionKeyRef.current = null;
      return;
    }

    const sessionKey = `${user.id}:${accessToken.slice(-12)}`;
    if (!force && lastFetchedSessionKeyRef.current === sessionKey) {
      return;
    }
    lastFetchedSessionKeyRef.current = sessionKey;

    try {
      setHistoryError("");
      const result = await getConversations(accessToken);
      setConversations(result.conversations || []);
    } catch (error) {
      // Allow retry on failure
      lastFetchedSessionKeyRef.current = null;
      setHistoryError(error.message || "Unable to load saved chats.");
    }
  }, [accessToken, user]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  const useAsGuest = async () => {
    if (authBusy) return;
    setAuthError("");
    setHistoryError("");

    if (!authClient) {
      setLocalGuestMode(true);
      return;
    }

    if (session?.user?.is_anonymous) return;

    setAuthBusy(true);
    try {
      const { data, error } = await authClient.auth.signInAnonymously();
      if (error) throw error;
      setSession(data.session);
      setLocalGuestMode(false);
    } catch (error) {
      setAuthError(
        error.message || "Guest access could not start. Enable Anonymous Sign-Ins in Supabase Auth."
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const signIn = async () => {
    if (!authClient) {
      setAuthError("Google sign-in is not configured for this deployment.");
      return;
    }

    setAuthError("");
    const options = { redirectTo: window.location.origin };
    const result = session?.user?.is_anonymous
      ? await authClient.auth.linkIdentity({ provider: "google", options })
      : await authClient.auth.signInWithOAuth({ provider: "google", options });

    if (result.error) setAuthError(result.error.message);
  };

  const signOut = async () => {
    setAuthError("");
    setHistoryError("");
    lastFetchedSessionKeyRef.current = null;

    if (authClient && session) {
      const { error } = await authClient.auth.signOut();
      if (error) {
        setAuthError(error.message);
        return;
      }
    }

    setSession(null);
    setLocalGuestMode(false);
    setMessages([]);
    setConversations([]);
    setConversationId(null);
  };

  const selectConversation = async (id) => {
    if (loading || loadingHistory || id === conversationId || !accessToken) return;
    setLoadingHistory(true);
    setHistoryError("");
    try {
      const result = await getConversationMessages(id, accessToken);
      setConversationId(id);
      setMessages(result.messages || []);
      const lastStudyContext = [...(result.messages || [])].reverse()
        .find((message) => message.metadata?.studyContext)?.metadata?.studyContext;
      if (lastStudyContext) setBoardContext({ ...DEFAULT_BOARD, ...lastStudyContext });
    } catch (error) {
      setHistoryError(error.message || "Unable to load this conversation.");
    } finally {
      setLoadingHistory(false);
    }
  };

  const sendMessage = async (text, attachment = null) => {
    const query = text?.trim() || "";
    if ((!query && !attachment) || loading || loadingHistory) return;

    const visibleText = query || "Please solve the question in this image.";
    const clientHistorySnapshot = !accessToken
      ? messages
          .filter((m) => (m.role === "user" || m.role === "assistant") && !m.error && typeof m.content === "string")
          .slice(-10)
          .map((m) => ({ role: m.role, content: m.content }))
      : [];

    const userMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: visibleText,
      image: attachment?.preview || null,
      boardContext,
    };
    setMessages((prev) => [...prev, userMessage]);
    setLoading(true);

    try {
      const result = await invokeAgent(
        query || visibleText,
        conversationId,
        accessToken,
        {
          ...boardContext,
          image: attachment?.base64 || null,
          imageMimeType: attachment?.mimeType || null,
        },
        clientHistorySnapshot
      );
      if (!result.success) throw new Error(result.message || "Agent request failed");

      if (result.conversationId) {
        setConversationId(result.conversationId);
      }
      setMessages((prev) => [...prev, {
        id: crypto.randomUUID(),
        role: "assistant",
        content: result.response || "No response received.",
        sources: result.sources || [],
        intent: result.intent,
        dateResolved: result.dateResolved,
        boardContext,
      }]);

      if (accessToken && !result.ephemeral) {
        await loadConversations({ force: true });
      }
    } catch (error) {
      setMessages((prev) => [...prev, {
        id: crypto.randomUUID(),
        role: "assistant",
        content: `I couldn't complete that request: ${error.message}`,
        error: true,
      }]);
    } finally {
      setLoading(false);
    }
  };

  const newChat = () => {
    if (loading || loadingHistory) return;
    setMessages([]);
    setConversationId(null);
    setHistoryError("");
  };

  return (
    <div className="app-shell">
      {sidebarOpen && <button aria-label="Close menu" className="sidebar-scrim" onClick={() => setSidebarOpen(false)} />}
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onNewChat={newChat}
        chatHistory={conversations}
        activeChatId={conversationId}
        onSelectChat={selectConversation}
        userName={userName}
        isGuest={isGuest}
        isAuthenticated={isAuthenticatedUser}
        onSignIn={signIn}
      />
      <main className="main-panel">
        <Header
          onToggleSidebar={() => setSidebarOpen((open) => !open)}
          user={user}
          userName={userName}
          isGuest={isGuest}
          authEnabled={authConfigured}
          authBusy={authBusy}
          onUseAsGuest={useAsGuest}
          onSignIn={signIn}
          onSignOut={signOut}
        />
        {(authError || historyError) && (
          <div className="status-strip" role="status">
            <span>{authError || `Saved chats are unavailable: ${historyError}`}</span>
            {historyError && accessToken && (
              <button onClick={() => loadConversations({ force: true })}>Retry</button>
            )}
          </div>
        )}
        <ChatWindow
          messages={messages}
          loading={loading}
          loadingHistory={loadingHistory}
          onSend={sendMessage}
          boardContext={boardContext}
          setBoardContext={setBoardContext}
        />
      </main>
    </div>
  );
}
