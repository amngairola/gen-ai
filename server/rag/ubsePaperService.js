import pineconeIndex from "../config/pineconeClient.js";
import { ubseEmbeddings } from "./pineconeEmbeddingModel.js";
import { logger } from "../utils/logger.js";

export const UBSE_PAPERS_NAMESPACE = "ubse_papers";
const PAPER_TOP_K = 8;

export function buildFilter(studyContext = {}) {
  const filter = { board: { $eq: "UBSE" } };
  if (["10", "12"].includes(String(studyContext.classLevel || ""))) {
    filter.classLevel = { $eq: String(studyContext.classLevel) };
  }
  if (studyContext.subject?.trim() && normalizeSubject(studyContext.subject) !== "other") {
    filter.subjectKey = { $eq: normalizeSubject(studyContext.subject) };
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
    const paperLabel = [
      `Class ${metadata.classLevel}`,
      metadata.subject,
      metadata.year,
      metadata.medium,
    ].filter(Boolean).join(" · ");
    context.push(`[${paperLabel}]\n${content}`);
    if (metadata.paperUrl && !sources.some((source) => source.url === metadata.paperUrl)) {
      sources.push({
        title: metadata.paperTitle || paperLabel,
        url: metadata.paperUrl,
        year: metadata.year,
        classLevel: metadata.classLevel,
        subject: metadata.subject,
        sourceType: metadata.sourceType || "mirror",
        verifiedAgainstUbse: Boolean(metadata.verifiedAgainstUbse),
      });
    }
  }

  return { context: context.join("\n\n---\n\n"), sources };
}

export async function retrieveUbsePaperContext(query, studyContext = {}, topK = PAPER_TOP_K) {
  if (!pineconeIndex) return { context: "", sources: [] };

  try {
    const vector = await ubseEmbeddings.embedQuery(query);

    const namespace = pineconeIndex.namespace(UBSE_PAPERS_NAMESPACE);
    const response = await namespace.query({
      vector,
      topK,
      includeMetadata: true,
      filter: buildFilter(studyContext),
    });

    return formatPaperMatches(response.matches || []);
  } catch (error) {
    logger.warn("UBSE paper retrieval failed", { error: error.message });
    return { context: "", sources: [] };
  }
}
