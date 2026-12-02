/**
 * Structured Logger for Pragya AI.
 * Includes request IDs, execution metadata, and automatic redaction of sensitive tokens and keys.
 */

const SENSITIVE_KEYS = [
  "authorization",
  "apikey",
  "api_key",
  "secret",
  "password",
  "token",
  "gemini_api_key",
  "groq_api_key",
  "tavily_key",
  "supabase_service_role_key",
  "pinecone_api_key",
];

function sanitizeObject(obj, depth = 0) {
  if (!obj || depth > 4) return obj;
  if (typeof obj !== "object") return obj;

  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeObject(item, depth + 1));
  }

  const clean = {};
  for (const [key, value] of Object.entries(obj)) {
    const lowerKey = key.toLowerCase();
    if (SENSITIVE_KEYS.some((s) => lowerKey.includes(s))) {
      clean[key] = "[REDACTED]";
    } else if (typeof value === "object" && value !== null) {
      clean[key] = sanitizeObject(value, depth + 1);
    } else {
      clean[key] = value;
    }
  }
  return clean;
}

export const logger = {
  info: (message, meta = {}) => {
    const timestamp = new Date().toISOString();
    console.log(
      JSON.stringify({
        level: "INFO",
        timestamp,
        message,
        ...sanitizeObject(meta),
      })
    );
  },
  warn: (message, meta = {}) => {
    const timestamp = new Date().toISOString();
    console.warn(
      JSON.stringify({
        level: "WARN",
        timestamp,
        message,
        ...sanitizeObject(meta),
      })
    );
  },
  error: (message, meta = {}) => {
    const timestamp = new Date().toISOString();
    console.error(
      JSON.stringify({
        level: "ERROR",
        timestamp,
        message,
        error: meta.error?.message || meta.error || undefined,
        stack: meta.error?.stack || undefined,
        ...sanitizeObject(meta),
      })
    );
  },
  debug: (message, meta = {}) => {
    if (process.env.DEBUG === "true" || process.env.NODE_ENV === "development") {
      const timestamp = new Date().toISOString();
      console.log(
        JSON.stringify({
          level: "DEBUG",
          timestamp,
          message,
          ...sanitizeObject(meta),
        })
      );
    }
  },
};
