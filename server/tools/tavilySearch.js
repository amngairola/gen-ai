import { tavily } from "@tavily/core";
import { logger } from "../utils/logger.js";

// Initialize Tavily client if API key is present
let tvly = null;
try {
  if (process.env.TAVILY_KEY) {
    tvly = tavily({ apiKey: process.env.TAVILY_KEY });
  }
} catch (err) {
  logger.warn("Tavily initialization failed", { error: err.message });
}

/**
 * Normalizes and deduplicates search results across multiple queries.
 */
export function normalizeSearchResults(rawResults = []) {
  const seenUrls = new Set();
  const normalized = [];

  for (const item of rawResults) {
    if (!item || !item.url) continue;

    // Clean URL to base canonical form (remove tracking parameters)
    let cleanUrl = item.url;
    try {
      const u = new URL(item.url);
      for (const param of ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid"]) {
        u.searchParams.delete(param);
      }
      cleanUrl = u.toString();
    } catch {
      cleanUrl = item.url;
    }

    if (seenUrls.has(cleanUrl)) continue;
    seenUrls.add(cleanUrl);

    // Sanitize snippet to neutralize prompt injection patterns
    const rawContent = (item.content || "").slice(0, 1500);
    // Escape or neutralize markdown and common instruction-override triggers
    const sanitizedContent = rawContent
      .replace(/\[SYSTEM_INSTRUCTION\]/gi, "")
      .replace(/\[IGNORE PREVIOUS INSTRUCTIONS\]/gi, "")
      .replace(/<\|(?:system|assistant|user)\|>/gi, "")
      .replace(/ignore all previous instructions/gi, "[attempted prompt override filtered]")
      .replace(/disregard previous instructions/gi, "[attempted prompt override filtered]");

    normalized.push({
      title: item.title || "Web Result",
      url: cleanUrl,
      content: sanitizedContent,
      publishedDate: item.published_date || item.publishedDate || null,
      score: item.score || 0,
    });
  }

  return normalized;
}

/**
 * Search the web via Tavily with timeout and error protection.
 * @param {string|string[]} queries - Search query or array of queries
 * @param {object} options - Options including maxResults, searchDepth
 */
export async function executeWebSearch(queries, options = {}) {
  const queryList = Array.isArray(queries) ? queries : [queries];
  const maxResults = options.maxResults || 4;
  const searchDepth = options.searchDepth || "basic";

  if (!process.env.TAVILY_KEY || !tvly) {
    logger.warn("Tavily API key not configured or client missing");
    throw new Error("Web search service is currently not configured.");
  }

  const collectedResults = [];
  const errors = [];

  for (const query of queryList.slice(0, 3)) { // Max 3 queries per agent execution to control latency & quota
    const trimmed = query?.trim();
    if (!trimmed) continue;

    logger.info("Executing Tavily web search", { query: trimmed, searchDepth });

    let lastErr;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        // 10 second timeout safety
        const searchPromise = tvly.search(trimmed, {
          maxResults,
          searchDepth,
          includeAnswer: false,
        });

        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Search request timed out")), 10000)
        );

        const response = await Promise.race([searchPromise, timeoutPromise]);
        if (response && response.results) {
          collectedResults.push(...response.results);
        }
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        const isTransient = /timed out|429|5\d{2}|ECONNRESET/i.test(err.message || "");
        if (attempt === 0 && isTransient) {
          logger.warn("Transient Tavily failure, retrying once", { query: trimmed, error: err.message });
          await new Promise((r) => setTimeout(r, 300));
          continue;
        }
        logger.error("Tavily query execution failed", { query: trimmed, error: err.message });
        errors.push({ query: trimmed, error: err.message });
        break;
      }
    }
    if (lastErr && !errors.some((e) => e.query === trimmed)) {
      errors.push({ query: trimmed, error: lastErr.message });
    }
  }

  if (collectedResults.length === 0 && errors.length > 0) {
    throw new Error(`Web search failed: ${errors[0].error}`);
  }

  const deduplicated = normalizeSearchResults(collectedResults);

  return {
    results: deduplicated,
    hasResults: deduplicated.length > 0,
    sources: deduplicated.map((r) => ({
      title: r.title,
      url: r.url,
      publishedDate: r.publishedDate,
    })),
    // Safe text formatted for LLM consumption as untrusted data
    formattedForLLM: deduplicated.length
      ? deduplicated
          .map(
            (r, idx) =>
              `[SOURCE ${idx + 1}] Title: ${r.title}\nURL: ${r.url}\nPublished Date: ${r.publishedDate || "Unknown"}\nContent Snippet:\n"""${r.content}"""`
          )
          .join("\n\n")
      : "No relevant search results found.",
  };
}

/**
 * Agent tool definition for Groq function calling.
 * Tool restriction: The agent exposes ONLY webSearch as an external tool.
 */
export const webSearchToolDefinition = {
  type: "function",
  function: {
    name: "webSearch",
    description:
      "Search the internet for current real-time data, latest pricing, documentation, product updates, or news. Do not search for information already in conversation history.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Targeted, high-signal search query. For pricing or updates, include product names and terms like 'pricing', 'changelog', or 'announcement'.",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
};
