import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PINECONE_EMBEDDING_MODEL = "llama-text-embed-v2";
export const PINECONE_EMBEDDING_DIMENSION = 768;
export const PINECONE_INFERENCE_API_VERSION = "2026-07";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

export async function embedWithPinecone(
  texts,
  inputType,
  { fetchImpl = fetch, apiKey = process.env.PINECONE_API_KEY } = {},
) {
  if (!Array.isArray(texts) || texts.length === 0) return [];
  if (!apiKey) throw new Error("Pinecone embeddings require PINECONE_API_KEY.");
  if (![
    "passage",
    "query",
  ].includes(inputType)) {
    throw new Error("Pinecone embedding input type must be passage or query.");
  }
  if (texts.length > 96) throw new Error("Pinecone accepts at most 96 embedding inputs per request.");

  const response = await fetchImpl("https://api.pinecone.io/embed", {
    method: "POST",
    headers: {
      "Api-Key": apiKey,
      "Content-Type": "application/json",
      "X-Pinecone-Api-Version": PINECONE_INFERENCE_API_VERSION,
    },
    body: JSON.stringify({
      model: PINECONE_EMBEDDING_MODEL,
      inputs: texts.map((text) => ({ text })),
      parameters: {
        input_type: inputType,
        dimension: PINECONE_EMBEDDING_DIMENSION,
        truncate: "END",
      },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`Pinecone Inference request failed (HTTP ${response.status}).`);
  }
  const payload = await response.json();
  const vectors = (payload.data || []).map((item) => item.values);

  if (
    vectors.length !== texts.length ||
    vectors.some((vector) =>
      !Array.isArray(vector) ||
      vector.length !== PINECONE_EMBEDDING_DIMENSION ||
      vector.some((value) => !Number.isFinite(value)) ||
      vector.every((value) => value === 0)
    )
  ) {
    throw new Error("Pinecone returned invalid 768-dimensional embeddings.");
  }

  return vectors;
}

export const ubseEmbeddings = {
  embedDocuments: (texts) => embedWithPinecone(texts, "passage"),
  embedQuery: async (text) => (await embedWithPinecone([text], "query"))[0],
};
