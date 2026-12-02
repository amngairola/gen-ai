import supabase from "../config/supabase.js";
import { logger } from "../utils/logger.js";

/**
 * Authentication & User Isolation Middleware:
 * 1. In production (NODE_ENV === "production"):
 *    - Cryptographically validates the Supabase JWT signature and expiry.
 *    - Rejects any unauthenticated requests with 401 Unauthorized.
 *    - Forbids client-supplied "x-user-id" header overrides to prevent user impersonation.
 *    - Forbids fallback to "default_user".
 * 2. In local development / test mode:
 *    - Prioritizes valid Bearer JWT if provided.
 *    - Allows "x-user-id" or fallback to "default_user" for offline/desktop development.
 * All downstream database and memory queries are strictly scoped to req.user.id.
 */
export async function authenticate(req, res, next) {
  try {
    const isProduction = process.env.NODE_ENV === "production";
    const authHeader = req.headers.authorization;
    const clientUserId = req.headers["x-user-id"];

    // 1. Verify Bearer token with Supabase Auth if present
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.split(" ")[1];

      if (!token || token.trim() === "") {
        return res.status(401).json({
          success: false,
          message: "Unauthorized: Malformed Authorization header.",
        });
      }

      const { data: { user }, error } = await supabase.auth.getUser(token);

      if (error || !user) {
        if (/fetch failed/i.test(error?.message || "")) {
          return res.status(503).json({
            success: false,
            message: "Supabase Auth is unreachable. Check the backend Supabase URL and project network availability.",
          });
        }
        return res.status(401).json({
          success: false,
          message: "Unauthorized: Invalid or expired session token.",
        });
      }

      // Verified authenticated identity from cryptographic session
      req.user = {
        id: user.id,
        email: user.email,
        role: user.role || "authenticated",
        authMethod: "jwt",
      };
      return next();
    }

    // 2. Production Security Gate: No token => Strictly reject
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

    // 3. Development / Test Only Fallbacks
    if (clientUserId && typeof clientUserId === "string" && clientUserId.trim()) {
      req.user = {
        id: clientUserId.trim(),
        email: `${clientUserId.trim()}@pragya.local`,
        role: "authenticated",
        authMethod: "dev_header",
      };
      return next();
    }

    // Local single-user desktop installation default
    req.user = {
      id: "default_user",
      email: "local@pragya.ai",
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
