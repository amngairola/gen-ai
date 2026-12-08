import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { logger } from "../../utils/logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_PYQ_STORAGE_DIR = path.resolve(__dirname, "../../data/ubse-papers/downloads");
const MAX_DOCUMENT_BYTES = 40 * 1024 * 1024; // 40 MB

const HTML_ENTITIES = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&ndash;": "-",
  "&mdash;": "--",
  "&times;": "x",
  "&divide;": "/",
  "&plusmn;": "+/-",
  "&deg;": " deg ",
};

export function decodeHtmlEntities(text = "") {
  return text
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|ndash|mdash|times|divide|plusmn|deg|#39);/gi, (m) => HTML_ENTITIES[m.toLowerCase()] || m)
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Extracts structured plain text from HTML while preserving headings, lists,
 * question numbering, and table rows.
 */
export function htmlToStructuredText(html = "") {
  const cleaned = String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, "");

  const withBlocks = cleaned
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|section|article|h[1-6]|li|blockquote|pre)>/gi, "\n")
    .replace(/<h[1-6][^>]*>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/tr>/gi, "\n")
    .replace(/<\/(?:td|th)>/gi, " | ")
    .replace(/<[^>]+>/g, " ");

  const decoded = decodeHtmlEntities(withBlocks);

  return decoded
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").replace(/\s*\|\s*$/, "").trim())
    .filter((line, idx, arr) => line !== "" || (idx > 0 && arr[idx - 1] !== ""))
    .join("\n")
    .trim();
}

function escapePdfString(text) {
  // Replace non-Latin1 characters with '?' inside Type1 Helvetica stream while keeping full UTF-8 separately
  return text
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapLines(text, maxChars = 88) {
  const output = [];
  for (const rawLine of String(text).split("\n")) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      output.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = "";
    for (const word of words) {
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= maxChars) {
        current += ` ${word}`;
      } else {
        output.push(current);
        current = word;
      }
    }
    if (current) output.push(current);
  }
  return output;
}

/**
 * Generates a valid, multi-page %PDF-1.4 Buffer from structured text using zero external dependencies.
 */
export function convertTextToPdfBuffer(text, { title = "Question Paper" } = {}) {
  const lines = wrapLines(text, 88);
  const linesPerPage = 46;
  const pageChunks = [];

  for (let i = 0; i < Math.max(1, lines.length); i += linesPerPage) {
    pageChunks.push(lines.slice(i, i + linesPerPage));
  }

  // Object 1: Catalog, Object 2: Pages, Object 3: Font (Helvetica), then per-page [PageObj, ContentObj]
  const objects = [];
  const pageObjectIds = [];
  let nextObjId = 4;

  for (const pageLines of pageChunks) {
    const pageObjId = nextObjId++;
    const contentObjId = nextObjId++;
    pageObjectIds.push(pageObjId);

    const streamCommands = ["BT", "/F1 10 Tf", "50 790 Td", "14 TL"];
    for (const line of pageLines) {
      streamCommands.push(`(${escapePdfString(line)}) Tj T*`);
    }
    streamCommands.push("ET");
    const streamBody = streamCommands.join("\n");

    objects.push({
      id: pageObjId,
      body: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjId} 0 R >>`,
    });
    objects.push({
      id: contentObjId,
      body: `<< /Length ${Buffer.byteLength(streamBody, "ascii")} >>\nstream\n${streamBody}\nendstream`,
    });
  }

  const allObjects = [
    { id: 1, body: "<< /Type /Catalog /Pages 2 0 R >>" },
    { id: 2, body: `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageObjectIds.length} >>` },
    { id: 3, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>" },
    ...objects,
  ].sort((a, b) => a.id - b.id);

  let pdf = "%PDF-1.4\n";
  const offsets = [0];

  for (const obj of allObjects) {
    offsets.push(Buffer.byteLength(pdf, "ascii"));
    pdf += `${obj.id} 0 obj\n${obj.body}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, "ascii");
  pdf += `xref\n0 ${allObjects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= allObjects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${allObjects.length + 1} /Root 1 0 R /Info << /Title (${escapePdfString(title)}) >> >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, "ascii");
}

export function validatePdfBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 32) {
    throw new Error("PDF validation failed: empty or truncated file.");
  }
  if (buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new Error("PDF validation failed: missing %PDF- header.");
  }
  const tail = buffer.subarray(Math.max(0, buffer.length - 1024)).toString("ascii");
  if (!tail.includes("%%EOF")) {
    throw new Error("PDF validation failed: missing %%EOF trailer.");
  }
  return true;
}

export function sha256Buffer(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

/**
 * Acquires a question paper from a local path or public URL.
 * Converts HTML/text documents to valid PDFs while preserving UTF-8 text when needed.
 */
export async function acquirePaper(
  paper,
  { storageDir = DEFAULT_PYQ_STORAGE_DIR, fetchImpl = fetch } = {}
) {
  await fs.mkdir(storageDir, { recursive: true });

  let rawBuffer;
  let contentType = "";
  let originalExt = "";

  if (paper.localPath) {
    const absPath = path.resolve(paper.localPath);
    rawBuffer = await fs.readFile(absPath);
    originalExt = path.extname(absPath).toLowerCase();
  } else if (paper.downloadUrl) {
    logger.info("Downloading UBSE paper", { title: paper.title, url: paper.downloadUrl });
    const response = await fetchImpl(paper.downloadUrl, {
      redirect: "follow",
      signal: AbortSignal.timeout(30_000),
      headers: {
        "User-Agent": "PragyaAI-Educational-Indexer/1.0",
      },
    });
    if (!response.ok) {
      throw new Error(`Download failed (HTTP ${response.status}) for ${paper.title}`);
    }
    contentType = (response.headers.get("content-type") || "").toLowerCase();
    rawBuffer = Buffer.from(await response.arrayBuffer());
    originalExt = path.extname(new URL(paper.downloadUrl).pathname).toLowerCase();
  } else {
    throw new Error("Paper requires either localPath or downloadUrl.");
  }

  if (rawBuffer.length > MAX_DOCUMENT_BYTES) {
    throw new Error(`Document exceeds 40 MB size limit: ${paper.title}`);
  }

  const contentHash = sha256Buffer(rawBuffer);
  const safeBaseName = `${paper.documentId || contentHash.slice(0, 12)}`;
  const isNativePdf =
    rawBuffer.subarray(0, 5).toString("ascii") === "%PDF-" ||
    (originalExt === ".pdf" && !contentType.includes("text/html"));

  if (isNativePdf) {
    validatePdfBuffer(rawBuffer);
    const pdfPath = paper.localPath
      ? path.resolve(paper.localPath)
      : path.join(storageDir, `${safeBaseName}.pdf`);

    if (!paper.localPath) {
      await fs.writeFile(pdfPath, rawBuffer);
    }

    return {
      pdfPath,
      originalPath: pdfPath,
      convertedFromHtml: false,
      contentHash,
      preservedText: null,
      bytes: rawBuffer.length,
    };
  }

  const isHtml =
    contentType.includes("text/html") ||
    originalExt === ".html" ||
    originalExt === ".htm" ||
    /<!doctype html|<html/i.test(rawBuffer.subarray(0, 512).toString("utf8"));

  const isPlainText =
    contentType.includes("text/plain") ||
    originalExt === ".txt" ||
    originalExt === ".md";

  if (!isHtml && !isPlainText) {
    throw new Error(`Unsupported document format (${contentType || originalExt || "unknown"}) for ${paper.title}`);
  }

  const rawText = rawBuffer.toString("utf8");
  const structuredText = isHtml ? htmlToStructuredText(rawText) : rawText.trim();
  if (!structuredText) {
    throw new Error(`Extracted text from ${paper.title} is empty.`);
  }

  const originalPath = paper.localPath
    ? path.resolve(paper.localPath)
    : path.join(storageDir, `${safeBaseName}${isHtml ? ".html" : ".txt"}`);
  if (!paper.localPath) {
    await fs.writeFile(originalPath, rawBuffer);
  }

  const pdfBuffer = convertTextToPdfBuffer(structuredText, { title: paper.title });
  validatePdfBuffer(pdfBuffer);
  const pdfPath = path.join(storageDir, `${safeBaseName}.pdf`);
  await fs.writeFile(pdfPath, pdfBuffer);

  return {
    pdfPath,
    originalPath,
    convertedFromHtml: true,
    contentHash,
    preservedText: structuredText,
    bytes: pdfBuffer.length,
  };
}
