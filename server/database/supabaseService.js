import supabase from "../config/supabase.js";
import { logger } from "../utils/logger.js";

// Cache flag once user_id column is confirmed active in PostgreSQL.
// When false, re-check on future requests so applying the migration takes effect without restart.
let hasUserIdColumn = null;

function normalizeSupabaseError(error) {
  if (/fetch failed/i.test(error?.message || "")) {
    const wrapped = new Error(
      "Supabase could not be reached. Check server/.env SUPABASE_URL and confirm the project hostname resolves from this machine."
    );
    wrapped.code = "SUPABASE_UNREACHABLE";
    wrapped.cause = error;
    return wrapped;
  }
  return error;
}

async function checkUserIdColumnSupport() {
  if (hasUserIdColumn === true) return true;
  try {
    const { error } = await supabase.from("conversations").select("user_id").limit(1);
    if (!error) {
      hasUserIdColumn = true;
      return true;
    } else if (
      error.code === "42703" ||
      error.code === "PGRST204" ||
      /user_id.*(does not exist|could not find)|column .*user_id/i.test(error.message || "")
    ) {
      return false;
    } else {
      throw normalizeSupabaseError(error);
    }
  } catch (error) {
    throw normalizeSupabaseError(error);
  }
}

export const supabaseService = {
  /**
   * Find or create conversation for the specified user.
   */
  async getOrCreateConversation(id, title, userId = "default_user") {
    const supportsUser = await checkUserIdColumnSupport();

    if (!supportsUser && userId !== "default_user") {
      throw new Error("The Supabase conversations table is missing user_id. Apply the repository migration before using Google accounts.");
    }

    // Check by conversation id first so cross-tenant ID collisions return 403 instead of a 500 PK conflict
    const selectCols = supportsUser ? "id, title, user_id, created_at, updated_at" : "*";
    const { data: existing, error: findError } = await supabase
      .from("conversations")
      .select(selectCols)
      .eq("id", id)
      .maybeSingle();

    if (findError) throw normalizeSupabaseError(findError);

    if (existing) {
      if (supportsUser && existing.user_id && existing.user_id !== userId) {
        const err = new Error("Conversation not found or access denied.");
        err.statusCode = 403;
        throw err;
      }
      return existing;
    }

    const insertPayload = {
      id,
      title: (title || "New Chat").trim().slice(0, 80),
    };
    if (supportsUser) {
      insertPayload.user_id = userId;
    }

    const { data: created, error: createError } = await supabase
      .from("conversations")
      .insert(insertPayload)
      .select()
      .single();

    if (createError) throw normalizeSupabaseError(createError);
    return created;
  },

  /**
   * Get recent messages for a specific conversation.
   */
  async getRecentMessages(conversationId, limit = 20, userId = "default_user") {
    const supportsUser = await checkUserIdColumnSupport();
    if (!supportsUser && userId !== "default_user") {
      return [];
    }

    let query = supabase
      .from("messages")
      .select("id, role, content, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (supportsUser) {
      query = query.eq("user_id", userId);
    }

    const { data, error } = await query;

    if (error) throw normalizeSupabaseError(error);
    return (data || []).reverse();
  },

  /**
   * Save a single message.
   */
  async saveMessage({ conversationId, role, content, userId = "default_user", metadata = {} }) {
    const supportsUser = await checkUserIdColumnSupport();
    const payload = {
      conversation_id: conversationId,
      role,
      content,
    };

    if (supportsUser) {
      payload.user_id = userId;
      payload.metadata = metadata;
    }

    const { data, error } = await supabase
      .from("messages")
      .insert(payload)
      .select()
      .single();

    if (error && userId === "default_user" && (error.code === "42703" || error.code === "PGRST204")) {
      // Fallback if metadata or user_id columns are not yet applied in DB
      if (payload.user_id || payload.metadata) {
        const { data: fallbackData, error: fallbackError } = await supabase
          .from("messages")
          .insert({
            conversation_id: conversationId,
            role,
            content,
          })
          .select()
          .single();
        if (fallbackError) throw fallbackError;
        return fallbackData;
      }
      throw error;
    } else if (error && (error.code === "42703" || error.code === "PGRST204")) {
      throw new Error("The Supabase messages table is missing user_id or metadata. Apply the repository migration before using Google accounts.");
    } else if (error) {
      throw normalizeSupabaseError(error);
    }

    return data;
  },

  /**
   * Merge message metadata (e.g. embedding status) without overwriting existing keys like sources/studyContext.
   */
  async updateMessageMetadata(messageId, metadataPatch = {}) {
    const supportsUser = await checkUserIdColumnSupport();
    if (!supportsUser) return;

    try {
      const { data: existing } = await supabase
        .from("messages")
        .select("metadata")
        .eq("id", messageId)
        .maybeSingle();

      const mergedMetadata = {
        ...(existing?.metadata && typeof existing.metadata === "object" ? existing.metadata : {}),
        ...metadataPatch,
      };

      await supabase
        .from("messages")
        .update({ metadata: mergedMetadata })
        .eq("id", messageId);
    } catch (err) {
      logger.debug("Failed to update message metadata", { messageId, error: err.message });
    }
  },

  /**
   * Verify that message IDs still exist and belong to the user.
   * Ensures deleted conversations/messages cannot be retrieved through stale vectors.
   */
  async filterActiveMessageIds(ids = [], userId = "default_user") {
    if (!ids || ids.length === 0) return new Set();
    const supportsUser = await checkUserIdColumnSupport();

    try {
      let query = supabase
        .from("messages")
        .select("id")
        .in("id", ids);

      if (supportsUser) {
        query = query.eq("user_id", userId);
      } else if (userId !== "default_user") {
        // Safe isolation: Non-default user cannot claim legacy unmigrated messages
        return new Set();
      }

      const { data, error } = await query;
      if (error) throw error;

      return new Set((data || []).map((m) => m.id));
    } catch (err) {
      logger.warn("Failed to filter active message IDs against Supabase", { error: err.message });
      return new Set();
    }
  },

  /**
   * Update conversation updated_at timestamp.
   */
  async touchConversation(conversationId) {
    const { error } = await supabase
      .from("conversations")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", conversationId);

    if (error) {
      logger.warn("Failed to touch conversation timestamp", { error: error.message });
    }
  },

  /**
   * List conversations for user.
   */
  async getUserConversations(userId = "default_user") {
    const supportsUser = await checkUserIdColumnSupport();

    // Security Gate: Non-default user cannot access legacy unmigrated conversations
    if (!supportsUser && userId !== "default_user") {
      throw new Error("The Supabase conversations table is missing user_id. Apply the repository migration before using Google accounts.");
    }

    let query = supabase
      .from("conversations")
      .select("id, title, created_at, updated_at")
      .order("updated_at", { ascending: false });

    if (supportsUser) {
      query = query.eq("user_id", userId);
    }

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  },

  /**
   * Get all messages for a specific conversation, with user ownership check.
   */
  async getConversationMessages(conversationId, userId = "default_user") {
    const supportsUser = await checkUserIdColumnSupport();

    // Security Gate: Non-default user cannot access legacy unmigrated conversation
    if (!supportsUser && userId !== "default_user") {
      return null;
    }

    let convQuery = supabase.from("conversations").select("id, title").eq("id", conversationId);
    if (supportsUser) {
      convQuery = convQuery.eq("user_id", userId);
    }

    const { data: conv, error: convError } = await convQuery.maybeSingle();
    if (convError) throw convError;
    if (!conv) return null;

    const msgColumns = supportsUser
      ? "id, role, content, created_at, metadata"
      : "id, role, content, created_at";

    const { data: messages, error: msgError } = await supabase
      .from("messages")
      .select(msgColumns)
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });

    if (msgError) throw msgError;

    return {
      conversation: conv,
      messages: messages || [],
    };
  },

  /**
   * Retrieve messages by exact date or date range across user's history.
   */
  async getMessagesByDateRange({ startISO, endISO, userId = "default_user", limit = 40 }) {
    let supportsUser;
    try {
      supportsUser = await checkUserIdColumnSupport();
    } catch (error) {
      if (error.code === "SUPABASE_UNREACHABLE" && userId !== "default_user") {
        logger.warn("Historical retrieval skipped because Supabase is unreachable", { userId });
        return [];
      }
      throw error;
    }

    // Security Gate: Prevent cross-tenant data leak if migration not yet applied
    if (!supportsUser && userId !== "default_user") {
      logger.warn("Non-default user attempted date query on unmigrated database", { userId });
      return [];
    }

    let query = supabase
      .from("messages")
      .select("id, conversation_id, role, content, created_at")
      .gte("created_at", startISO)
      .lte("created_at", endISO)
      .order("created_at", { ascending: true })
      .limit(limit);

    if (supportsUser) {
      query = query.eq("user_id", userId);
    }

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  },

  /**
   * Search messages by keyword across user's history.
   */
  async searchMessagesByKeywords({ keywords = [], userId = "default_user", limit = 20 }) {
    if (!keywords.length) return [];
    const supportsUser = await checkUserIdColumnSupport();

    // Security Gate: Prevent cross-tenant keyword leak if migration not yet applied
    if (!supportsUser && userId !== "default_user") {
      return [];
    }

    const orFilter = keywords.map((k) => `content.ilike.%${k}%`).join(",");

    let query = supabase
      .from("messages")
      .select("id, conversation_id, role, content, created_at")
      .or(orFilter)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (supportsUser) {
      query = query.eq("user_id", userId);
    }

    const { data, error } = await query;
    if (error) {
      logger.warn("Keyword search failed, falling back", { error: error.message });
      return [];
    }
    return data || [];
  },
};
