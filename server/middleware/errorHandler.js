import { logger } from "../utils/logger.js";

export function errorHandler(err, req, res, next) {
  const requestId = req.headers["x-request-id"] || Math.random().toString(36).substring(2, 10);
  
  logger.error("Unhandled server error", {
    requestId,
    url: req.originalUrl,
    method: req.method,
    error: err,
  });

  const statusCode = err.statusCode || err.status || 500;
  const message =
    process.env.NODE_ENV === "production"
      ? "An unexpected error occurred. Please try again."
      : err.message || "Internal server error";

  res.status(statusCode).json({
    success: false,
    requestId,
    message,
  });
}
