import express from "express";
import {
  invokeAgent,
  getConversations,
  getConversationMessages,
} from "../controllers/agentController.js";
import { authenticate, authenticateInvoke } from "../middleware/auth.js";
import { rateLimiter, validateInvokeInput } from "../middleware/security.js";

const router = express.Router();

// Invoke Agent supports authenticated, guest, and unauthenticated ephemeral trial chats
router.post("/invoke", authenticateInvoke, rateLimiter, validateInvokeInput, invokeAgent);

// History routes strictly require authenticated / guest session
router.get("/conversations", authenticate, getConversations);
router.get("/conversations/:conversationId/messages", authenticate, getConversationMessages);

export default router;
