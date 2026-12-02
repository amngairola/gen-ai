import express from "express";
import {
  invokeAgent,
  getConversations,
  getConversationMessages,
} from "../controllers/agentController.js";
import { authenticate } from "../middleware/auth.js";
import { rateLimiter, validateInvokeInput } from "../middleware/security.js";

const router = express.Router();

// Apply auth to all routes in agent router
router.use(authenticate);

// Invoke Agent with validation and rate limiting
router.post("/invoke", rateLimiter, validateInvokeInput, invokeAgent);

// Get conversations for current user
router.get("/conversations", getConversations);

// Get messages for a specific conversation
router.get("/conversations/:conversationId/messages", getConversationMessages);

export default router;
