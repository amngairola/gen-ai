import crypto from "node:crypto";
import pineconeIndex from "../../config/pineconeClient.js";
import { embeddings } from "../embeddingModel.js";
import { UBSE_PAPERS_NAMESPACE } from "../ubsePaperService.js";
import { logger } from "../../utils/logger.js";

const UPSERT_BATCH_SIZE = 32;

export function buildDeterministicVectorId(paper, chunk, globalIdx) {
  const seed = `${paper.documentId}|${chunk.metadata.pageNumber}|${chunk.metadata.questionNumber}|${chunk.chunkIndex}|${globalIdx}|${chunk.pageContent}`;
  return `ubse-${crypto.createHash("sha256").update(seed).digest("hex").slice(0, 32)}`;
}

/**
 * Generates strict 768-dim Gemini embeddings and upserts chunks into Pinecone `ubse_papers` namespace.
 * Uses deterministic vector IDs so repeated runs never duplicate vectors.
 */
export async function storePaperChunks(
  paper,
  chunks,
  {
    embedder = embeddings,
    index = pineconeIndex,
    namespaceName = UBSE_PAPERS_NAMESPACE,
    previousVectorIds = [],
  } = {}
) {
  if (!index) {
    throw new Error("Pinecone client is not initialized. Check PINECONE_API_KEY and PINECONE_INDEX_HOST.");
  }
  if (!chunks || chunks.length === 0) {
    return { vectorIds: [], upsertedCount: 0 };
  }

  const namespace = index.namespace(namespaceName);

  // Remove stale vectors if this paper was updated and is being re-ingested
  if (Array.isArray(previousVectorIds) && previousVectorIds.length > 0 && typeof namespace.deleteMany === "function") {
    try {
      await namespace.deleteMany(previousVectorIds);
    } catch (err) {
      logger.warn("Failed to delete stale vectors prior to re-ingest", {
        documentId: paper.documentId,
        error: err.message,
      });
    }
  }

  const texts = chunks.map((c) => c.pageContent);
  const embedFn = typeof embedder.embedDocumentsStrict === "function"
    ? (batch) => embedder.embedDocumentsStrict(batch)
    : (batch) => embedder.embedDocuments(batch);

  const vectors = await embedFn(texts);

  if (!Array.isArray(vectors) || vectors.length !== chunks.length) {
    throw new Error(`Embedding count mismatch: expected ${chunks.length}, got ${vectors?.length ?? 0}`);
  }

  const records = chunks.map((chunk, idx) => {
    const vec = vectors[idx];
    if (!Array.isArray(vec) || vec.length !== 768 || vec.every((v) => v === 0)) {
      throw new Error(`Invalid embedding at chunk ${idx} for ${paper.title}`);
    }
    const id = buildDeterministicVectorId(paper, chunk, idx);
    return {
      id,
      values: vec,
      metadata: {
        ...chunk.metadata,
        text: chunk.pageContent,
      },
    };
  });

  for (let i = 0; i < records.length; i += UPSERT_BATCH_SIZE) {
    const batch = records.slice(i, i + UPSERT_BATCH_SIZE);
    await namespace.upsert(batch);
  }

  return {
    vectorIds: records.map((r) => r.id),
    upsertedCount: records.length,
  };
}
