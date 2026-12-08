# UBSE paper manifest

Put a reviewed JSON manifest at `server/data/ubse-papers/manifest.json`. Keep downloaded PDFs in this folder for local extraction and add `*.pdf` to `.gitignore`; do not commit bulk paper files.

Each `papers` entry must have:

```json
{
  "classLevel": "10",
  "subject": "English",
  "year": 2024,
  "stream": "",
  "medium": "English",
  "title": "UBSE Class 10 English annual paper 2024",
  "downloadUrl": "https://public-host.example/paper.pdf",
  "sourceUrl": "https://public-host.example/paper-record",
  "paperUrl": "https://public-host.example/paper-record",
  "sourceType": "mirror",
  "verifiedAgainstUbse": false
}
```

## Source coverage and preliminary usage estimate

The official UBSE archive currently exposes an old-question-paper category for High School and Intermediate, and its inspected archive pages contain examples from 2017–2019. The [AglaSem Class 10 listing](https://docs.aglasem.com/org/uk-board/uttarakhand-class-10/question-paper) and [Class 12 listing](https://docs.aglasem.com/org/uk-board/uttarakhand-class-12/question-paper) report 138 and 224 catalog documents respectively across 2016–2026. Those catalog totals include out-of-range years and non-annual items such as half-yearly papers, so they are not a verified count of the requested annual 2017–2026 papers. A sample Class 10 English mirror is shown as a 10-page text document. Treat mirrors as unverified until matched against an official UBSE paper.

Before a manifest-specific estimate can be run, the current source catalog gives only a planning envelope: assuming up to 362 listed documents, 8–12 pages each, and 300–700 embedding tokens per page gives roughly **0.87–3.04 million input tokens**. The pipeline script's estimate-only mode (`npm --prefix server run estimate:ubse`) reports exact measured chunk counts from supplied/manifest papers before any embedding request or Pinecone upsert is made.

Official archive entry point: [UBSE Old Question Papers](https://ubse.uk.gov.in/document-category/high-school-and-intermediate-exam/). Current checked archive examples do not establish complete 2017–2026 subject coverage. Paper acquisition and source-by-source review remain pending.

Set `sourceType` to `official` only for a paper linked from UBSE itself. Use `mirror` for an education-site copy and keep `verifiedAgainstUbse` false until a matching official paper is checked. Only include annual board exam question papers for years 2017–2026; do not add sample papers, half-yearly tests, solutions, answer keys, or model papers as previous-year exam papers.

Run `npm --prefix server run estimate:ubse` (or pass `--file=`, `--files=`, `--url=`, or `--discover` to `scripts/ingest-ubse-papers.js`) first. It acquires/converts HTML-to-PDF locally, extracts text (falling back to Gemini Vision OCR for scanned PDFs), and chunks by question/section without making embedding or Pinecone vector-write calls. Run `npm --prefix server run ingest:ubse` (or add `--ingest`, plus `--reingest` to refresh changed papers) after reviewing the estimate. Ingestion uses `gemini-embedding-001` (768 dimensions) and writes deterministically to the `ubse_papers` namespace in the existing `rag-documents-v2` index, matching `server/createIndex.js`.
