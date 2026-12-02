import { useState, useEffect, useCallback } from "react";

import Sidebar from "./components/Sidebar.jsx";
import ChatWindow from "./components/ChatWindow.jsx";
import Header from "./components/Header.jsx";

import {
  invokeAgent,
  getConversations,
  getConversationMessages,
} from "./agentService.js";
import { authClient, authConfigured, authConfigurationIncomplete } from "./authClient.js";

import "./App.css";

export default function App() {
  const [messages, setMessages] = useState([]);
  const [conversations, setConversations] = useState([]);

  const [conversationId, setConversationId] = useState(null);

  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(!authConfigured);
  const [authError, setAuthError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const accessToken = session?.access_token || null;
  const user = session?.user || null;
  const profile = user?.user_metadata || {};
  const userName = profile.full_name || profile.name || user?.email?.split("@")[0] || "Local user";

  useEffect(() => {
    if (!authClient) return undefined;

    let active = true;
    const { data: { subscription } } = authClient.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setAuthReady(true);
      setAuthError("");
    });

    authClient.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setAuthError(error.message);
      setSession(data.session);
      setAuthReady(true);
    }).catch((error) => {
      if (!active) return;
      setAuthError(error.message || "Unable to restore your sign-in session.");
      setAuthReady(true);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // Load conversations from database
  const loadConversations = useCallback(async () => {
    try {
      setHistoryError("");
      const result = await getConversations(accessToken);
      setConversations(result.conversations || []);
    } catch (error) {
      console.error("Failed to load conversations:", error);
      setHistoryError(error.message || "Unable to load saved chats.");
    }
  }, [accessToken]);

  // Load only the signed-in user's history (or the local development user's history).
  useEffect(() => {
    if (!authReady) return;
    if (authConfigured && !accessToken) {
      setConversations([]);
      return;
    }
    loadConversations();
  }, [authReady, accessToken, loadConversations]);

  const signIn = async () => {
    if (!authClient) return;
    setAuthError("");
    const { error } = await authClient.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) setAuthError(error.message);
  };

  const signOut = async () => {
    if (!authClient) return;
    const { error } = await authClient.auth.signOut();
    if (error) setAuthError(error.message);
    else {
      setMessages([]);
      setConversationId(null);
    }
  };

  // Select and load an existing conversation
  const selectConversation = async (id) => {
    if (loading || loadingHistory) return;
    if (id === conversationId) return;

    setLoadingHistory(true);

    try {
      const result = await getConversationMessages(id, accessToken);
      setConversationId(id);
      setMessages(result.messages || []);
    } catch (error) {
      console.error("Failed to load chat:", error);
    } finally {
      setLoadingHistory(false);
    }
  };

  // Send message to Pragya
  const sendMessage = async (text) => {
    const query = text?.trim();

    if (!query || loading || loadingHistory) return;

    const userMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: query,
    };

    setMessages((prev) => [...prev, userMessage]);
    setLoading(true);

    try {
      const result = await invokeAgent(query, conversationId, accessToken);

      if (!result.success) {
        throw new Error(result.message || "Agent request failed");
      }

      // Save conversation ID for subsequent messages
      setConversationId(result.conversationId);

      const assistantMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: result.response || "No response received.",
        sources: result.sources || [],
        intent: result.intent,
        dateResolved: result.dateResolved,
      };

      setMessages((prev) => [...prev, assistantMessage]);

      // Refresh Sidebar history
      await loadConversations();
    } catch (error) {
      console.error("Chat error:", error);

      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: `Error: ${error.message}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  // Start a fresh conversation
  const newChat = () => {
    if (loading || loadingHistory) return;

    setMessages([]);
    setConversationId(null);
  };

  if (authConfigured && !authReady) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#212121] text-sm text-gray-300">
        Restoring your sign-in session…
      </div>
    );
  }

  if (authConfigured && !session) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#212121] px-4 text-white">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#171717] p-8 text-center shadow-xl">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-white text-2xl font-bold text-black">P</div>
          <h1 className="text-xl font-semibold">Sign in to Pragya AI</h1>
          <p className="mt-2 text-sm text-gray-400">Use your Google account to access your saved conversations.</p>
          {authError && <p role="alert" className="mt-4 rounded-lg bg-red-950/60 p-3 text-sm text-red-200">{authError}</p>}
          <button onClick={signIn} className="mt-6 w-full rounded-lg bg-white px-4 py-3 text-sm font-semibold text-black hover:bg-gray-200">
            Continue with Google
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[#212121] text-white">
      {sidebarOpen && (
        <Sidebar
          onNewChat={newChat}
          chatHistory={conversations}
          activeChatId={conversationId}
          onSelectChat={selectConversation}
          userName={userName}
        />
      )}

      <main className="flex min-w-0 flex-1 flex-col">
        <Header
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
          user={user}
          authEnabled={authConfigured}
          onSignIn={signIn}
          onSignOut={signOut}
        />
        {!authConfigured && (
          <div className="border-b border-white/10 bg-white/5 px-4 py-2 text-xs text-gray-400">
            Google sign-in is not configured. Local development identity is active; add both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable Google accounts.
          </div>
        )}
        {authConfigurationIncomplete && (
          <div role="alert" className="border-b border-red-700/50 bg-red-950/50 px-4 py-2 text-sm text-red-200">
            Configure both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable sign-in.
          </div>
        )}
        {historyError && (
          <div role="alert" className="border-b border-amber-700/50 bg-amber-950/50 px-4 py-2 text-sm text-amber-200">
            Saved chats are unavailable: {historyError}
          </div>
        )}
        <ChatWindow
          messages={messages}
          loading={loading}
          loadingHistory={loadingHistory}
          onSend={sendMessage}
        />
      </main>
    </div>
  );
}
