import test from "node:test";
import assert from "node:assert/strict";
import { buildFilter, formatPaperMatches, normalizeSubject } from "../../server/rag/ubsePaperService.js";
import { embedWithPinecone, PINECONE_EMBEDDING_DIMENSION, PINECONE_EMBEDDING_MODEL, PINECONE_INFERENCE_API_VERSION } from "../../server/rag/pineconeEmbeddingModel.js";

test("UBSE retrieval filters papers by class and canonical subject", () => {
  assert.deepEqual(buildFilter({ classLevel: "12", subject: "Maths" }), {
    board: { $eq: "UBSE" },
    classLevel: { $eq: "12" },
    subjectKey: { $eq: "mathematics" },
  });
});

test("UBSE retrieval leaves subject open when the student chooses Other", () => {
  assert.deepEqual(buildFilter({ classLevel: "10", subject: "Other" }), {
    board: { $eq: "UBSE" },
    classLevel: { $eq: "10" },
  });
});

test("subject keys handle common board paper labels", () => {
  assert.equal(normalizeSubject("Biology Theory"), "biology");
  assert.equal(normalizeSubject("Social Studies"), "social-science");
  assert.equal(normalizeSubject("हिन्दी"), "hindi");
});

test("paper retrieval output deduplicates chunks and returns source attribution", () => {
  const result = formatPaperMatches([
    { metadata: { text: "Define photosynthesis.", classLevel: "10", subject: "Science", year: 2024, medium: "English", paperTitle: "Science 2024", paperUrl: "https://example.test/paper.pdf", sourceType: "mirror" } },
    { metadata: { text: "Define photosynthesis.", classLevel: "10", subject: "Science", year: 2024, medium: "English", paperTitle: "Science 2024", paperUrl: "https://example.test/paper.pdf", sourceType: "mirror" } },
  ]);

  assert.equal(result.context, "[Class 10 · Science · 2024 · English]\nDefine photosynthesis.");
  assert.equal(result.sources.length, 1);
  assert.equal(result.sources[0].verifiedAgainstUbse, false);
});

test("UBSE embeddings use Pinecone inference at the existing index dimension", async () => {
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, options, body: JSON.parse(options.body) };
    return {
      ok: true,
      async json() {
        return { data: request.body.inputs.map(() => ({ values: new Array(768).fill(0.25) })) };
      },
    };
  };

  const vectors = await embedWithPinecone(["प्रकाश संश्लेषण क्या है?"], "passage", { fetchImpl, apiKey: "test-key" });
  assert.equal(request.url, "https://api.pinecone.io/embed");
  assert.equal(request.options.headers["X-Pinecone-Api-Version"], PINECONE_INFERENCE_API_VERSION);
  assert.equal(request.body.model, PINECONE_EMBEDDING_MODEL);
  assert.deepEqual(request.body.parameters, { input_type: "passage", dimension: 768, truncate: "END" });
  assert.equal(vectors.length, 1);
  assert.equal(vectors[0].length, PINECONE_EMBEDDING_DIMENSION);
});

test("UBSE embeddings reject invalid Pinecone responses instead of writing them", async () => {
  const fetchImpl = async () => ({ ok: true, async json() { return { data: [{ values: [0.1, 0.2] }] }; } });
  await assert.rejects(embedWithPinecone(["question"], "query", { fetchImpl, apiKey: "test-key" }), /invalid 768-dimensional embeddings/);
});
