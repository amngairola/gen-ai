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

const generateEmbeddings = async (texts, taskType) => {
  if (!ai) {
    logger.warn("Gemini API key missing, generating mock zero-vector");
    return texts.map(() => new Array(768).fill(0));
  }

  const response = await ai.models.embedContent({
    model: "gemini-embedding-001",
    contents: texts,
    config: {
      taskType,
      outputDimensionality: 768,
    },
  });

  return (response.embeddings || []).map((embedding) => embedding.values);
};

export const embeddings = {
  embedDocuments: (texts) => generateEmbeddings(texts, "RETRIEVAL_DOCUMENT"),

  embedQuery: async (text) => (await generateEmbeddings([text], "RETRIEVAL_QUERY"))[0],
};
