import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import { logger } from "../utils/logger.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

let ai = null;
if (process.env.GEMINI_API_KEY) {
  ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
  });
}

const generateEmbedding = async (text, taskType) => {
  if (!ai) {
    logger.warn("Gemini API key missing, generating mock zero-vector");
    return new Array(768).fill(0);
  }

  const response = await ai.models.embedContent({
    model: "gemini-embedding-001",
    contents: text,
    config: {
      taskType,
      outputDimensionality: 768,
    },
  });

  return response.embeddings[0].values;
};

export const embeddings = {
  embedDocuments: (texts) =>
    Promise.all(
      texts.map((text) => generateEmbedding(text, "RETRIEVAL_DOCUMENT"))
    ),

  embedQuery: (text) => generateEmbedding(text, "RETRIEVAL_QUERY"),
};
