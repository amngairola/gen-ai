import vectorStore from "../config/vectorStore.js";
import { logger } from "../utils/logger.js";

/**
 * On-demand document RAG service.
 * Retrieves chunks only when the user query is relevant to uploaded knowledge documents.
 */
export async function retrieveDocumentContext(query, topK = 3) {
  if (!vectorStore) {
    logger.debug("Vector store not initialized, skipping document RAG");
    return "";
  }

  try {
    const results = await vectorStore.similaritySearch(query, topK);

    if (!results || results.length === 0) {
      return "";
    }

    // Deduplicate and filter chunks
    const seen = new Set();
    const cleanChunks = [];

    for (const doc of results) {
      const text = doc.pageContent?.trim();
      if (text && !seen.has(text)) {
        seen.add(text);
        cleanChunks.push(text);
      }
    }

    return cleanChunks.join("\n\n---\n\n");
  } catch (err) {
    logger.warn("Document RAG retrieval failed", { error: err.message });
    return "";
  }
}
