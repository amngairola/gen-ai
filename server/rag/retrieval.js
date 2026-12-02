import vectorStore from "../config/vectorStore.js";

export async function retrieveContext(query) {
  // Search Pinecone for the 3 most relevant chunks
  const results = await vectorStore.similaritySearch(query, 3);

  // Extract text from retrieved chunks
  const context = results.map((doc) => doc.pageContent).join("\n\n");

  return context;
}
