import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  COMPARISON_STATUS,
  buildComparisonPrompt,
  structureComparisonItem,
} from "../../server/services/comparisonService.js";

describe("Historical vs Current Comparison Service", () => {
  it("should build structured comparison prompt preserving billing models and dates", () => {
    const prompt = buildComparisonPrompt({
      historicalContext: "We discussed HubSpot Starter at $20/user/mo and Salesforce Starter at $25/user/mo.",
      historicalDate: "Monday, 10 Nov 2026",
      currentWebEvidence: "HubSpot Starter is currently $20/user/mo billed annually. Salesforce launched Agentforce.",
      query: "Has any of them changed pricing or shipped something big since?",
    });

    assert.ok(prompt.includes("CRITICAL COMPARISON RULES"));
    assert.ok(prompt.includes("Monthly vs. Annual billing"));
    assert.ok(prompt.includes("Per-user/seat pricing vs. Flat rate"));
    assert.ok(prompt.includes("HubSpot Starter"));
    assert.ok(prompt.includes("Monday, 10 Nov 2026"));
  });

  it("should structure comparison item with confidence and status codes", () => {
    const item = structureComparisonItem({
      entity: "HubSpot CRM",
      status: "NO_CHANGE",
      historicalValue: "$20/seat/month",
      historicalDate: "2026-11-10",
      currentValue: "$20/seat/month",
      sourceUrl: "https://hubspot.com/pricing",
      confidence: "High",
      notes: "Verified on official pricing page",
    });

    assert.equal(item.status, COMPARISON_STATUS.NO_CHANGE);
    assert.equal(item.historicalValue, "$20/seat/month");
    assert.equal(item.confidence, "High");
    assert.equal(item.sourceUrl, "https://hubspot.com/pricing");
  });

  it("should handle missing historical data explicitly without inventing baseline", () => {
    const item = structureComparisonItem({
      entity: "Pipedrive",
      status: "CANNOT_VERIFY",
      historicalValue: null,
      currentValue: "$14/seat",
    });

    assert.equal(item.historicalValue, "None recorded");
    assert.equal(item.status, COMPARISON_STATUS.CANNOT_VERIFY);
  });
});
