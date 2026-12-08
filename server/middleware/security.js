import { logger } from "../utils/logger.js";

// In-memory sliding window rate limiter
const rateLimitMap = new Map();
const WINDOW_MS = 60 * 1000; // 1 minute
const MAX_REQUESTS = 60; // 60 requests per minute

export function rateLimiter(req, res, next) {
  const identifier = req.user?.id || req.ip || "unknown";
  const now = Date.now();

  const record = rateLimitMap.get(identifier) || { count: 0, resetAt: now + WINDOW_MS };

  if (now > record.resetAt) {
    record.count = 1;
    record.resetAt = now + WINDOW_MS;
  } else {
    record.count += 1;
  }

  rateLimitMap.set(identifier, record);

  res.setHeader("X-RateLimit-Limit", MAX_REQUESTS);
  res.setHeader("X-RateLimit-Remaining", Math.max(0, MAX_REQUESTS - record.count));
  res.setHeader("X-RateLimit-Reset", Math.ceil(record.resetAt / 1000));

  if (record.count > MAX_REQUESTS) {
    logger.warn("Rate limit exceeded", { identifier, count: record.count });
    return res.status(429).json({
      success: false,
      message: "Too many requests. Please slow down and try again in a minute.",
    });
  }

  next();
}

// Clean up old rate limit entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, value] of rateLimitMap.entries()) {
    if (now > value.resetAt) {
      rateLimitMap.delete(key);
    }
  }
}, 5 * 60 * 1000).unref();

export function validateInvokeInput(req, res, next) {
  const { query, conversationId, studyContext, questionImage, imageMimeType, clientHistory } = req.body || {};

  if ((!query || typeof query !== "string" || !query.trim()) && !questionImage) {
    return res.status(400).json({
      success: false,
      message: "Enter a question or attach an image.",
    });
  }

  if (typeof query === "string" && query.length > 8000) {
    return res.status(400).json({
      success: false,
      message: "Query is too long (maximum 8,000 characters).",
    });
  }

  if (questionImage) {
    if (typeof questionImage !== "string" || questionImage.length > 8_400_000) {
      return res.status(413).json({ success: false, message: "Image must be 6 MB or smaller." });
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(imageMimeType)) {
      return res.status(400).json({ success: false, message: "Upload a JPG, PNG, or WebP image." });
    }
  }

  if (studyContext !== undefined) {
    if (!studyContext || typeof studyContext !== "object" || Array.isArray(studyContext)) {
      return res.status(400).json({ success: false, message: "Invalid study context." });
    }
    if (studyContext.classLevel && !["10", "12"].includes(String(studyContext.classLevel))) {
      return res.status(400).json({ success: false, message: "Class must be 10 or 12." });
    }
    if (studyContext.subject && (typeof studyContext.subject !== "string" || studyContext.subject.length > 100)) {
      return res.status(400).json({ success: false, message: "Subject must be 100 characters or fewer." });
    }
    if (studyContext.stream && !["PCM", "PCB", "Arts", "Commerce", "Agriculture", "Vocational"].includes(studyContext.stream)) {
      return res.status(400).json({ success: false, message: "Invalid Class 12 stream." });
    }
    if (studyContext.language && !["Auto", "English", "हिन्दी"].includes(studyContext.language)) {
      return res.status(400).json({ success: false, message: "Choose Auto, English, or हिन्दी." });
    }
  }

  if (clientHistory !== undefined) {
    if (!Array.isArray(clientHistory) || clientHistory.length > 12) {
      return res.status(400).json({ success: false, message: "Invalid conversation history payload." });
    }
    for (const item of clientHistory) {
      if (
        !item ||
        typeof item !== "object" ||
        !["user", "assistant"].includes(item.role) ||
        typeof item.content !== "string" ||
        item.content.length > 8000
      ) {
        return res.status(400).json({ success: false, message: "Invalid history entry format." });
      }
    }
  }

  if (conversationId) {
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(conversationId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid conversation ID format (must be UUID).",
      });
    }
  }

  next();
}
