import crypto from "node:crypto";
import path from "node:path";
import { normalizeSubject } from "../ubsePaperService.js";
import { logger } from "../../utils/logger.js";

export const UBSE_OFFICIAL_SOURCES = [
  {
    name: "UBSE Old Question Papers (High School & Intermediate)",
    url: "https://ubse.uk.gov.in/document-category/high-school-and-intermediate-exam/",
    sourceType: "official",
  },
  {
    name: "UBSE Research & Syllabus / Model Question Papers",
    url: "https://ubse.uk.gov.in/",
    sourceType: "official",
  },
];

const SUBJECT_KEYWORDS = [
  { pattern: /\b(math(?:ematics)?|maths|गणित)\b/i, subject: "Mathematics" },
  { pattern: /\b(science|विज्ञान)\b/i, subject: "Science" },
  { pattern: /\b(social\s*science|social\s*studies|सामाजिक\s*विज्ञान)\b/i, subject: "Social Science" },
  { pattern: /\b(physics|भौतिक\s*विज्ञान)\b/i, subject: "Physics" },
  { pattern: /\b(chemistry|रसायन\s*विज्ञान)\b/i, subject: "Chemistry" },
  { pattern: /\b(biology|जीव\s*विज्ञान)\b/i, subject: "Biology" },
  { pattern: /\b(english|अंग्रेजी|अंग्रेज़ी)\b/i, subject: "English" },
  { pattern: /\b(hindi|हिन्दी|हिंदी)\b/i, subject: "Hindi" },
  { pattern: /\b(accountancy|लेखाशास्त्र)\b/i, subject: "Accountancy" },
  { pattern: /\b(business\s*studies|व्यवसाय\s*अध्ययन)\b/i, subject: "Business Studies" },
  { pattern: /\b(economics|अर्थशास्त्र)\b/i, subject: "Economics" },
  { pattern: /\b(history|इतिहास)\b/i, subject: "History" },
  { pattern: /\b(geography|भूगोल)\b/i, subject: "Geography" },
  { pattern: /\b(political\s*science|राजनीति\s*विज्ञान)\b/i, subject: "Political Science" },
  { pattern: /\b(sanskrit|संस्कृत)\b/i, subject: "Sanskrit" },
];

export function inferMetadataFromText(text = "", fallback = {}) {
  const combined = `${text}`;
  const classMatch =
    combined.match(/\b(?:class|कक्षा)[\s\-_]*(10|12)\b/i) ||
    combined.match(/\b(10|12)(?:th)?[\s\-_]*(?:class|board)\b/i) ||
    (combined.match(/\bhigh\s*school\b/i) ? [null, "10"] : null) ||
    (combined.match(/\bintermediate\b/i) ? [null, "12"] : null);

  const yearMatch = combined.match(/\b(201[7-9]|202[0-6])\b/);

  let detectedSubject = fallback.subject || "";
  if (!detectedSubject) {
    for (const entry of SUBJECT_KEYWORDS) {
      if (entry.pattern.test(combined)) {
        detectedSubject = entry.subject;
        break;
      }
    }
  }

  let language = fallback.language || fallback.medium || "Bilingual";
  if (!fallback.language && !fallback.medium) {
    if (/\bhindi\s+medium\b/i.test(combined)) language = "Hindi";
    else if (/\benglish\s+medium\b/i.test(combined)) language = "English";
  }

  let examType = fallback.examType || "annual";
  if (/\bcompartment|supplementary|improvement\b/i.test(combined)) examType = "compartment";
  else if (/\bsample|model\b/i.test(combined)) examType = "sample";

  return {
    classLevel: fallback.classLevel ? String(fallback.classLevel) : (classMatch ? classMatch[1] : ""),
    year: fallback.year ? Number(fallback.year) : (yearMatch ? Number(yearMatch[1]) : null),
    subject: detectedSubject,
    language,
    examType,
  };
}

/**
 * Normalizes a raw paper entry (from manifest, URL, or manual local file) into a uniform schema.
 */
export function normalizePaperRecord(raw = {}, defaults = {}) {
  const localPath = raw.localPath || raw.filePath || "";
  const downloadUrl = raw.downloadUrl || raw.paperUrl || "";
  const sourceRef = localPath || downloadUrl || raw.sourceUrl || "";
  const inferred = inferMetadataFromText(`${raw.title || ""} ${sourceRef}`, {
    classLevel: raw.classLevel || defaults.classLevel,
    year: raw.year || defaults.year,
    subject: raw.subject || defaults.subject,
    language: raw.language || raw.medium || defaults.language,
    examType: raw.examType || defaults.examType,
  });

  const classLevel = String(inferred.classLevel || "");
  const year = inferred.year ? Number(inferred.year) : null;
  const subject = String(inferred.subject || "").trim();

  if (!/^(10|12)$/.test(classLevel)) {
    throw new Error(`Paper "${raw.title || sourceRef}" must specify classLevel 10 or 12.`);
  }
  if (!subject) {
    throw new Error(`Paper "${raw.title || sourceRef}" must specify a subject.`);
  }
  if (!year || year < 2010 || year > 2030) {
    throw new Error(`Paper "${raw.title || sourceRef}" must specify a valid academic year.`);
  }
  if (!localPath && !downloadUrl) {
    throw new Error(`Paper "${raw.title || subject}" must provide either localPath or downloadUrl.`);
  }

  const sourceFile =
    raw.sourceFile ||
    raw.filename ||
    (localPath ? path.basename(localPath) : path.basename((downloadUrl || "").split("?")[0] || `${subject}_${year}.pdf`));

  const sourceType =
    raw.sourceType ||
    (downloadUrl && /ubse\.uk\.gov\.in/i.test(downloadUrl)
      ? "official"
      : localPath
        ? "local"
        : "mirror");

  const canonicalKey = localPath
    ? path.resolve(localPath)
    : (downloadUrl || raw.sourceUrl);

  const documentId =
    raw.documentId ||
    `ubse-${classLevel}-${normalizeSubject(subject)}-${year}-${crypto
      .createHash("sha256")
      .update(`${canonicalKey}|${inferred.examType}|${inferred.language}`)
      .digest("hex")
      .slice(0, 12)}`;

  return {
    documentId,
    board: raw.board || "UBSE",
    classLevel,
    classNumber: Number(classLevel),
    subject,
    subjectKey: normalizeSubject(subject),
    year,
    examType: inferred.examType || "annual",
    stream: String(raw.stream || defaults.stream || ""),
    language: inferred.language || "Bilingual",
    medium: inferred.language || "Bilingual",
    title: raw.title || `UBSE Class ${classLevel} ${subject} ${year}`,
    localPath: localPath || null,
    downloadUrl: downloadUrl || null,
    sourceUrl: raw.sourceUrl || downloadUrl || localPath,
    paperUrl: downloadUrl || raw.sourceUrl || `#${sourceFile}`,
    sourceFile,
    sourceType,
    verifiedAgainstUbse: sourceType === "official" || Boolean(raw.verifiedAgainstUbse),
  };
}

/**
 * Deduplicates paper records by canonical downloadUrl/localPath or exam identity.
 */
export function deduplicatePaperRecords(papers = []) {
  const seenSources = new Set();
  const seenIdentity = new Set();
  const unique = [];

  for (const paper of papers) {
    const srcKey = (paper.localPath || paper.downloadUrl || "").toLowerCase();
    const identityKey = `${paper.board}|${paper.classLevel}|${paper.subjectKey}|${paper.year}|${paper.examType}|${paper.language}`.toLowerCase();

    if ((srcKey && seenSources.has(srcKey)) || seenIdentity.has(identityKey)) {
      continue;
    }
    if (srcKey) seenSources.add(srcKey);
    seenIdentity.add(identityKey);
    unique.push(paper);
  }

  return unique;
}

/**
 * Discovers publicly linked PDF/HTML question papers from an official UBSE/educational index page.
 * Does not bypass login gates, CAPTCHAs, or restricted endpoints.
 */
export async function discoverPapersFromPublicPage(
  pageUrl,
  { fetchImpl = fetch, defaults = {}, includeSample = false } = {}
) {
  logger.info("Discovering public UBSE paper links", { pageUrl });

  const response = await fetchImpl(pageUrl, {
    redirect: "follow",
    signal: AbortSignal.timeout(20_000),
    headers: {
      "User-Agent": "PragyaAI-Educational-Indexer/1.0 (+public-archive)",
      Accept: "text/html,application/xhtml+xml",
    },
  });

  if (!response.ok) {
    throw new Error(`Discovery fetch failed (${response.status}) for ${pageUrl}`);
  }

  const html = await response.text();
  const linkRegex = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const discovered = [];
  let match;

  while ((match = linkRegex.exec(html)) !== null) {
    const rawHref = match[1].trim();
    const anchorText = match[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

    if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("javascript:")) continue;

    let resolvedUrl;
    try {
      resolvedUrl = new URL(rawHref, pageUrl).toString();
    } catch {
      continue;
    }

    const isPdf = /\.pdf(\?|$)/i.test(resolvedUrl);
    const isPaperText = /\b(question\s*paper|old\s*paper|previous\s*year|exam\s*paper)\b/i.test(
      `${anchorText} ${resolvedUrl}`
    );

    if (!isPdf && !isPaperText) continue;

    const inferred = inferMetadataFromText(`${anchorText} ${resolvedUrl}`, defaults);
    if (!includeSample && inferred.examType === "sample") continue;
    if (!inferred.classLevel || !inferred.subject || !inferred.year) continue;

    try {
      discovered.push(
        normalizePaperRecord(
          {
            title: anchorText || `UBSE Class ${inferred.classLevel} ${inferred.subject} ${inferred.year}`,
            downloadUrl: resolvedUrl,
            sourceUrl: pageUrl,
            paperUrl: resolvedUrl,
          },
          defaults
        )
      );
    } catch {
      // Skip links lacking required metadata
    }
  }

  return deduplicatePaperRecords(discovered);
}
