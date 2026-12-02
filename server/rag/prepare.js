import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";

import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";

import vectorStore from "../config/vectorStore.js";
import { embeddings } from "./embeddingModel.js";

export async function indexTheDoc(path) {
  const loader = new PDFLoader(path);
  const docs = await loader.load();

  console.log("PDF pages loaded:", docs.length);

  const totalText = docs.map((doc) => doc.pageContent).join("\n");

  console.log("Extracted text length:", totalText.length);

  if (!totalText.trim()) {
    throw new Error(
      "No text extracted from PDF. It may be scanned or image-based."
    );
  }

  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 500,
    chunkOverlap: 100,
  });

  const chunks = await splitter.splitDocuments(docs);

  console.log("Chunks generated:", chunks.length);

  if (chunks.length === 0) {
    throw new Error("No chunks generated from PDF.");
  }

  const testEmbedding = await embeddings.embedDocuments([
    chunks[0].pageContent,
  ]);

  console.log("Embedding count:", testEmbedding.length);
  console.log("Vector dimensions:", testEmbedding[0]?.length);
  console.log("First 5 values:", testEmbedding[0]?.slice(0, 5));

  console.log("Uploading chunks to Pinecone...");

  await vectorStore.addDocuments(chunks);

  console.log("Successfully uploaded chunks to Pinecone!");

  return chunks.length;
}
