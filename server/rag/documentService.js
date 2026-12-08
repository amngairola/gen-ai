import vectorStore from "../config/vectorStore.js";
import { logger } from "../utils/logger.js";

const MIN_SIMILARITY_SCORE = 0.3;

/**
 * On-demand document RAG service.
 * Retrieves chunks only when the user query is relevant to uploaded knowledge documents,
 * filters low-relevance hits, and preserves source/page metadata.
 */
export async function retrieveDocumentContext(query, topK = 3, options = {}) {
  const includeSources = Boolean(options.includeSources);
  const store = options.vectorStore !== undefined ? options.vectorStore : vectorStore;
  const emptyResult = includeSources ? { context: "", sources: [] } : "";

  if (!store) {
    logger.debug("Vector store not initialized, skipping document RAG");
    return emptyResult;
  }

  try {
    let scoredResults = [];
    if (typeof store.similaritySearchWithScore === "function") {
      scoredResults = await store.similaritySearchWithScore(query, topK);
    } else {
      const docs = await store.similaritySearch(query, topK);
      scoredResults = (docs || []).map((doc) => [doc, 1]);
    }

    if (!scoredResults || scoredResults.length === 0) {
      return emptyResult;
    }

    const seen = new Set();
    const cleanChunks = [];
    const sources = [];

    for (const [doc, score] of scoredResults) {
      if (typeof score === "number" && score < MIN_SIMILARITY_SCORE) {
        continue;
      }

      const text = doc?.pageContent?.trim();
      if (!text || seen.has(text)) continue;
      seen.add(text);

      const meta = doc.metadata || {};
      const sourceName = meta.source ? meta.source.split(/[\\/]/).pop() : "Uploaded document";
      const pageNum = meta.loc?.pageNumber || meta.page || null;
      const label = pageNum ? `${sourceName} (p. ${pageNum})` : sourceName;

      cleanChunks.push(`[Source: ${label}]\n${text}`);
      if (!sources.some((s) => s.title === label)) {
        sources.push({
          title: label,
          url: meta.url || "#document-rag",
          publishedDate: null,
        });
      }
    }

    const context = cleanChunks.join("\n\n---\n\n");
    return includeSources ? { context, sources } : context;
  } catch (err) {
    logger.warn("Document RAG retrieval failed", { error: err.message });
    return emptyResult;
  }
}
