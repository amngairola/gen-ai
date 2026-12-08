const MAX_TOKENS_PER_CHUNK = 450;
const OVERLAP_TOKENS = 40;
const CHARS_PER_TOKEN = 3.5;
const MAX_CHARS_PER_CHUNK = Math.floor(MAX_TOKENS_PER_CHUNK * CHARS_PER_TOKEN);
const OVERLAP_CHARS = Math.floor(OVERLAP_TOKENS * CHARS_PER_TOKEN);

const SECTION_REGEX = /^(?:#+\s*)?(?:SECTION|PART|खण्ड|खंड|भाग)[\s\-:]*([A-Z0-9\u0900-\u097F]+(?:\s*[-–]\s*[^\n]{1,40})?)/i;

// Matches top-level question numbers while ignoring subquestions like (a), (i), (ii)
const QUESTION_START_REGEX =
  /^(?:Q\.?\s*(\d+[A-Z]?)\s*[.):-]?|Question\s+(\d+[A-Z]?)\s*[.):-]?|(\d{1,2})\s*[.)]|प्रश्न\s*(\d+)\s*[.):-]?|प्र\.?\s*(\d+)\s*[.):-]?)\s+(.*)$/i;

function extractMarks(text = "") {
  const match =
    text.match(/[\[(]\s*(\d{1,2})\s*(?:marks?|अंक|M)\s*[\])]/i) ||
    text.match(/[\[(]\s*\d+\s*(?:\+\s*\d+)+\s*=\s*(\d{1,2})\s*(?:marks?|अंक|M)?\s*[\])]/i) ||
    text.match(/\b(\d{1,2})\s*(?:marks?|अंक)\b/i) ||
    text.match(/(?:^|\s)[\[(]\s*(\d{1,2})\s*[\])]\s*$/m);

  return match ? Number(match[1]) : null;
}

function splitOversizedQuestion(text, maxChars = MAX_CHARS_PER_CHUNK, overlapChars = OVERLAP_CHARS) {
  if (text.length <= maxChars) return [text];

  const parts = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + maxChars, text.length);
    if (end < text.length) {
      const lastNewline = text.lastIndexOf("\n", end);
      const lastSpace = text.lastIndexOf(" ", end);
      if (lastNewline > start + maxChars * 0.5) end = lastNewline;
      else if (lastSpace > start + maxChars * 0.5) end = lastSpace;
    }
    parts.push(text.slice(start, end).trim());
    if (end >= text.length) break;
    start = Math.max(end - overlapChars, start + 1);
  }
  return parts.filter(Boolean);
}

/**
 * Intelligently chunks extracted question paper pages into question-level chunks.
 * Preserves section headings, question numbers, subquestions, marks, and page numbers.
 */
export function chunkQuestionPaper(extractionResult, paperMeta) {
  const pages = extractionResult?.pages || [];
  if (pages.length === 0) return [];

  const blocks = [];
  let currentSection = "General";
  let currentBlock = null;

  const flushBlock = () => {
    if (currentBlock && currentBlock.lines.length > 0) {
      const text = currentBlock.lines.join("\n").trim();
      if (text.length > 10) {
        blocks.push({
          ...currentBlock,
          text,
        });
      }
    }
    currentBlock = null;
  };

  for (const page of pages) {
    const lines = String(page.text || "")
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((l) => l.trimEnd());

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        if (currentBlock) currentBlock.lines.push("");
        continue;
      }

      // Check for Section heading
      const secMatch = line.match(SECTION_REGEX);
      if (secMatch && line.length <= 80) {
        flushBlock();
        currentSection = line.replace(/^#+\s*/, "").trim();
        continue;
      }

      // Check for top-level Question boundary
      const qMatch = line.match(QUESTION_START_REGEX);
      if (qMatch) {
        const qNumToken = qMatch[1] || qMatch[2] || qMatch[3] || qMatch[4] || qMatch[5];
        flushBlock();
        currentBlock = {
          questionNumber: `Q${qNumToken}`,
          section: currentSection,
          pageNumber: page.pageNumber,
          lines: [line],
        };
        continue;
      }

      // Preamble / General Instructions before Q1
      if (!currentBlock) {
        currentBlock = {
          questionNumber: "Instructions",
          section: currentSection,
          pageNumber: page.pageNumber,
          lines: [line],
        };
      } else {
        currentBlock.lines.push(line);
      }
    }
  }
  flushBlock();

  // Convert blocks to token-bounded chunks with rich metadata
  const chunks = [];
  for (const block of blocks) {
    const marks = extractMarks(block.text);
    const subChunks = splitOversizedQuestion(block.text);

    subChunks.forEach((content, partIdx) => {
      const prefix =
        block.section && block.section !== "General" && !content.startsWith(block.section)
          ? `[${block.section}] `
          : "";
      const fullText = `${prefix}${content}`.trim();

      chunks.push({
        pageContent: fullText,
        chunkIndex: partIdx,
        metadata: {
          board: paperMeta.board || "UBSE",
          classLevel: String(paperMeta.classLevel),
          classNumber: Number(paperMeta.classLevel),
          subject: paperMeta.subject,
          subjectKey: paperMeta.subjectKey,
          year: Number(paperMeta.year),
          examType: paperMeta.examType || "annual",
          language: paperMeta.language || paperMeta.medium || "Bilingual",
          medium: paperMeta.language || paperMeta.medium || "Bilingual",
          questionNumber: block.questionNumber,
          section: block.section,
          ...(marks !== null ? { marks } : {}),
          sourceFile: paperMeta.sourceFile,
          paperTitle: paperMeta.title,
          paperUrl: paperMeta.paperUrl || paperMeta.sourceUrl,
          sourceUrl: paperMeta.sourceUrl,
          sourceType: paperMeta.sourceType || "mirror",
          verifiedAgainstUbse: Boolean(paperMeta.verifiedAgainstUbse),
          pageNumber: block.pageNumber,
          page: block.pageNumber,
          extractionMethod: extractionResult.extractionMethod || "pdf_text",
          ocrConfidence: extractionResult.ocrConfidence || "high",
        },
      });
    });
  }

  return chunks;
}
