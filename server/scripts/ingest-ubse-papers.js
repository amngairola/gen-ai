import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import pineconeIndex from "../config/pineconeClient.js";
import { ubseEmbeddings } from "../rag/pineconeEmbeddingModel.js";
import { normalizeSubject, UBSE_PAPERS_NAMESPACE } from "../rag/ubsePaperService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(__dirname, "../..");
const options = new Set(process.argv.slice(2));
const manifestArg = process.argv.slice(2).find((value) => value.startsWith("--manifest="));
const manifestPath = manifestArg
  ? path.resolve(process.cwd(), manifestArg.slice("--manifest=".length))
  : path.resolve(serverRoot, "data/ubse-papers/manifest.json");
const doIngest = options.has("--ingest");
const minYear = 2017;
const maxYear = 2026;
const chunker = new RecursiveCharacterTextSplitter({ chunkSize: 500, chunkOverlap: 100 });
const TOKENS_PER_MILLION_USD = 0.16;
const MAX_PDF_BYTES = 40 * 1024 * 1024;

function hash(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function cleanPaper(paper) {
  const classLevel = String(paper.classLevel || "");
  const year = Number(paper.year);
  if (!/^(10|12)$/.test(classLevel) || year < minYear || year > maxYear) return null;
  if (!paper.subject || !paper.title || !paper.downloadUrl || !paper.sourceUrl) {
    throw new Error(`Manifest entry is missing subject/title/downloadUrl/sourceUrl (year ${year}, class ${classLevel}).`);
  }
  const sourceType = paper.sourceType === "official" ? "official" : "mirror";
  return {
    ...paper,
    board: "UBSE",
    classLevel,
    year,
    subject: String(paper.subject).trim(),
    subjectKey: normalizeSubject(String(paper.subject)),
    stream: String(paper.stream || ""),
    medium: String(paper.medium || "Bilingual"),
    sourceType,
    verifiedAgainstUbse: sourceType === "official" || Boolean(paper.verifiedAgainstUbse),
  };
}

async function fetchPdf(paper, tempDir) {
  if (paper.localPath) {
    const localPath = path.resolve(repoRoot, paper.localPath);
    return localPath;
  }

  const response = await fetch(paper.downloadUrl, { redirect: "follow" });
  if (!response.ok) throw new Error(`Download failed (${response.status}) for ${paper.title}.`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_PDF_BYTES) throw new Error(`PDF exceeds 40 MB: ${paper.title}.`);
  if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new Error(`Download is not a PDF: ${paper.title}. Check the source link or access restrictions.`);
  }

  const filePath = path.join(tempDir, `${hash(paper.downloadUrl)}.pdf`);
  await fs.writeFile(filePath, bytes);
  return filePath;
}

async function preparePaper(paper, tempDir) {
  const filePath = await fetchPdf(paper, tempDir);
  const pages = await new PDFLoader(filePath).load();
  const nonEmpty = pages.filter((page) => page.pageContent?.trim());
  if (!nonEmpty.length) throw new Error(`No extractable text in ${paper.title}; scanned papers need OCR before indexing.`);
  const preparedDocs = nonEmpty.map((page, pageIndex) => ({
    pageContent: page.pageContent,
    metadata: {
      board: paper.board,
      classLevel: paper.classLevel,
      subject: paper.subject,
      subjectKey: paper.subjectKey,
      year: paper.year,
      stream: paper.stream,
      medium: paper.medium,
      paperTitle: paper.title,
      paperUrl: paper.paperUrl || paper.sourceUrl,
      sourceUrl: paper.sourceUrl,
      sourceType: paper.sourceType,
      verifiedAgainstUbse: paper.verifiedAgainstUbse,
      page: Number(page.metadata?.loc?.pageNumber || pageIndex + 1),
    },
  }));
  const chunks = await chunker.splitDocuments(preparedDocs);
  return { pages: nonEmpty.length, chars: nonEmpty.reduce((sum, page) => sum + page.pageContent.length, 0), chunks };
}

async function main() {
  const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
  const papers = manifest.papers?.map(cleanPaper).filter(Boolean) || [];
  if (!papers.length) throw new Error(`No Class 10/12 papers for ${minYear}-${maxYear} in ${manifestPath}.`);

  if (doIngest && (!process.env.PINECONE_API_KEY || !pineconeIndex)) {
    throw new Error("UBSE ingestion requires PINECONE_API_KEY and PINECONE_INDEX_HOST.");
  }

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "ubse-papers-"));
  try {
    const prepared = [];
    let totalChars = 0;
    let totalPages = 0;
    for (let index = 0; index < papers.length; index += 1) {
      const result = await preparePaper(papers[index], tempDir);
      totalChars += result.chars;
      totalPages += result.pages;
      prepared.push(...result.chunks);
      console.log(`Parsed ${index + 1}/${papers.length}: class ${papers[index].classLevel}, ${papers[index].subject}, ${papers[index].year} — ${result.pages} text pages, ${result.chunks.length} chunks`);
    }

    // A conservative token range: lower-bound 4 characters/token, upper-bound
    // 2.5 characters/token. This intentionally avoids API token-count calls.
    const tokenLow = Math.ceil(totalChars / 4);
    const tokenHigh = Math.ceil(totalChars / 2.5);
    const highPaidUsd = (tokenHigh / 1_000_000) * TOKENS_PER_MILLION_USD;
    const estimatedStorageBytes = prepared.reduce((sum, chunk) => sum + 768 * 4 + Buffer.byteLength(chunk.pageContent) + 900, 0);

    console.log("\nUBSE ingestion estimate (no provider call or Pinecone write was made):");
    console.log(`papers=${papers.length} text_pages=${totalPages} extracted_characters=${totalChars} chunks=${prepared.length}`);
    console.log(`embedding_input_tokens_estimate=${tokenLow}-${tokenHigh}`);
    console.log(`Pinecone Inference planning estimate at $0.16/1M tokens: up to $${highPaidUsd.toFixed(4)} (verify current account pricing/quota)`);
    console.log(`Pinecone estimated vector+metadata payload: ${(estimatedStorageBytes / (1024 * 1024)).toFixed(2)} MiB; check the account plan/region for actual billed usage.`);
    if (!doIngest) {
      console.log("Estimate only. Pass --ingest after reviewing the usage estimate to embed and upsert into the dedicated namespace.");
      return;
    }

    const namespace = pineconeIndex.namespace(UBSE_PAPERS_NAMESPACE);
    const batchSize = 32;
    let upserted = 0;
    for (let index = 0; index < prepared.length; index += batchSize) {
      const batch = prepared.slice(index, index + batchSize);
      const vectors = await ubseEmbeddings.embedDocuments(batch.map((doc) => doc.pageContent));
      if (vectors.length !== batch.length || vectors.some((vector) => vector.length !== 768 || vector.every((value) => value === 0))) {
        throw new Error("Pinecone returned an invalid embedding; refusing to write this batch.");
      }

      await namespace.upsert(batch.map((doc, vectorIndex) => ({
        id: `ubse-${hash(`${doc.metadata.sourceUrl}|${doc.metadata.page}|${doc.pageContent}`)}`,
        values: vectors[vectorIndex],
        metadata: { ...doc.metadata, text: doc.pageContent },
      })));
      upserted += batch.length;
      console.log(`Upserted ${upserted}/${prepared.length} chunks in namespace ${UBSE_PAPERS_NAMESPACE}.`);
    }
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`UBSE paper task failed: ${error.message}`);
  process.exitCode = 1;
});
