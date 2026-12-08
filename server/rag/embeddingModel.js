import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import { logger } from "../utils/logger.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

export const GEMINI_EMBEDDING_MODEL = "gemini-embedding-001";
export const GEMINI_EMBEDDING_DIMENSION = 768;
const DEFAULT_BATCH_SIZE = 20;
const MAX_RETRIES = 3;

let cachedAi = null;
function getGenAIClient() {
  if (!process.env.GEMINI_API_KEY) return null;
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  }
  return cachedAi;
}

export function validateEmbeddingVectors(vectors, expectedCount) {
  if (!Array.isArray(vectors) || vectors.length !== expectedCount) {
    throw new Error(`Expected ${expectedCount} embeddings, received ${vectors?.length ?? 0}.`);
  }
  for (const vec of vectors) {
    if (
      !Array.isArray(vec) ||
      vec.length !== GEMINI_EMBEDDING_DIMENSION ||
      vec.some((v) => !Number.isFinite(v)) ||
      vec.every((v) => v === 0)
    ) {
      throw new Error(`Invalid ${GEMINI_EMBEDDING_DIMENSION}-dimensional embedding vector returned.`);
    }
  }
  return vectors;
}

function isRetryableEmbeddingError(error) {
  const msg = String(error?.message || "");
  const status = error?.status || error?.statusCode;
  return (
    status === 429 ||
    (status >= 500 && status < 600) ||
    /429|rate limit|resource_exhausted|timed out|ECONNRESET|ETIMEDOUT|fetch failed/i.test(msg)
  );
}

async function embedBatchWithRetry(ai, batch, taskType, { maxRetries = MAX_RETRIES } = {}) {
  let lastError;
  for (let attempt = 0; attempt < maxRetries; attempt += 1) {
    try {
      const response = await ai.models.embedContent({
        model: GEMINI_EMBEDDING_MODEL,
        contents: batch,
        config: {
          taskType,
          outputDimensionality: GEMINI_EMBEDDING_DIMENSION,
        },
      });
      const vectors = (response.embeddings || []).map((e) => e.values);
      return validateEmbeddingVectors(vectors, batch.length);
    } catch (error) {
      lastError = error;
      if (attempt < maxRetries - 1 && isRetryableEmbeddingError(error)) {
        const delayMs = 400 * 2 ** attempt;
        logger.warn("Transient Gemini embedding error, retrying batch", {
          attempt: attempt + 1,
          delayMs,
          error: error.message,
        });
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

export async function generateEmbeddings(
  texts,
  taskType,
  { strict = false, batchSize = DEFAULT_BATCH_SIZE, aiClient = null } = {}
) {
  if (!Array.isArray(texts) || texts.length === 0) return [];

  const ai = aiClient || getGenAIClient();
  if (!ai) {
    if (strict) {
      throw new Error("GEMINI_API_KEY is required for strict embedding generation.");
    }
    logger.warn("Gemini API key missing, generating mock zero-vector");
    return texts.map(() => new Array(GEMINI_EMBEDDING_DIMENSION).fill(0));
  }

  const results = [];
  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const batchVectors = await embedBatchWithRetry(ai, batch, taskType);
    results.push(...batchVectors);
  }
  return results;
}

export const embeddings = {
  embedDocuments: (texts, options = {}) =>
    generateEmbeddings(texts, "RETRIEVAL_DOCUMENT", options),

  embedDocumentsStrict: (texts, options = {}) =>
    generateEmbeddings(texts, "RETRIEVAL_DOCUMENT", { ...options, strict: true }),

  embedQuery: async (text, options = {}) =>
    (await generateEmbeddings([text], "RETRIEVAL_QUERY", options))[0],

  embedQueryStrict: async (text, options = {}) =>
    (await generateEmbeddings([text], "RETRIEVAL_QUERY", { ...options, strict: true }))[0],
};
