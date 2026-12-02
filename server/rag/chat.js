import { runPragyaAgent } from "../agents/orchestrator.js";

/**
 * Backwards-compatible export for legacy callers of rag/chat.js
 */
export async function main(query, history = []) {
  const result = await runPragyaAgent({
    query,
    history,
    userId: "default_user",
    timeZone: "UTC",
  });
  return result.response;
}
