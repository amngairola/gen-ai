const API_URL = import.meta.env.VITE_API_URL || "http://localhost:2000";

const request = async (endpoint, options = {}, accessToken = null) => {
  const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json",
    "x-timezone": userTimezone,
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...(options.headers || {}),
  };

  let response;
  try {
    response = await fetch(`${API_URL}${endpoint}`, {
      ...options,
      headers,
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(`Cannot reach the Pragya API at ${API_URL}. Check that the backend is running.`, { cause: error });
    }
    throw error;
  }

  const raw = await response.text();

  let data;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    throw new Error("Invalid response received from backend");
  }

  if (!response.ok) {
    throw new Error(data?.message || `Request failed with status ${response.status}`);
  }

  return data;
};

// Send message to Pragya
export const invokeAgent = async (query, conversationId = null, accessToken = null) => {
  const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  return request("/api/agent/invoke", {
    method: "POST",
    body: JSON.stringify({
      query,
      conversationId,
      timeZone: userTimezone,
    }),
  }, accessToken);
};

// Fetch all previous conversations
export const getConversations = async (accessToken = null) => {
  return request("/api/agent/conversations", {}, accessToken);
};

// Fetch messages of selected conversation
export const getConversationMessages = async (conversationId, accessToken = null) => {
  return request(
    `/api/agent/conversations/${encodeURIComponent(conversationId)}/messages`,
    {},
    accessToken
  );
};
