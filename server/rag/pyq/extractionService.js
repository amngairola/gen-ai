import fs from "node:fs/promises";
import { PDFParse } from "pdf-parse";
import { GoogleGenAI } from "@google/genai";
import { logger } from "../../utils/logger.js";

async function defaultPdfLoader(pdfPath) {
  const buffer = await fs.readFile(pdfPath);
  const parser = new PDFParse({ data: buffer });
  try {
    const parsed = await parser.getText();
    const pages = Array.isArray(parsed?.pages) && parsed.pages.length > 0
      ? parsed.pages
      : [{ text: parsed?.text || "", num: 1 }];
    return pages.map((page, idx) => ({
      pageContent: String(page.text || ""),
      metadata: {
        source: pdfPath,
        loc: { pageNumber: Number(page.num || idx + 1) },
      },
    }));
  } finally {
    await parser.destroy();
  }
}

const MIN_TOTAL_CHARS_THRESHOLD = 120;
const MIN_CHARS_PER_PAGE_THRESHOLD = 40;
const MAX_OCR_PDF_BYTES = 20 * 1024 * 1024; // 20 MB inline limit for Gemini Vision PDF OCR

/**
 * Parses Gemini Vision OCR output marked with `--- PAGE N ---` headers into page objects.
 */
export function parseOcrPages(ocrText = "") {
  const trimmed = String(ocrText).trim();
  if (!trimmed) return [];

  const pageBlocks = trimmed.split(/---\s*PAGE\s+(\d+)\s*---/i);
  if (pageBlocks.length <= 1) {
    return [{ pageNumber: 1, text: trimmed }];
  }

  const pages = [];
  for (let i = 1; i < pageBlocks.length; i += 2) {
    const pageNum = parseInt(pageBlocks[i], 10) || pages.length + 1;
    const text = (pageBlocks[i + 1] || "").trim();
    if (text) {
      pages.push({ pageNumber: pageNum, text });
    }
  }
  return pages;
}

/**
 * Performs OCR on a scanned PDF using Gemini Vision (`gemini-2.5-flash`).
 */
export async function runGeminiPdfOcr(
  pdfPath,
  { apiKey = process.env.GEMINI_API_KEY, aiClient = null } = {}
) {
  if (!apiKey && !aiClient) {
    throw new Error("Scanned PDF requires OCR, but GEMINI_API_KEY is not configured.");
  }

  const pdfBytes = await fs.readFile(pdfPath);
  if (pdfBytes.length > MAX_OCR_PDF_BYTES) {
    throw new Error("Scanned PDF exceeds 20 MB Gemini Vision OCR inline limit.");
  }

  const ai = aiClient || new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: process.env.GEMINI_VISION_MODEL || "gemini-2.5-flash",
    contents: [
      {
        role: "user",
        parts: [
          {
            text:
              "You are transcribing an Indian board examination question paper PDF.\n" +
              "Output the complete text page by page using exact markers `--- PAGE 1 ---`, `--- PAGE 2 ---`, etc.\n" +
              "Preserve all section headings, instructions, question numbers, subquestions, marks, tables (as pipe-delimited rows), mathematical expressions, and Hindi Devanagari text verbatim.\n" +
              "Describe any labeled diagrams briefly in [Diagram: ...] brackets. Do not solve the questions.",
          },
          {
            inlineData: {
              mimeType: "application/pdf",
              data: pdfBytes.toString("base64"),
            },
          },
        ],
      },
    ],
  });

  const extracted = response.text?.trim();
  if (!extracted) {
    throw new Error("Gemini Vision OCR returned empty text.");
  }

  const pages = parseOcrPages(extracted);
  return {
    pages,
    confidence: pages.length > 0 && extracted.length >= 120 ? "medium-high" : "low",
  };
}

/**
 * Extracts text per page from an acquired paper.
 * Uses UTF-8 preservedText when converted from HTML/Unicode text, PDFLoader for text PDFs,
 * and automatically falls back to Gemini Vision OCR for scanned PDFs.
 */
export async function extractPaperContent(
  acquisitionResult,
  { pdfLoaderFactory = (p) => ({ load: () => defaultPdfLoader(p) }), ocrRunner = runGeminiPdfOcr } = {}
) {
  // If converted from HTML/text with full UTF-8 (e.g. Hindi Devanagari) already preserved, split cleanly into pages
  if (acquisitionResult.convertedFromHtml && acquisitionResult.preservedText) {
    const lines = acquisitionResult.preservedText.split("\n");
    const linesPerPage = 46;
    const pages = [];
    for (let i = 0; i < lines.length; i += linesPerPage) {
      const text = lines.slice(i, i + linesPerPage).join("\n").trim();
      if (text) {
        pages.push({ pageNumber: pages.length + 1, text });
      }
    }
    return {
      pages,
      extractionMethod: "html_structured",
      ocrConfidence: "high",
      totalChars: acquisitionResult.preservedText.length,
    };
  }

  const loadedDocs = await pdfLoaderFactory(acquisitionResult.pdfPath).load();
  const textPages = loadedDocs
    .map((doc, idx) => ({
      pageNumber: Number(doc.metadata?.loc?.pageNumber || idx + 1),
      text: String(doc.pageContent || "").trim(),
    }))
    .filter((p) => p.text.length > 0);

  const totalChars = textPages.reduce((sum, p) => sum + p.text.length, 0);
  const pageCount = Math.max(1, loadedDocs.length);
  const avgCharsPerPage = totalChars / pageCount;

  if (totalChars >= MIN_TOTAL_CHARS_THRESHOLD && avgCharsPerPage >= MIN_CHARS_PER_PAGE_THRESHOLD) {
    return {
      pages: textPages,
      extractionMethod: "pdf_text",
      ocrConfidence: "high",
      totalChars,
    };
  }

  // Fallback to Gemini Vision OCR for scanned PDFs
  logger.warn("PDF text extraction insufficient; falling back to Gemini Vision OCR", {
    pdfPath: acquisitionResult.pdfPath,
    totalChars,
    avgCharsPerPage,
  });

  const ocrResult = await ocrRunner(acquisitionResult.pdfPath);
  const ocrTotalChars = ocrResult.pages.reduce((sum, p) => sum + p.text.length, 0);

  return {
    pages: ocrResult.pages,
    extractionMethod: "gemini_ocr",
    ocrConfidence: ocrResult.confidence,
    totalChars: ocrTotalChars,
  };
}
