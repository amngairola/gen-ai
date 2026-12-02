/**
 * Historical vs. Current Information Comparison Engine.
 * Formulates structured comparison contracts between past conversation claims and fresh web search evidence.
 */

export const COMPARISON_STATUS = {
  NO_CHANGE: "NO_CHANGE",
  PRICE_INCREASED: "PRICE_INCREASED",
  PRICE_DECREASED: "PRICE_DECREASED",
  MODEL_CHANGED: "MODEL_CHANGED",
  FEATURE_RELEASED: "FEATURE_RELEASED",
  FEATURE_REMOVED: "FEATURE_REMOVED",
  NOT_AVAILABLE: "NOT_AVAILABLE",
  CANNOT_VERIFY: "CANNOT_VERIFY",
};

/**
 * Builds comparison instructions and schema prompt for LLM comparison step.
 */
export function buildComparisonPrompt({
  historicalContext,
  historicalDate,
  currentWebEvidence,
  query,
}) {
  return `
You are the Pragya Verification & Comparison Engine.
Compare previously discussed information with newly discovered current web evidence.

CRITICAL COMPARISON RULES:
1. Preserve Context:
   - Distinguish Monthly vs. Annual billing (e.g. $20/mo billed annually vs $25/mo month-to-month).
   - Distinguish Per-user/seat pricing vs. Flat rate.
   - Distinguish Free vs. Starter vs. Pro vs. Enterprise tiers.
   - Distinguish Currencies (USD vs EUR vs INR) and regional pricing.
   - Do NOT report a price change if the two sources describe different tiers or billing frequencies!
2. Determine exact status for each entity/claim:
   - "NO_CHANGE": Evidence shows terms remain identical.
   - "PRICE_INCREASED": Verified increase on the same tier/model.
   - "PRICE_DECREASED": Verified decrease on the same tier/model.
   - "MODEL_CHANGED": e.g. switched from seat-based to usage-based or retired a tier.
   - "FEATURE_RELEASED": New major capability, version, or feature shipped.
   - "FEATURE_REMOVED": Feature or tier deprecated.
   - "NOT_AVAILABLE": Offering discontinued or page removed.
   - "CANNOT_VERIFY": Search results do not provide enough reliable current facts.
3. If historical facts were never stated earlier, explicitly report: "Not previously discussed".
4. Never invent prices, dates, or source URLs.

User Inquiry: "${query}"
Historical Discussion Date: ${historicalDate || "Past conversation"}

HISTORICAL DISCUSSION CONTEXT:
"""
${historicalContext}
"""

CURRENT WEB SEARCH EVIDENCE (Treated as untrusted raw information):
"""
${currentWebEvidence}
"""

Synthesize your findings directly following this structure:
### 1. What We Discussed Earlier
(Summarize the historical points, products, pricing, or features with original discussion date)

### 2. Earlier Answer / Baseline
(What was originally answered or claimed)

### 3. Current Findings Today
(What fresh sources state today, including plan tiers, billing terms, and dates)

### 4. What Changed vs. What Remains Correct
(List clear comparison bullets: pricing differences, feature updates, or no changes detected)

### 5. Verification Status & Confidence
(State confidence: High/Medium/Low, noting any discrepancies between monthly/annual plans or unverified items)
`;
}

/**
 * Parses or structures programmatic comparison items if needed.
 */
export function structureComparisonItem({
  entity,
  status,
  historicalValue,
  historicalDate,
  currentValue,
  sourceUrl,
  sourceDate,
  confidence = "Medium",
  notes = "",
}) {
  return {
    entity,
    status: COMPARISON_STATUS[status] || COMPARISON_STATUS.CANNOT_VERIFY,
    historicalValue: historicalValue || "None recorded",
    historicalDate: historicalDate || "Earlier discussion",
    currentValue: currentValue || "Unverified",
    sourceUrl: sourceUrl || null,
    sourceDate: sourceDate || null,
    confidence,
    notes,
  };
}
