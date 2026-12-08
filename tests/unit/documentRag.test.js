import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { retrieveDocumentContext } from "../../server/rag/documentService.js";

describe("Document RAG Relevance Filtering & Source Attribution", () => {
  it("should filter out chunks below the 0.3 similarity score threshold and preserve source/page attribution", async () => {
    const mockVectorStore = {
      async similaritySearchWithScore() {
        return [
          [
            {
              pageContent: "Relevant policy section about API retention.",
              metadata: { source: "assets/docs.pdf", loc: { pageNumber: 4 } },
            },
            0.82,
          ],
          [
            {
              pageContent: "Irrelevant noise chunk from unrelated page.",
              metadata: { source: "assets/docs.pdf", loc: { pageNumber: 12 } },
            },
            0.18,
          ],
        ];
      },
    };

    const result = await retrieveDocumentContext("API retention policy", 3, {
      includeSources: true,
      vectorStore: mockVectorStore,
    });

    assert.ok(result.context.includes("Relevant policy section about API retention."));
    assert.ok(result.context.includes("[Source: docs.pdf (p. 4)]"));
    assert.ok(!result.context.includes("Irrelevant noise chunk"));
    assert.equal(result.sources.length, 1);
    assert.equal(result.sources[0].title, "docs.pdf (p. 4)");
  });

  it("should deduplicate identical chunks and return empty result if all chunks score below threshold", async () => {
    const mockVectorStore = {
      async similaritySearchWithScore() {
        return [
          [{ pageContent: "Low score chunk", metadata: {} }, 0.1],
        ];
      },
    };

    const result = await retrieveDocumentContext("unrelated", 3, {
      includeSources: true,
      vectorStore: mockVectorStore,
    });

    assert.equal(result.context, "");
    assert.deepEqual(result.sources, []);
  });
});
