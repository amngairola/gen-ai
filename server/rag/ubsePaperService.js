import pineconeIndex from "../config/pineconeClient.js";
import { embeddings } from "./embeddingModel.js";
import { logger } from "../utils/logger.js";

export const UBSE_PAPERS_NAMESPACE = "ubse_papers";
const PAPER_TOP_K = 8;

const WORD_NUMBER_MAP = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

function parseYearCount(token) {
  if (!token) return null;
  const lower = String(token).toLowerCase().trim();
  if (/^\d+$/.test(lower)) return Number(lower);
  return WORD_NUMBER_MAP[lower] || null;
}

export function extractQueryFilters(query = "", studyContext = {}) {
  const q = String(query || "");
  const merged = { ...studyContext };

  if (!["10", "12"].includes(String(merged.classLevel || ""))) {
    const classMatch = q.match(/\bclass\s*(10|12)\b/i) || q.match(/\b(10|12)(?:th)?\s+board\b/i);
    if (classMatch) {
      merged.classLevel = classMatch[1];
    }
  }

  if (!merged.subject?.trim()) {
    const knownSubjects = [
      "social science",
      "computer science",
      "political science",
      "mathematics",
      "maths",
      "science",
      "physics",
      "chemistry",
      "biology",
      "english",
      "hindi",
      "history",
      "geography",
      "economics",
      "accountancy",
      "business studies",
    ];
    const lowerQ = q.toLowerCase();
    const matchedSubject = knownSubjects.find((s) => new RegExp(`\\b${s.replace(/\s+/g, "\\s+")}\\b`, "i").test(lowerQ));
    if (matchedSubject) {
      merged.subject = matchedSubject;
    }
  }

  if (!merged.year && !merged.yearFrom) {
    const rangeMatch = q.match(/\b(?:last|past)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+years?\b/i);
    const count = parseYearCount(rangeMatch?.[1]);
    if (count && count > 0) {
      const currentYear = new Date().getUTCFullYear();
      merged.yearTo = currentYear;
      merged.yearFrom = currentYear - count + 1;
    } else {
      const explicitYears = [...q.matchAll(/\b(20\d{2})\b/g)].map((m) => Number(m[1]));
      if (explicitYears.length === 1) {
        merged.year = explicitYears[0];
      } else if (explicitYears.length > 1) {
        merged.yearFrom = Math.min(...explicitYears);
        merged.yearTo = Math.max(...explicitYears);
      }
    }
  }

  if (!merged.section) {
    const sectionMatch = q.match(/\bsection\s*[-–:]?\s*([A-Z])\b/i);
    if (sectionMatch) {
      merged.section = `Section ${sectionMatch[1].toUpperCase()}`;
    }
  }

  if (!merged.language) {
    if (/\bhindi\s+(?:medium|version)\b/i.test(q)) {
      merged.language = "Hindi";
    } else if (/\benglish\s+(?:medium|version)\b/i.test(q)) {
      merged.language = "English";
    }
  }

  return merged;
}

export function buildFilter(studyContext = {}) {
  const filter = { board: { $eq: "UBSE" } };
  if (["10", "12"].includes(String(studyContext.classLevel || ""))) {
    filter.classLevel = { $eq: String(studyContext.classLevel) };
  }
  if (studyContext.subject?.trim() && normalizeSubject(studyContext.subject) !== "other") {
    filter.subjectKey = { $eq: normalizeSubject(studyContext.subject) };
  }
  if (Number.isFinite(Number(studyContext.year)) && Number(studyContext.year) > 1990) {
    filter.year = { $eq: Number(studyContext.year) };
  } else if (studyContext.yearFrom || studyContext.yearTo) {
    const yearFilter = {};
    if (Number.isFinite(Number(studyContext.yearFrom))) {
      yearFilter.$gte = Number(studyContext.yearFrom);
    }
    if (Number.isFinite(Number(studyContext.yearTo))) {
      yearFilter.$lte = Number(studyContext.yearTo);
    }
    if (Object.keys(yearFilter).length > 0) {
      filter.year = yearFilter;
    }
  }
  if (studyContext.section?.trim()) {
    filter.section = { $eq: String(studyContext.section).trim() };
  }
  const lang = String(studyContext.language || "").trim();
  if (lang && !["auto", "bilingual"].includes(lang.toLowerCase())) {
    filter.language = { $eq: lang };
  }
  return filter;
}

export function normalizeSubject(subject = "") {
  const key = subject.normalize("NFC").trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, "-").replace(/^-|-$/g, "");
  const aliases = {
    math: "mathematics",
    maths: "mathematics",
    "biology-theory": "biology",
    "social-sciences": "social-science",
    "social-studies": "social-science",
    "हिन्दी": "hindi",
    "हिंदी": "hindi",
    "अंग्रेज़ी": "english",
    "अंग्रेजी": "english",
  };
  return aliases[key] || key;
}

export function formatPaperMatches(matches = []) {
  const seen = new Set();
  const sources = [];
  const context = [];

  for (const match of matches) {
    const metadata = match.metadata || {};
    const content = String(metadata.text || "").trim();
    if (!content || seen.has(content)) continue;
    seen.add(content);
    const pageNumber = metadata.pageNumber ?? metadata.page ?? null;
    const paperLabel = [
      `Class ${metadata.classLevel}`,
      metadata.subject,
      metadata.year,
      metadata.section || null,
      metadata.questionNumber ? `Q${String(metadata.questionNumber).replace(/^Q/i, "")}` : null,
      metadata.marks ? `${metadata.marks} marks` : null,
      pageNumber ? `Page ${pageNumber}` : null,
      metadata.sourceFile || null,
      metadata.medium || metadata.language || null,
    ].filter(Boolean).join(" · ");
    context.push(`[${paperLabel}]\n${content}`);
    const sourceKey = metadata.paperUrl || metadata.sourceFile || metadata.paperTitle || paperLabel;
    if (sourceKey && !sources.some((source) => (source.url || source.sourceFile || source.title) === sourceKey)) {
      sources.push({
        title: metadata.paperTitle || paperLabel,
        url: metadata.paperUrl || null,
        sourceFile: metadata.sourceFile || null,
        year: metadata.year,
        classLevel: metadata.classLevel,
        subject: metadata.subject,
        section: metadata.section || null,
        questionNumber: metadata.questionNumber || null,
        marks: metadata.marks || null,
        pageNumber,
        language: metadata.language || metadata.medium || null,
        sourceType: metadata.sourceType || "mirror",
        verifiedAgainstUbse: Boolean(metadata.verifiedAgainstUbse),
      });
    }
  }

  return { context: context.join("\n\n---\n\n"), sources };
}

export async function retrieveUbsePaperContext(query, studyContext = {}, topK = PAPER_TOP_K, options = {}) {
  const index = options.index !== undefined ? options.index : pineconeIndex;
  const embedder = options.embedder || embeddings;
  if (!index) return { context: "", sources: [] };

  try {
    const vector = await embedder.embedQuery(query);
    const effectiveFilters = extractQueryFilters(query, studyContext);
    const filter = buildFilter(effectiveFilters);

    const namespace = index.namespace(UBSE_PAPERS_NAMESPACE);
    const response = await namespace.query({
      vector,
      topK,
      includeMetadata: true,
      filter,
    });

    return formatPaperMatches(response.matches || []);
  } catch (error) {
    logger.warn("UBSE paper retrieval failed", { error: error.message });
    return { context: "", sources: [] };
  }
}
