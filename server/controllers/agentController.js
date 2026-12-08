import { randomUUID } from "node:crypto";
import { supabaseService } from "../database/supabaseService.js";
import { runPragyaAgent } from "../agents/orchestrator.js";
import { conversationMemory } from "../memory/conversationMemory.js";
import { logger } from "../utils/logger.js";
import { extractQuestionFromImage } from "../rag/imageQuestionService.js";

/**
 * Invoke Pragya Agent
 */
export async function invokeAgent(req, res, next) {
  try {
    const {
      query: incomingQuery,
      conversationId,
      timeZone: bodyTz,
      studyContext = {},
      questionImage,
      imageMimeType,
      clientHistory = [],
    } = req.body;
    const isEphemeral = Boolean(req.user?.isEphemeral || !req.user?.id);
    const userId = req.user?.id || null;
    const timeZone = req.headers["x-timezone"] || bodyTz || "UTC";
    const query = questionImage
      ? `${incomingQuery?.trim() ? `${incomingQuery.trim()}\n\n` : ""}${await extractQuestionFromImage(questionImage, imageMimeType)}`
      : incomingQuery.trim();

    if (isEphemeral) {
      logger.info("Processing ephemeral unauthenticated agent invocation", { timeZone });
      const sanitizedHistory = Array.isArray(clientHistory)
        ? clientHistory
            .filter((m) => m && ["user", "assistant"].includes(m.role) && typeof m.content === "string")
            .slice(-10)
            .map((m) => ({ role: m.role, content: m.content }))
        : [];

      const agentResult = await runPragyaAgent({
        query: query.trim(),
        conversationId: null,
        history: sanitizedHistory,
        userId: null,
        timeZone,
        studyContext,
      });

      if (!agentResult || !agentResult.response) {
        throw new Error("Pragya agent returned an empty response.");
      }

      return res.status(200).json({
        success: true,
        conversationId: null,
        ephemeral: true,
        query: query.trim(),
        response: agentResult.response,
        intent: agentResult.intent,
        sources: agentResult.sources || [],
        dateResolved: agentResult.dateResolved || null,
        studyContext,
      });
    }

    // 1. Resolve conversation ID
    const id = conversationId || randomUUID();

    logger.info("Processing agent invocation", {
      userId,
      conversationId: id,
      timeZone,
    });

    // 2. Fetch or create conversation scoped to user
    await supabaseService.getOrCreateConversation(
      id,
      query.trim().slice(0, 80),
      userId
    );

    // 3. Retrieve recent messages for current conversation context
    const history = await supabaseService.getRecentMessages(id, 20, userId);

    // 4. Save incoming user message
    const userMsg = await supabaseService.saveMessage({
      conversationId: id,
      role: "user",
      content: query.trim(),
      userId,
    });

    // Asynchronously index in semantic memory (non-blocking)
    if (userMsg?.id) {
      conversationMemory
        .indexMessageForMemory({
          messageId: userMsg.id,
          conversationId: id,
          role: "user",
          content: query.trim(),
          userId,
          createdAt: userMsg.created_at,
        })
        .catch(() => {});
    }

    // 5. Run the Pragya Orchestrator Agent
    const agentResult = await runPragyaAgent({
      query: query.trim(),
      conversationId: id,
      history,
      userId,
      timeZone,
      studyContext,
    });

    if (!agentResult || !agentResult.response) {
      throw new Error("Pragya agent returned an empty response.");
    }

    // 6. Save assistant response with metadata
    const assistantMsg = await supabaseService.saveMessage({
      conversationId: id,
      role: "assistant",
      content: agentResult.response,
      userId,
      metadata: {
        sources: agentResult.sources || [],
        intent: agentResult.intent,
        dateResolved: agentResult.dateResolved,
        studyContext,
      },
    });

    // Asynchronously index assistant message
    if (assistantMsg?.id) {
      conversationMemory
        .indexMessageForMemory({
          messageId: assistantMsg.id,
          conversationId: id,
          role: "assistant",
          content: agentResult.response,
          userId,
          createdAt: assistantMsg.created_at,
        })
        .catch(() => {});
    }

    // 7. Update conversation timestamp
    await supabaseService.touchConversation(id);

    // 8. Return comprehensive, client-friendly response
    return res.status(200).json({
      success: true,
      conversationId: id,
      query: query.trim(),
      response: agentResult.response,
      intent: agentResult.intent,
      sources: agentResult.sources || [],
      dateResolved: agentResult.dateResolved || null,
      studyContext,
    });
  } catch (error) {
    logger.error("Agent controller failure", { error });
    const statusCode = error.statusCode || (error.code === "SUPABASE_UNREACHABLE" ? 503 : 500);
    return res.status(statusCode).json({
      success: false,
      message: error.message || "Unable to process your request. Please try again.",
    });
  }
}

/**
 * List all conversations for the authenticated user
 */
export async function getConversations(req, res, next) {
  try {
    const userId = req.user?.id || "default_user";
    const conversations = await supabaseService.getUserConversations(userId);

    return res.status(200).json({
      success: true,
      conversations,
    });
  } catch (error) {
    logger.error("Failed to load user conversations", { error });
    return res.status(error.code === "SUPABASE_UNREACHABLE" ? 503 : 500).json({
      success: false,
      message: error.message || "Unable to load conversations.",
    });
  }
}

/**
 * Get messages of a specific conversation, strictly scoped to user
 */
export async function getConversationMessages(req, res, next) {
  try {
    const { conversationId } = req.params;
    const userId = req.user?.id || "default_user";

    const result = await supabaseService.getConversationMessages(conversationId, userId);

    if (!result) {
      return res.status(404).json({
        success: false,
        message: "Conversation not found or access denied.",
      });
    }

    return res.status(200).json({
      success: true,
      conversation: result.conversation,
      messages: result.messages,
    });
  } catch (error) {
    logger.error("Failed to load conversation messages", { error });
    return res.status(error.code === "SUPABASE_UNREACHABLE" ? 503 : 500).json({
      success: false,
      message: error.message || "Unable to load conversation messages.",
    });
  }
}
