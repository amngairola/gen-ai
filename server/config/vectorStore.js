import { Pinecone } from "@pinecone-database/pinecone";
import { PineconeStore } from "@langchain/pinecone";
import { embeddings } from "../rag/embeddingModel.js";
import { logger } from "../utils/logger.js";

let vectorStore = null;

try {
  const apiKey = process.env.PINECONE_API_KEY;
  const indexHost = process.env.PINECONE_INDEX_HOST;

  if (apiKey && indexHost) {
    const pinecone = new Pinecone({ apiKey });
    const index = pinecone.Index("rag-documents-v2", indexHost);
    vectorStore = await PineconeStore.fromExistingIndex(embeddings, {
      pineconeIndex: index,
    });
  }
} catch (error) {
  logger.warn("PineconeStore initialization skipped or failed", { error: error.message });
}

export default vectorStore;
