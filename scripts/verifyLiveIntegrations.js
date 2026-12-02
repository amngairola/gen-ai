import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, "../server/.env") });
dotenv.config({ path: path.resolve(__dirname, "../.env") });

import supabase from "../server/config/supabase.js";
import pineconeIndex from "../server/config/pineconeClient.js";
import { embeddings } from "../server/rag/embeddingModel.js";
import { executeWebSearch } from "../server/tools/tavilySearch.js";
import { resolveDateReference } from "../server/utils/dateResolver.js";
import { classifyIntent } from "../server/agents/orchestrator.js";
import { buildComparisonPrompt } from "../server/services/comparisonService.js";
import Groq from "groq-sdk";

async function runLiveVerification() {
  console.log("==================================================================");
  console.log("       PRAGYA AI - LIVE INTEGRATION & CONNECTIVITY AUDIT          ");
  console.log("==================================================================");

  const results = {};

  // 1. Supabase Live Connectivity
  try {
    const { data, error } = await supabase.from("conversations").select("count");
    if (error) throw error;
    results.supabase = { status: "Verified working", details: `Connected. Row count: ${data?.[0]?.count ?? 0}` };
  } catch (err) {
    results.supabase = { status: "Failed", details: err.message };
  }

  // 2. Google Gemini Embeddings
  try {
    const vec = await embeddings.embedQuery("Pragya AI embedding test");
    if (Array.isArray(vec) && vec.length === 768) {
      results.gemini_embeddings = { status: "Verified working", details: `Generated 768-dim vector successfully` };
    } else {
      results.gemini_embeddings = { status: "Failed", details: `Unexpected vector dimension: ${vec?.length}` };
    }
  } catch (err) {
    results.gemini_embeddings = { status: "Failed", details: err.message };
  }

  // 3. Pinecone Vector Store Live Connectivity
  try {
    if (pineconeIndex) {
      const stats = await pineconeIndex.describeIndexStats();
      results.pinecone = { status: "Verified working", details: `Connected. Total record count: ${stats.totalRecordCount}` };
    } else {
      results.pinecone = { status: "Not configured", details: "PINECONE_API_KEY missing" };
    }
  } catch (err) {
    results.pinecone = { status: "Failed", details: err.message };
  }

  // 4. Tavily Live Web Search Connectivity
  try {
    const searchRes = await executeWebSearch("Pragya AI test search", { maxResults: 1 });
    if (searchRes.hasResults && searchRes.sources.length > 0) {
      results.tavily = { status: "Verified working", details: `Returned source: ${searchRes.sources[0].url.slice(0, 45)}...` };
    } else {
      results.tavily = { status: "Verified working (empty results)", details: "Search completed with 0 results" };
    }
  } catch (err) {
    results.tavily = { status: "Failed", details: err.message };
  }

  // 5. Groq Live Inference Connectivity
  try {
    if (process.env.GROQ_API_KEY) {
      const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
      const completion = await groq.chat.completions.create({
        messages: [{ role: "user", content: "Ping" }],
        model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
        max_tokens: 5,
      });
      results.groq = { status: "Verified working", details: `Model responded: ${completion.choices[0]?.message?.content?.trim()}` };
    } else {
      results.groq = { status: "Not configured", details: "GROQ_API_KEY missing" };
    }
  } catch (err) {
    results.groq = { status: "Failed", details: err.message };
  }

  console.log("\n--- Service Connectivity Results ---");
  for (const [service, res] of Object.entries(results)) {
    console.log(`[${res.status}] ${service.toUpperCase()}: ${res.details}`);
  }

  console.log("\n--- Assignment 3 Core Examples Verification ---");

  const fixedClock = new Date("2026-11-17T12:00:00.000Z"); // Tuesday, Nov 17 2026

  // Example 1: CRM tools on Monday
  const ex1Query = "On Monday we shortlisted 5 CRM tools for a 20-person sales team. Has any of them changed pricing or shipped something big since?";
  const ex1Intent = classifyIntent(ex1Query);
  const ex1Date = resolveDateReference(ex1Query, { timeZone: "UTC", now: fixedClock });
  console.log(`Example 1 Intent: ${ex1Intent} (Expected: HISTORICAL_VERIFICATION)`);
  console.log(`Example 1 Date Bound: ${ex1Date?.startISO} to ${ex1Date?.endISO} (Target: 2026-11-16)`);

  // Example 2: 3 November inquiry
  const ex2Query = "What did I ask you on 3 November? Is your answer still correct today?";
  const ex2Intent = classifyIntent(ex2Query);
  const ex2Date = resolveDateReference(ex2Query, { timeZone: "UTC", now: fixedClock });
  console.log(`Example 2 Intent: ${ex2Intent} (Expected: HISTORICAL_VERIFICATION)`);
  console.log(`Example 2 Date Bound: ${ex2Date?.startISO} to ${ex2Date?.endISO} (Target: 2026-11-03)`);

  // Example 3: Last Tuesday Postgres hosting
  const ex3Query = "Last Tuesday I asked you about Postgres hosting. Has any pricing changed since then?";
  const ex3Intent = classifyIntent(ex3Query);
  const ex3Date = resolveDateReference(ex3Query, { timeZone: "UTC", now: fixedClock });
  console.log(`Example 3 Intent: ${ex3Intent} (Expected: HISTORICAL_VERIFICATION)`);
  console.log(`Example 3 Date Bound: ${ex3Date?.startISO} to ${ex3Date?.endISO} (Target: 2026-11-10)`);

  console.log("\n==================================================================");
  console.log("                    AUDIT COMPLETED                               ");
  console.log("==================================================================");
}

runLiveVerification().catch(console.error);
