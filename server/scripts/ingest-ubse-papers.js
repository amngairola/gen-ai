import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, "..");
const defaultManifestPath = path.resolve(serverRoot, "data/ubse-papers/manifest.json");

dotenv.config({ path: path.resolve(serverRoot, ".env") });
dotenv.config({ path: path.resolve(serverRoot, "../.env") });

import {
  UBSE_OFFICIAL_SOURCES,
  discoverPapersFromPublicPage,
} from "../rag/pyq/discoveryService.js";
import {
  DEFAULT_STATUS_PATH,
  runPyqIngestionPipeline,
} from "../rag/pyq/pipeline.js";
import { DEFAULT_PYQ_STORAGE_DIR } from "../rag/pyq/acquisitionService.js";

function parseCliArgs(argv = []) {
  const opts = {
    ingest: false,
    reingest: false,
    files: [],
    urls: [],
    discoverUrls: [],
    manifestPath: null,
    statusPath: DEFAULT_STATUS_PATH,
    storageDir: DEFAULT_PYQ_STORAGE_DIR,
    defaults: {},
    help: false,
  };

  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else if (arg === "--ingest") {
      opts.ingest = true;
    } else if (arg === "--reingest") {
      opts.reingest = true;
    } else if (arg === "--discover") {
      opts.discoverUrls.push(UBSE_OFFICIAL_SOURCES.questionPapersPage);
    } else if (arg.startsWith("--discover=")) {
      const target = arg.slice("--discover=".length).trim();
      opts.discoverUrls.push(target || UBSE_OFFICIAL_SOURCES.questionPapersPage);
    } else if (arg.startsWith("--file=")) {
      const target = arg.slice("--file=".length).trim();
      if (target) opts.files.push(target);
    } else if (arg.startsWith("--files=")) {
      const list = arg
        .slice("--files=".length)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      opts.files.push(...list);
    } else if (arg.startsWith("--url=")) {
      const target = arg.slice("--url=".length).trim();
      if (target) opts.urls.push(target);
    } else if (arg.startsWith("--manifest=")) {
      opts.manifestPath = arg.slice("--manifest=".length).trim();
    } else if (arg.startsWith("--statusFile=")) {
      opts.statusPath = path.resolve(arg.slice("--statusFile=".length).trim());
    } else if (arg.startsWith("--storageDir=")) {
      opts.storageDir = path.resolve(arg.slice("--storageDir=".length).trim());
    } else if (arg.startsWith("--board=")) {
      opts.defaults.board = arg.slice("--board=".length).trim();
    } else if (arg.startsWith("--class=")) {
      opts.defaults.classLevel = arg.slice("--class=".length).trim();
    } else if (arg.startsWith("--subject=")) {
      opts.defaults.subject = arg.slice("--subject=".length).trim();
    } else if (arg.startsWith("--year=")) {
      const yr = Number(arg.slice("--year=".length).trim());
      if (Number.isFinite(yr)) opts.defaults.year = yr;
    } else if (arg.startsWith("--examType=")) {
      opts.defaults.examType = arg.slice("--examType=".length).trim();
    } else if (arg.startsWith("--language=")) {
      opts.defaults.language = arg.slice("--language=".length).trim();
    } else if (arg.startsWith("--stream=")) {
      opts.defaults.stream = arg.slice("--stream=".length).trim();
    }
  }

  return opts;
}

function printUsage() {
  console.log(`
UBSE Previous-Year Question Paper (PYQ) Ingestion CLI

Usage:
  node scripts/ingest-ubse-papers.js [options]

Sources (provide one or more):
  --file=<path>           Ingest a single local PDF, HTML, or TXT paper
  --files=<p1>,<p2>       Ingest multiple comma-separated local papers
  --url=<https://...>     Download (and convert HTML if needed) from a public paper URL
  --discover[=<url>]      Discover public PDF/paper links from UBSE official portal
  --manifest=<path>       JSON array of paper records (defaults to data/ubse-papers/manifest.json)

Modes & Metadata:
  --ingest                Generate Gemini embeddings and upsert into Pinecone (default is dry-run estimate)
  --reingest              Force re-processing of previously ingested papers and remove stale chunks
  --class=<10|12>         Default class level override
  --subject=<name>        Default subject override
  --year=<YYYY>           Default exam year override
  --language=<lang>       Default language/medium override
  --examType=<type>       Default exam type (e.g., Board, Sample)
  --statusFile=<path>     Custom ingestion status ledger path
  --storageDir=<path>     Custom directory for downloaded/converted PDFs
`);
}

async function collectRawPapers(opts) {
  const papers = [];

  for (const filePath of opts.files) {
    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Supplied paper file does not exist: ${resolved}`);
    }
    papers.push({
      filePath: resolved,
      filename: path.basename(resolved),
      sourceType: "manual_file",
      verifiedAgainstUbse: true,
      ...opts.defaults,
    });
  }

  for (const paperUrl of opts.urls) {
    papers.push({
      paperUrl,
      sourceUrl: paperUrl,
      sourceType: paperUrl.includes("ubse.uk.gov.in") ? "official" : "mirror",
      verifiedAgainstUbse: paperUrl.includes("ubse.uk.gov.in"),
      ...opts.defaults,
    });
  }

  for (const pageUrl of opts.discoverUrls) {
    console.log(`Discovering UBSE question papers from ${pageUrl}...`);
    const discovered = await discoverPapersFromPublicPage(pageUrl, {
      defaults: opts.defaults,
    });
    console.log(`Discovered ${discovered.length} candidate paper link(s) from ${pageUrl}.`);
    papers.push(...discovered);
  }

  const effectiveManifest = opts.manifestPath ? path.resolve(opts.manifestPath) : defaultManifestPath;
  const shouldLoadManifest = Boolean(opts.manifestPath) || (papers.length === 0 && fs.existsSync(effectiveManifest));

  if (shouldLoadManifest) {
    if (!fs.existsSync(effectiveManifest)) {
      throw new Error(`Manifest file not found: ${effectiveManifest}`);
    }
    const parsed = JSON.parse(fs.readFileSync(effectiveManifest, "utf8"));
    if (!Array.isArray(parsed)) {
      throw new Error(`Manifest must be a JSON array: ${effectiveManifest}`);
    }
    for (const entry of parsed) {
      papers.push({ ...opts.defaults, ...entry });
    }
  }

  return papers;
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    printUsage();
    return;
  }

  const rawPapers = await collectRawPapers(opts);
  if (rawPapers.length === 0) {
    console.log(
      "No UBSE question papers supplied and no data/ubse-papers/manifest.json found. " +
        "Pass --file=..., --files=..., --url=..., --discover, or --manifest=... (use --help for examples)."
    );
    return;
  }

  if (opts.ingest && (!process.env.PINECONE_API_KEY || !process.env.GEMINI_API_KEY)) {
    throw new Error(
      "PINECONE_API_KEY and GEMINI_API_KEY must be set before running with --ingest."
    );
  }

  const summary = await runPyqIngestionPipeline(rawPapers, {
    ingest: opts.ingest,
    reingest: opts.reingest,
    statusPath: opts.statusPath,
    storageDir: opts.storageDir,
    defaults: opts.defaults,
  });

  console.log("\n=== UBSE PYQ Ingestion Summary ===");
  console.log(JSON.stringify({
    mode: opts.ingest ? (opts.reingest ? "ingest+reingest" : "ingest") : "estimate",
    totalDiscovered: summary.totalDiscovered,
    processed: summary.processed,
    skippedUnchanged: summary.skippedUnchanged,
    failed: summary.failed,
    totalChunks: summary.totalChunks,
    vectorsUpserted: summary.vectorsUpserted,
    errors: summary.errors,
  }, null, 2));

  if (summary.failed > 0 && summary.processed === 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("UBSE PYQ ingestion error:", err.message);
  process.exit(1);
});
