import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizePaperRecord, deduplicatePaperRecords } from "./discoveryService.js";
import { acquirePaper, DEFAULT_PYQ_STORAGE_DIR } from "./acquisitionService.js";
import { extractPaperContent } from "./extractionService.js";
import { chunkQuestionPaper } from "./chunkingService.js";
import { storePaperChunks } from "./storageService.js";
import { logger } from "../../utils/logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_STATUS_PATH = path.resolve(__dirname, "../../data/ubse-papers/ingestion-status.json");

export async function loadIngestionStatus(statusPath = DEFAULT_STATUS_PATH) {
  try {
    const raw = await fs.readFile(statusPath, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : { documents: {} };
  } catch {
    return { documents: {} };
  }
}

export async function saveIngestionStatus(statusData, statusPath = DEFAULT_STATUS_PATH) {
  await fs.mkdir(path.dirname(statusPath), { recursive: true });
  await fs.writeFile(statusPath, JSON.stringify(statusData, null, 2), "utf8");
}

/**
 * Runs the complete PYQ ingestion pipeline across a list of normalized paper entries.
 * Supports dry-run/estimate mode (`ingest: false`), deduplication by SHA-256 hash,
 * forced re-ingestion (`reingest: true`), and status persistence.
 */
export async function runPyqIngestionPipeline(
  rawPapers = [],
  {
    ingest = false,
    reingest = false,
    statusPath = DEFAULT_STATUS_PATH,
    storageDir = DEFAULT_PYQ_STORAGE_DIR,
    defaults = {},
    deps = {},
  } = {}
) {
  const acquireFn = deps.acquirePaper || acquirePaper;
  const extractFn = deps.extractPaperContent || extractPaperContent;
  const chunkFn = deps.chunkQuestionPaper || chunkQuestionPaper;
  const storeFn = deps.storePaperChunks || storePaperChunks;

  const normalizedPapers = deduplicatePaperRecords(
    rawPapers.map((p) => (p.documentId ? p : normalizePaperRecord(p, defaults)))
  );

  const statusStore = await loadIngestionStatus(statusPath);
  if (!statusStore.documents) statusStore.documents = {};

  const stats = {
    totalDiscovered: normalizedPapers.length,
    processed: 0,
    skippedUnchanged: 0,
    failed: 0,
    totalChunks: 0,
    vectorsUpserted: 0,
    errors: [],
    results: [],
  };

  for (const paper of normalizedPapers) {
    try {
      const acquired = await acquireFn(paper, {
        storageDir,
        ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}),
      });
      const existingRecord = statusStore.documents[paper.documentId];

      if (
        ingest &&
        !reingest &&
        existingRecord &&
        existingRecord.status === "indexed" &&
        existingRecord.hash === acquired.contentHash
      ) {
        stats.skippedUnchanged += 1;
        stats.results.push({
          documentId: paper.documentId,
          title: paper.title,
          status: "skipped_unchanged",
          chunkCount: existingRecord.chunkCount,
        });
        continue;
      }

      const extracted = await extractFn(acquired, {
        ...(deps.pdfLoaderFactory ? { pdfLoaderFactory: deps.pdfLoaderFactory } : {}),
        ...(deps.ocrRunner ? { ocrRunner: deps.ocrRunner } : {}),
      });
      const chunks = chunkFn(extracted, paper);
      stats.totalChunks += chunks.length;

      if (!ingest) {
        stats.processed += 1;
        stats.results.push({
          documentId: paper.documentId,
          title: paper.title,
          status: "estimated",
          pages: extracted.pages.length,
          chunkCount: chunks.length,
          extractionMethod: extracted.extractionMethod,
          ocrConfidence: extracted.ocrConfidence,
        });
        continue;
      }

      const stored = await storeFn(paper, chunks, {
        previousVectorIds: existingRecord?.vectorIds || [],
        ...(deps.index ? { index: deps.index } : {}),
        ...(deps.embedder ? { embedder: deps.embedder } : {}),
        ...(deps.namespaceName ? { namespaceName: deps.namespaceName } : {}),
      });

      stats.processed += 1;
      stats.vectorsUpserted += stored.upsertedCount;

      statusStore.documents[paper.documentId] = {
        documentId: paper.documentId,
        title: paper.title,
        source: paper.sourceUrl || paper.localPath,
        sourceFile: paper.sourceFile,
        classLevel: paper.classLevel,
        subject: paper.subject,
        year: paper.year,
        language: paper.language,
        hash: acquired.contentHash,
        status: "indexed",
        extractionMethod: extracted.extractionMethod,
        ocrConfidence: extracted.ocrConfidence,
        chunkCount: chunks.length,
        vectorIds: stored.vectorIds,
        ingestedAt: new Date().toISOString(),
      };

      stats.results.push({
        documentId: paper.documentId,
        title: paper.title,
        status: "indexed",
        chunkCount: chunks.length,
        upsertedCount: stored.upsertedCount,
        extractionMethod: extracted.extractionMethod,
      });
    } catch (error) {
      logger.error("PYQ ingestion failed for document", {
        documentId: paper.documentId,
        title: paper.title,
        error: error.message,
      });
      stats.failed += 1;
      stats.errors.push({
        documentId: paper.documentId,
        title: paper.title,
        source: paper.downloadUrl || paper.localPath,
        error: error.message,
      });

      if (ingest) {
        statusStore.documents[paper.documentId] = {
          ...(statusStore.documents[paper.documentId] || {}),
          documentId: paper.documentId,
          title: paper.title,
          source: paper.sourceUrl || paper.localPath,
          status: "failed",
          error: error.message,
          updatedAt: new Date().toISOString(),
        };
      }
    }
  }

  if (ingest) {
    await saveIngestionStatus(statusStore, statusPath);
  }

  return stats;
}
