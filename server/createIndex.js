import dotenv from "dotenv";
dotenv.config({ path: "./.env" });

import { Pinecone } from "@pinecone-database/pinecone";

const pc = new Pinecone({
  apiKey: process.env.PINECONE_API_KEY,
});

await pc.createIndex({
  name: "rag-documents-v2",
  dimension: 768,
  metric: "cosine",
  spec: {
    serverless: {
      cloud: "aws",
      region: "us-east-1",
    },
  },
  waitUntilReady: true,
});

console.log("Pinecone key loaded:", !!process.env.PINECONE_API_KEY);

console.log("Vector index created!");
