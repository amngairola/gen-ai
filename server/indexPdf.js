import dotenv from "dotenv";

dotenv.config({ path: "./.env" });

// Import only AFTER loading environment variables
const { indexTheDoc } = await import("./rag/prepare.js");

import path from "node:path";

const pdfPath = path.resolve("./assets/docs.pdf");

try {
  console.log("Starting PDF indexing...");

  const totalChunks = await indexTheDoc(pdfPath);

  console.log(`Successfully indexed ${totalChunks} chunks!`);
} catch (error) {
  console.error("PDF indexing failed:", error);
}
