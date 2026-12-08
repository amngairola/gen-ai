import { retrieveDocumentContext } from "./rag/documentService.js";

const query = "What is this document about?";

try {
  const result = await retrieveDocumentContext(query, 3, { includeSources: true });

  console.log("\nRetrieved Context:\n");
  console.log(result.context || "No relevant chunks found.");
  console.log("\nSources:", result.sources);
} catch (error) {
  console.error("Retrieval failed:", error);
}
