import test from "node:test";
import assert from "node:assert/strict";
import {
  buildFilter,
  extractQueryFilters,
  formatPaperMatches,
  normalizeSubject,
  retrieveUbsePaperContext,
} from "../../server/rag/ubsePaperService.js";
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

test("extractQueryFilters parses year, class, subject, last-N-years, and section", () => {
  const f1 = extractQueryFilters("Give me questions from the 2025 Class 10 Science question paper.");
  assert.equal(f1.classLevel, "10");
  assert.equal(normalizeSubject(f1.subject), "science");
  assert.equal(f1.year, 2025);

  const f2 = extractQueryFilters("Find previous-year questions on trigonometry from the last five years", {
    classLevel: "10",
    subject: "Mathematics",
  });
  const currentYear = new Date().getUTCFullYear();
  assert.equal(f2.yearFrom, currentYear - 4);
  assert.equal(f2.yearTo, currentYear);

  const f3 = extractQueryFilters("Show Section B of the 2024 Mathematics paper");
  assert.equal(f3.section, "Section B");
  assert.equal(f3.year, 2024);
  assert.equal(normalizeSubject(f3.subject), "mathematics");
});

test("buildFilter supports year, year range, language, and section filters", () => {
  assert.deepEqual(
    buildFilter({
      classLevel: "10",
      subject: "Mathematics",
      yearFrom: 2022,
      yearTo: 2026,
      section: "Section B",
      language: "English",
    }),
    {
      board: { $eq: "UBSE" },
      classLevel: { $eq: "10" },
      subjectKey: { $eq: "mathematics" },
      year: { $gte: 2022, $lte: 2026 },
      section: { $eq: "Section B" },
      language: { $eq: "English" },
    }
  );
});

test("formatPaperMatches preserves question citations and local source attribution", () => {
  const formatted = formatPaperMatches([
    {
      metadata: {
        text: "Q4. Prove that sqrt(2) is irrational. [4 Marks]",
        classLevel: "10",
        subject: "Mathematics",
        year: 2024,
        section: "Section B",
        questionNumber: "Q4",
        marks: 4,
        pageNumber: 3,
        sourceFile: "ubse_10_math_2024.pdf",
        language: "English",
        verifiedAgainstUbse: true,
      },
    },
  ]);

  assert.match(formatted.context, /Class 10 · Mathematics · 2024 · Section B · Q4 · 4 marks · Page 3 · ubse_10_math_2024\.pdf/);
  assert.equal(formatted.sources.length, 1);
  assert.equal(formatted.sources[0].questionNumber, "Q4");
  assert.equal(formatted.sources[0].pageNumber, 3);
  assert.equal(formatted.sources[0].sourceFile, "ubse_10_math_2024.pdf");
});

test("retrieveUbsePaperContext embeds with Gemini-compatible interface and queries Pinecone with extracted filters", async () => {
  let capturedQuery;
  const mockIndex = {
    namespace(ns) {
      assert.equal(ns, "ubse_papers");
      return {
        async query(params) {
          capturedQuery = params;
          return {
            matches: [
              {
                metadata: {
                  text: "Q1. What is Ohm's law?",
                  classLevel: "10",
                  subject: "Science",
                  year: 2025,
                  questionNumber: "Q1",
                  pageNumber: 1,
                  sourceFile: "science_2025.pdf",
                },
              },
            ],
          };
        },
      };
    },
  };
  const mockEmbedder = {
    async embedQuery() {
      return new Array(768).fill(0.1);
    },
  };

  const result = await retrieveUbsePaperContext(
    "Give me Section A questions from the 2025 Class 10 Science paper",
    {},
    5,
    { index: mockIndex, embedder: mockEmbedder }
  );

  assert.equal(capturedQuery.topK, 5);
  assert.deepEqual(capturedQuery.filter, {
    board: { $eq: "UBSE" },
    classLevel: { $eq: "10" },
    subjectKey: { $eq: "science" },
    year: { $eq: 2025 },
    section: { $eq: "Section A" },
  });
  assert.match(result.context, /Q1\. What is Ohm's law\?/);
});
