import supabase from "../config/supabase.js";
import { logger } from "../utils/logger.js";

/**
 * Shared Bearer JWT verification helper using Supabase Auth.
 */
async function resolveBearerUser(req, res) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { handled: false, user: null };
  }

  const token = authHeader.split(" ")[1];
  if (!token || token.trim() === "") {
    res.status(401).json({
      success: false,
      message: "Unauthorized: Malformed Authorization header.",
    });
    return { handled: true, user: null };
  }

  const { data: { user }, error } = await supabase.auth.getUser(token);

  if (error || !user) {
    if (/fetch failed/i.test(error?.message || "")) {
      res.status(503).json({
        success: false,
        message: "Supabase Auth is unreachable. Check the backend Supabase URL and project network availability.",
      });
      return { handled: true, user: null };
    }
    res.status(401).json({
      success: false,
      message: "Unauthorized: Invalid or expired session token.",
    });
    return { handled: true, user: null };
  }

  return {
    handled: false,
    user: {
      id: user.id,
      email: user.email,
      isAnonymous: Boolean(user.is_anonymous),
      role: user.role || "authenticated",
      authMethod: "jwt",
    },
  };
}

/**
 * Strict Authentication Middleware (for history routes & persisted endpoints):
 * - Validates Supabase Bearer JWT in all environments when provided.
 * - Rejects unauthenticated requests in production (HTTP 401), forbidding x-user-id spoofing.
 * - Rejects explicit ephemeral requests from accessing saved history.
 */
export async function authenticate(req, res, next) {
  try {
    const isProduction = process.env.NODE_ENV === "production";
    const clientUserId = req.headers["x-user-id"];
    const authMode = req.headers["x-auth-mode"];

    const { handled, user } = await resolveBearerUser(req, res);
    if (handled) return undefined;
    if (user) {
      req.user = user;
      return next();
    }

    if (authMode === "ephemeral") {
      return res.status(401).json({
        success: false,
        message: "Sign in or use Guest mode to access saved conversation history.",
      });
    }

    if (isProduction) {
      if (clientUserId) {
        logger.warn("Security Alert: Attempted user ID override in production without valid JWT", {
          ip: req.ip,
          attemptedId: clientUserId,
        });
      }
      return res.status(401).json({
        success: false,
        message: "Unauthorized: Missing authentication token.",
      });
    }

    if (clientUserId && typeof clientUserId === "string" && clientUserId.trim()) {
      req.user = {
        id: clientUserId.trim(),
        email: `${clientUserId.trim()}@pragya.local`,
        isAnonymous: false,
        role: "authenticated",
        authMethod: "dev_header",
      };
      return next();
    }

    req.user = {
      id: "default_user",
      email: "local@pragya.ai",
      isAnonymous: false,
      role: "authenticated",
      authMethod: "local_default",
    };
    next();
  } catch (error) {
    logger.error("Authentication middleware error", { error: error.message });
    return res.status(/fetch failed/i.test(error?.message || "") ? 503 : 500).json({
      success: false,
      message: /fetch failed/i.test(error?.message || "")
        ? "Supabase Auth is unreachable. Check the backend Supabase URL and project network availability."
        : "Internal authentication error.",
    });
  }
}

/**
 * Guest-First Invoke Authentication Middleware (for POST /api/agent/invoke):
 * - If a Bearer JWT is supplied, verifies it strictly (401 on invalid/expired token).
 * - If no Bearer token is supplied (unauthenticated visitor trying Pragya AI before logging in),
 *   marks the request as `isEphemeral: true` (`user.id = null`) in production or when `x-auth-mode: ephemeral` is set,
 *   so users can chat immediately without touching saved DB history or impersonating any user.
 */
export async function authenticateInvoke(req, res, next) {
  try {
    const isProduction = process.env.NODE_ENV === "production";
    const clientUserId = req.headers["x-user-id"];
    const authMode = req.headers["x-auth-mode"];

    const { handled, user } = await resolveBearerUser(req, res);
    if (handled) return undefined;
    if (user) {
      req.user = user;
      return next();
    }

    if (isProduction && clientUserId) {
      logger.warn("Security Alert: Attempted user ID override in production without valid JWT", {
        ip: req.ip,
        attemptedId: clientUserId,
      });
    }

    if (isProduction || authMode === "ephemeral") {
      req.user = {
        id: null,
        email: null,
        isAnonymous: true,
        isEphemeral: true,
        role: "anonymous",
        authMethod: "ephemeral",
      };
      return next();
    }

    if (clientUserId && typeof clientUserId === "string" && clientUserId.trim()) {
      req.user = {
        id: clientUserId.trim(),
        email: `${clientUserId.trim()}@pragya.local`,
        isAnonymous: false,
        role: "authenticated",
        authMethod: "dev_header",
      };
      return next();
    }

    req.user = {
      id: "default_user",
      email: "local@pragya.ai",
      isAnonymous: false,
      role: "authenticated",
      authMethod: "local_default",
    };
    next();
  } catch (error) {
    logger.error("Invoke authentication middleware error", { error: error.message });
    return res.status(/fetch failed/i.test(error?.message || "") ? 503 : 500).json({
      success: false,
      message: /fetch failed/i.test(error?.message || "")
        ? "Supabase Auth is unreachable. Check the backend Supabase URL and project network availability."
        : "Internal authentication error.",
    });
  }
}
