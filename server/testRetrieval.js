import { retrieveContext } from "./rag/retrieval.js";

const query = "What is this document about?";

try {
  const context = await retrieveContext(query);

  console.log("\nRetrieved Context:\n");
  console.log(context);
} catch (error) {
  console.error("Retrieval failed:", error);
}
