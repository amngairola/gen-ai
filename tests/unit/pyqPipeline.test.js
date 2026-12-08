import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  deduplicatePaperRecords,
  discoverPapersFromPublicPage,
  inferMetadataFromText,
  normalizePaperRecord,
} from "../../server/rag/pyq/discoveryService.js";
import {
  acquirePaper,
  convertTextToPdfBuffer,
  htmlToStructuredText,
  validatePdfBuffer,
} from "../../server/rag/pyq/acquisitionService.js";
import { extractPaperContent, parseOcrPages } from "../../server/rag/pyq/extractionService.js";
import { chunkQuestionPaper } from "../../server/rag/pyq/chunkingService.js";
import { buildDeterministicVectorId } from "../../server/rag/pyq/storageService.js";
import { runPyqIngestionPipeline } from "../../server/rag/pyq/pipeline.js";
import { validateEmbeddingVectors } from "../../server/rag/embeddingModel.js";
import { classifyIntent } from "../../server/agents/orchestrator.js";

function createTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("discoveryService normalizes metadata, deduplicates, and parses official public UBSE links", async () => {
  const inferred = inferMetadataFromText("UBSE High School Class 10 Science 2025 Question Paper.pdf");
  assert.equal(inferred.classLevel, "10");
  assert.equal(inferred.subject, "Science");
  assert.equal(inferred.year, 2025);

  const deduped = deduplicatePaperRecords([
    normalizePaperRecord({
      classLevel: "10",
      subject: "Science",
      year: 2025,
      paperUrl: "https://ubse.uk.gov.in/files/class10_science_2025.pdf",
    }),
    normalizePaperRecord({
      classLevel: "10",
      subject: "Science",
      year: 2025,
      paperUrl: "https://ubse.uk.gov.in/files/class10_science_2025.pdf",
    }),
  ]);
  assert.equal(deduped.length, 1);

  const html = `
    <html><body>
      <a href="/wp-content/uploads/2024/ubse_class_12_mathematics_2024.pdf">Class 12 Mathematics Question Paper 2024</a>
      <a href="/login">Restricted Login</a>
      <a href="/about-us">About</a>
    </body></html>
  `;
  const discovered = await discoverPapersFromPublicPage("https://ubse.uk.gov.in/document-category/high-school-and-intermediate-exam/", {
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      async text() {
        return html;
      },
    }),
  });

  assert.equal(discovered.length, 1);
  assert.equal(discovered[0].classLevel, "12");
  assert.equal(discovered[0].subject, "Mathematics");
  assert.equal(discovered[0].year, 2024);
  assert.equal(discovered[0].verifiedAgainstUbse, true);
});

test("HTML acquisition converts question paper HTML to structured text and valid PDF", async () => {
  const storageDir = createTempDir("pyq-acq-");
  try {
    const sampleHtml = `
      <html><head><title>UBSE Class 10 Science 2025</title></head><body>
        <h1>Section A</h1>
        <p>Q1. Define Ohm's law and state its SI unit of resistance. [2 Marks]</p>
        <table><tr><th>Substance</th><th>pH</th></tr><tr><td>Lemon juice</td><td>2.2</td></tr></table>
      </body></html>
    `;
    const structured = htmlToStructuredText(sampleHtml);
    assert.match(structured, /Section A/);
    assert.match(structured, /Q1\. Define Ohm's law/);
    assert.match(structured, /Lemon juice \| 2\.2/);

    const pdfBuf = convertTextToPdfBuffer(structured, { title: "UBSE Science 2025" });
    assert.equal(validatePdfBuffer(pdfBuf), true);

    const paper = normalizePaperRecord({
      classLevel: "10",
      subject: "Science",
      year: 2025,
      paperUrl: "https://example.edu/ubse-science-2025.html",
      filename: "ubse-science-2025.html",
    });

    const acquired = await acquirePaper(paper, {
      storageDir,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: { get: () => "text/html; charset=utf-8" },
        async arrayBuffer() {
          return Buffer.from(sampleHtml, "utf8");
        },
      }),
    });

    assert.equal(acquired.convertedFromHtml, true);
    assert.ok(acquired.pdfPath.endsWith(".pdf"));
    assert.equal(fs.existsSync(acquired.pdfPath), true);
    assert.equal(validatePdfBuffer(fs.readFileSync(acquired.pdfPath)), true);
    assert.match(acquired.preservedText, /Q1\. Define Ohm's law/);
  } finally {
    fs.rmSync(storageDir, { recursive: true, force: true });
  }
});

test("extractionService extracts real PDFs and falls back to Gemini OCR on scanned PDFs", async () => {
  const storageDir = createTempDir("pyq-ext-");
  try {
    const pdfPath = path.join(storageDir, "sample_math_2024.pdf");
    const pdfBuffer = convertTextToPdfBuffer(
      [
        "Uttarakhand Board of School Education Class 10 Mathematics Examination 2024",
        "Section B",
        "Q4. Find the roots of the quadratic equation x^2 - 5x + 6 = 0 by factorization method. [3 Marks]",
        "Q5. Prove the trigonometric identity sin^2 A + cos^2 A = 1 for acute angle A. [4 Marks]",
      ].join("\n")
    );
    fs.writeFileSync(pdfPath, pdfBuffer);

    const extracted = await extractPaperContent({
      pdfPath,
      pdfBuffer,
    });
    assert.equal(extracted.extractionMethod, "pdf_text");
    assert.ok(extracted.pages.length >= 1);
    assert.match(extracted.pages.map((p) => p.text).join("\n"), /Q4\. Find the roots/);

    // Simulated scanned PDF with near-empty embedded text triggers OCR fallback
    const ocrPages = parseOcrPages(
      "--- PAGE 1 ---\nSection A\nQ1. Scanned question on trigonometry. [2 Marks]\n--- PAGE 2 ---\nQ2. Scanned proof question. [4 Marks]"
    );
    assert.equal(ocrPages.length, 2);
    assert.equal(ocrPages[1].pageNumber, 2);

    const scannedExtracted = await extractPaperContent(
      { pdfPath, pdfBuffer: Buffer.from("%PDF-1.4\n%%EOF") },
      {
        pdfLoaderFactory: () => ({
          async load() {
            return [{ pageContent: "  ", metadata: { loc: { pageNumber: 1 } } }];
          },
        }),
        ocrRunner: async () => ({
          pages: [{ pageNumber: 1, text: "Section A\nQ1. State Gauss's theorem in electrostatics. [3 Marks]" }],
          confidence: "medium-high",
        }),
      }
    );

    assert.equal(scannedExtracted.extractionMethod, "gemini_ocr");
    assert.equal(scannedExtracted.ocrConfidence, "medium-high");
    assert.match(scannedExtracted.pages.map((p) => p.text).join("\n"), /Gauss's theorem/);
  } finally {
    fs.rmSync(storageDir, { recursive: true, force: true });
  }
});

test("chunkQuestionPaper keeps whole questions and subquestions with section and marks metadata", () => {
  const paper = normalizePaperRecord({
    board: "UBSE",
    classLevel: "10",
    subject: "Mathematics",
    year: 2024,
    language: "English",
    localPath: "ubse_10_math_2024.pdf",
  });

  const extraction = {
    extractionMethod: "pdf_text",
    ocrConfidence: "high",
    pages: [
      {
        pageNumber: 1,
        text: [
          "General Instructions: All questions are compulsory.",
          "Section A",
          "Q1. Solve 2x + 3 = 11. [1 Mark]",
          "Q2. Evaluate:",
          "(a) sin 30 + cos 60",
          "(b) tan 45",
          "OR",
          "Find the value of sec^2 45 - tan^2 45. [2 Marks]",
          "Section B",
          "Q3. Prove that sqrt(3) is irrational. [4 Marks]",
        ].join("\n"),
      },
    ],
  };

  const chunks = chunkQuestionPaper(extraction, paper);
  assert.ok(chunks.length >= 3);

  const q2 = chunks.find((c) => c.metadata.questionNumber === "Q2");
  assert.ok(q2);
  assert.equal(q2.metadata.section, "Section A");
  assert.equal(q2.metadata.marks, 2);
  assert.match(q2.pageContent, /\(a\) sin 30/);
  assert.match(q2.pageContent, /OR/);

  const q3 = chunks.find((c) => c.metadata.questionNumber === "Q3");
  assert.ok(q3);
  assert.equal(q3.metadata.section, "Section B");
  assert.equal(q3.metadata.marks, 4);
  assert.equal(q3.metadata.sourceFile, "ubse_10_math_2024.pdf");
});

test("validateEmbeddingVectors enforces 768D non-zero vectors", () => {
  const valid = validateEmbeddingVectors([new Array(768).fill(0.05)], 1);
  assert.equal(valid.length, 1);

  assert.throws(() => validateEmbeddingVectors([new Array(10).fill(0.1)], 1), /768/);
  assert.throws(() => validateEmbeddingVectors([new Array(768).fill(0)], 1), /Invalid 768-dimensional/);
});

test("runPyqIngestionPipeline deduplicates, indexes, skips unchanged runs, and supports reingest", async () => {
  const tmpDir = createTempDir("pyq-pipe-");
  try {
    const htmlFile = path.join(tmpDir, "ubse_10_science_2025.html");
    fs.writeFileSync(
      htmlFile,
      `
      <html><body>
        <h2>Section A</h2>
        <p>Q1. Write the balanced chemical equation for photosynthesis. [2 Marks]</p>
        <h2>Section B</h2>
        <p>Q2. Explain refraction of light through a glass prism. [4 Marks]</p>
      </body></html>
      `,
      "utf8"
    );

    const statusPath = path.join(tmpDir, "ingestion-status.json");
    const storageDir = path.join(tmpDir, "downloads");
    const storedVectors = new Map();
    const deletedIds = [];

    const mockIndex = {
      namespace(ns) {
        assert.equal(ns, "ubse_papers");
        return {
          async upsert(records) {
            for (const rec of records) {
              storedVectors.set(rec.id, rec);
            }
          },
          async deleteMany(ids) {
            deletedIds.push(...ids);
            for (const id of ids) storedVectors.delete(id);
          },
        };
      },
    };

    const mockEmbedder = {
      async embedDocumentsStrict(texts) {
        return texts.map(() => new Array(768).fill(0.12));
      },
    };

    const rawInputs = [
      {
        filePath: htmlFile,
        filename: "ubse_10_science_2025.html",
        classLevel: "10",
        subject: "Science",
        year: 2025,
        language: "English",
      },
      // Duplicate entry should be deduplicated automatically
      {
        filePath: htmlFile,
        filename: "ubse_10_science_2025.html",
        classLevel: "10",
        subject: "Science",
        year: 2025,
        language: "English",
      },
    ];

    const firstRun = await runPyqIngestionPipeline(rawInputs, {
      ingest: true,
      statusPath,
      storageDir,
      deps: { index: mockIndex, embedder: mockEmbedder },
    });

    assert.equal(firstRun.totalDiscovered, 1);
    assert.equal(firstRun.processed, 1);
    assert.equal(firstRun.skippedUnchanged, 0);
    assert.equal(firstRun.failed, 0);
    assert.ok(firstRun.vectorsUpserted >= 2);
    assert.equal(storedVectors.size, firstRun.vectorsUpserted);

    const secondRun = await runPyqIngestionPipeline(rawInputs, {
      ingest: true,
      statusPath,
      storageDir,
      deps: { index: mockIndex, embedder: mockEmbedder },
    });

    assert.equal(secondRun.processed, 0);
    assert.equal(secondRun.skippedUnchanged, 1);
    assert.equal(secondRun.vectorsUpserted, 0);

    const reingestRun = await runPyqIngestionPipeline(rawInputs, {
      ingest: true,
      reingest: true,
      statusPath,
      storageDir,
      deps: { index: mockIndex, embedder: mockEmbedder },
    });

    assert.equal(reingestRun.processed, 1);
    assert.ok(deletedIds.length >= 2);
    assert.equal(storedVectors.size, reingestRun.vectorsUpserted);

    // Verify deterministic vector ID format
    const deterministicId = buildDeterministicVectorId(
      { documentId: "paper-1" },
      { pageContent: "Q1. Test", chunkIndex: 0, metadata: { pageNumber: 1, questionNumber: "Q1" } },
      0
    );
    assert.match(deterministicId, /^ubse-[a-f0-9]{32}$/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("orchestrator routes explicit PYQ queries to UBSE_STUDENT_RAG even without pre-selected classLevel", () => {
  assert.equal(classifyIntent("Show Section B of the 2024 Mathematics paper", {}), "UBSE_STUDENT_RAG");
  assert.equal(
    classifyIntent("Find previous-year questions on trigonometry from the last five years", {}),
    "UBSE_STUDENT_RAG"
  );
  assert.equal(classifyIntent("List repeated questions in Class 10 Science question paper", {}), "UBSE_STUDENT_RAG");
});
