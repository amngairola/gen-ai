import { supabaseService } from "../database/supabaseService.js";
import { resolveDateReference } from "../utils/dateResolver.js";
import { embeddings } from "../rag/embeddingModel.js";
import { logger } from "../utils/logger.js";
import pineconeIndex from "../config/pineconeClient.js";

// In-memory set to prevent duplicate concurrent embedding computations
const recentlyIndexed = new Set();

/**
 * Memory retrieval results formatting:
 * Groups matching messages into coherent Q&A exchanges with dates.
 */
export function formatRetrievedExchanges(messages = []) {
  if (!messages.length) return "No relevant historical conversations found.";

  const lines = [];
  for (const msg of messages) {
    const dateStr = msg.created_at
      ? new Date(msg.created_at).toLocaleDateString("en-US", {
          weekday: "short",
          year: "numeric",
          month: "short",
          day: "numeric",
        })
      : "Unknown Date";

    const speaker = msg.role === "user" ? "User asked" : "Pragya answered";
    lines.push(`[Date: ${dateStr}] [Role: ${speaker}]:\n${msg.content}\n`);
  }

  return lines.join("\n---\n");
}

export const conversationMemory = {
  /**
   * Primary entry point for historical retrieval.
   * Discovers and retrieves past conversations based on date, semantic keywords, or explicit filters.
   */
  async retrieveHistoricalMemory({
    query,
    userId = "default_user",
    timeZone = "UTC",
    now = new Date(),
    maxResults = 10,
  }) {
    const dateResolution = resolveDateReference(query, { timeZone, now });
    let dateMatchedMessages = [];

    // 1. If query contains a date or time expression, retrieve exact date / range
    if (dateResolution && dateResolution.resolved) {
      logger.info("Executing date-scoped historical retrieval", {
        userId,
        dateLabel: dateResolution.label,
        start: dateResolution.startISO,
        end: dateResolution.endISO,
      });

      dateMatchedMessages = await supabaseService.getMessagesByDateRange({
        startISO: dateResolution.startISO,
        endISO: dateResolution.endISO,
        userId,
        limit: 30,
      });

      if (dateMatchedMessages.length > 0) {
        return {
          source: "date_range",
          dateResolution,
          messages: dateMatchedMessages,
          formatted: formatRetrievedExchanges(dateMatchedMessages),
        };
      }
    }

    // 2. Extract potential keywords/entities from query for database search
    const stopWords = new Set([
      "what", "did", "tell", "ask", "said", "about", "that", "this", "were", "have",
      "has", "had", "with", "from", "when", "last", "today", "yesterday", "week", "month",
      "year", "pricing", "price", "changed", "since", "then", "there", "show", "give",
    ]);

    const words = query
      .replace(/[^\w\s]/g, " ")
      .split(/\s+/)
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w.length > 2 && !stopWords.has(w));

    let keywordMessages = [];
    if (words.length > 0) {
      keywordMessages = await supabaseService.searchMessagesByKeywords({
        keywords: words.slice(0, 5),
        userId,
        limit: 20,
      });
    }

    // 3. Semantic Vector Search via Pinecone namespace
    let vectorMessages = [];
    if (pineconeIndex) {
      try {
        const queryVector = await embeddings.embedQuery(query);
        const queryResponse = await pineconeIndex.namespace("conversation-memory").query({
          vector: queryVector,
          topK: 8,
          includeMetadata: true,
          filter: {
            user_id: { $eq: userId },
          },
        });

        if (queryResponse?.matches?.length) {
          const rawVectorMatches = queryResponse.matches.map((m) => ({
            id: m.id,
            conversation_id: m.metadata?.conversation_id,
            role: m.metadata?.role || "user",
            content: m.metadata?.content || "",
            created_at: m.metadata?.created_at,
          }));

          // Verify that these messages still exist in PostgreSQL for this user.
          // This guarantees deleted conversations cannot be retrieved through stale vectors!
          const matchIds = rawVectorMatches.map((m) => m.id);
          const activeIds = await supabaseService.filterActiveMessageIds(matchIds, userId);
          vectorMessages = rawVectorMatches.filter((m) => activeIds.has(m.id));
        }
      } catch (err) {
        logger.debug("Pinecone semantic memory search skipped or failed", { error: err.message });
      }
    }

    // 4. Merge, deduplicate by message id, and sort chronologically
    const seen = new Set();
    const merged = [];

    for (const msg of [...dateMatchedMessages, ...keywordMessages, ...vectorMessages]) {
      if (msg.id && !seen.has(msg.id)) {
        seen.add(msg.id);
        merged.push(msg);
      }
    }

    // Sort chronologically ascending so LLM sees natural flow
    merged.sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));

    const finalMessages = merged.slice(0, maxResults);

    return {
      source: dateResolution?.resolved ? "date_and_search" : "semantic_search",
      dateResolution,
      messages: finalMessages,
      formatted: formatRetrievedExchanges(finalMessages),
    };
  },

  /**
   * Index a message into semantic memory (Pinecone namespace).
   * Ensures metadata scoping: user_id, conversation_id, message_id, role, created_at.
   * Prevents duplicate indexing and tracks failures without losing message data.
   */
  async indexMessageForMemory({ messageId, conversationId, role, content, userId, createdAt }) {
    if (!messageId || !content || content.length < 5) return;

    // Deduplication check: Avoid re-indexing the same message ID
    if (recentlyIndexed.has(messageId)) {
      return;
    }
    recentlyIndexed.add(messageId);

    // Keep cache bounded
    if (recentlyIndexed.size > 2000) {
      const first = recentlyIndexed.values().next().value;
      recentlyIndexed.delete(first);
    }

    if (!pineconeIndex) {
      logger.debug("Pinecone not configured, message saved in PostgreSQL memory only", { messageId });
      return;
    }

    try {
      const vector = await embeddings.embedQuery(content.slice(0, 1000));
      await pineconeIndex.namespace("conversation-memory").upsert([
        {
          id: messageId,
          values: vector,
          metadata: {
            user_id: userId || "default_user",
            conversation_id: conversationId,
            message_id: messageId,
            role,
            content: content.slice(0, 2000),
            created_at: createdAt || new Date().toISOString(),
          },
        },
      ]);

      // Record successful vector indexing in database metadata
      await supabaseService.updateMessageMetadata(messageId, {
        vector_indexed: true,
        vector_namespace: "conversation-memory",
        indexed_at: new Date().toISOString(),
      });
    } catch (err) {
      logger.warn("Asynchronous memory embedding indexing failed (message preserved in DB)", {
        messageId,
        error: err.message,
      });

      // Failed embedding does not lose memory: recorded in DB metadata for inspection/retry
      await supabaseService.updateMessageMetadata(messageId, {
        vector_indexed: false,
        vector_error: err.message,
      });
    }
  },
};
