const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:2000").replace(/\/+$/, "");

const request = async (endpoint, options = {}, accessToken = null) => {
  const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json",
    "x-timezone": userTimezone,
    ...(accessToken
      ? { Authorization: `Bearer ${accessToken}` }
      : { "x-auth-mode": "ephemeral" }),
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

// Send message to Pragya (persisted when accessToken is present, ephemeral otherwise)
export const invokeAgent = async (
  query,
  conversationId = null,
  accessToken = null,
  studyContext = {},
  clientHistory = []
) => {
  const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const { image, imageMimeType, ...studyProfile } = studyContext;
  return request("/api/agent/invoke", {
    method: "POST",
    body: JSON.stringify({
      query,
      conversationId: accessToken ? conversationId : null,
      timeZone: userTimezone,
      studyContext: studyProfile,
      questionImage: image || undefined,
      imageMimeType: imageMimeType || undefined,
      clientHistory: !accessToken ? clientHistory : undefined,
    }),
  }, accessToken);
};

// Fetch all previous conversations (requires authenticated/guest session token)
export const getConversations = async (accessToken) => {
  if (!accessToken) {
    throw new Error("Authentication is required to load conversation history.");
  }
  return request("/api/agent/conversations", {}, accessToken);
};

// Fetch messages of selected conversation (requires authenticated/guest session token)
export const getConversationMessages = async (conversationId, accessToken) => {
  if (!accessToken) {
    throw new Error("Authentication is required to load conversation messages.");
  }
  return request(
    `/api/agent/conversations/${encodeURIComponent(conversationId)}/messages`,
    {},
    accessToken
  );
};
