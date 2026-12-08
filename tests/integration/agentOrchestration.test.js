import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { classifyIntent, formatSourcesMarkdown } from "../../server/agents/orchestrator.js";

describe("Agent Orchestration and Intent Classification", () => {
  it("should classify normal coding / chat question without web search", () => {
    const q1 = "Write a function to calculate fibonacci numbers in JavaScript";
    assert.equal(classifyIntent(q1, { classLevel: "10", subject: "" }), "NORMAL");

    const q2 = "Can you explain how closures work?";
    assert.equal(classifyIntent(q2), "NORMAL");

    const q3 = "hi";
    assert.equal(classifyIntent(q3, { classLevel: "10", subject: "" }), "NORMAL");
  });

  it("should route Class 10/12 academic queries to UBSE_STUDENT_RAG", () => {
    assert.equal(
      classifyIntent("Explain photosynthesis", { classLevel: "10", subject: "Science" }),
      "UBSE_STUDENT_RAG"
    );
    assert.equal(
      classifyIntent("Give me a previous-year question for my selected subject", { classLevel: "10", subject: "" }),
      "UBSE_STUDENT_RAG"
    );
  });

  it("should classify real-time current info inquiries as CURRENT_INFO", () => {
    const q = "What is the latest weather forecast right now?";
    assert.equal(classifyIntent(q), "CURRENT_INFO");

    const qPrice = "What is the latest pricing for HubSpot?";
    assert.equal(classifyIntent(qPrice), "CURRENT_INFO");
  });

  it("should classify past inquiry without verification as HISTORICAL_RETRIEVAL", () => {
    const q = "What did I ask you on 3 November?";
    assert.equal(classifyIntent(q), "HISTORICAL_RETRIEVAL");

    const qMonth = "What did we discuss last month?";
    assert.equal(classifyIntent(qMonth), "HISTORICAL_RETRIEVAL");
  });

  it("should classify complex historical verification questions as HISTORICAL_VERIFICATION", () => {
    const q1 =
      "On Monday we shortlisted 5 CRM tools for a 20-person sales team. Has any of them changed pricing or shipped something big since?";
    assert.equal(classifyIntent(q1), "HISTORICAL_VERIFICATION");

    const q2 =
      "Last Tuesday I asked you about Postgres hosting. Has any pricing changed since then?";
    assert.equal(classifyIntent(q2), "HISTORICAL_VERIFICATION");

    const q3 = "What did I ask you on 3 November? Is your answer still correct today?";
    assert.equal(classifyIntent(q3), "HISTORICAL_VERIFICATION");
  });

  it("should format source citations as clickable markdown links", () => {
    const sources = [
      {
        title: "Supabase Pricing Page",
        url: "https://supabase.com/pricing",
        publishedDate: "2026-11-10",
      },
      {
        title: "Neon Serverless Postgres Pricing",
        url: "https://neon.tech/pricing",
        publishedDate: null,
      },
    ];

    const markdown = formatSourcesMarkdown(sources);
    assert.ok(markdown.includes("[Supabase Pricing Page](https://supabase.com/pricing)"));
    assert.ok(markdown.includes("[Neon Serverless Postgres Pricing](https://neon.tech/pricing)"));
    assert.ok(markdown.includes("(Published: 2026-11-10)"));
  });
});
