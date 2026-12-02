import { Pinecone } from "@pinecone-database/pinecone";
import { logger } from "../utils/logger.js";

let pineconeIndex = null;

try {
  const apiKey = process.env.PINECONE_API_KEY;
  const indexHost = process.env.PINECONE_INDEX_HOST;

  if (apiKey && indexHost) {
    const pc = new Pinecone({ apiKey });
    pineconeIndex = pc.Index("rag-documents-v2", indexHost);
  }
} catch (error) {
  logger.warn("Pinecone client initialization skipped or failed", { error: error.message });
}

export default pineconeIndex;
