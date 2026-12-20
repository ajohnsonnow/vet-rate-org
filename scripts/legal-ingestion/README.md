# Legal Knowledge Ingestion Pipeline

Fetches → sanitizes → chunks → embeds → indexes the authoritative VA legal
corpus so the in-app LLM can answer rating questions with current citations.

Design rationale + threat model live in [docs/RAG_DESIGN.md](../../docs/RAG_DESIGN.md)
and [docs/THREAT_MODEL.md](../../docs/THREAT_MODEL.md). Sprint placement:
**Sprint 6** (this directory) builds the ingestion; **Sprint 7** wires the
runtime retrieval ([src/services/legalRag.js](../../src/services/legalRag.js))
and the weekly cron action.

## Sources

| Source          | What we ingest                                 | Fetcher            |
| --------------- | ---------------------------------------------- | ------------------ |
| eCFR            | 38 CFR Parts 3, 4, 19, 20                      | `fetch-ecfr.mjs`   |
| VA M21-1        | Adjudication manual                            | `fetch-m21-1.mjs`  |
| CAVC            | Precedential decisions (rolling 5-year window) | `fetch-cavc.mjs`   |
| Federal Circuit | Veteran-law opinions                           | `fetch-fedcir.mjs` |

Every fetcher emits JSONL with the same schema:

```jsonc
{
  "source": "ecfr", // ecfr | m21-1 | cavc | fedcir
  "jurisdiction": "federal",
  "citation": "38 CFR § 4.71a",
  "title": "Schedule of Ratings — Musculoskeletal System",
  "body": "…", // HTML/script-stripped plain text
  "fetched_at": "2026-05-14T04:00:00Z",
  "source_url": "https://www.ecfr.gov/current/title-38/...",
  "content_hash": "sha256:…", // for change detection across runs
}
```

## End-to-end usage

```bash
# 1) Run every fetcher → ingestion/{source}.jsonl
node scripts/legal-ingestion/fetch-ecfr.mjs
node scripts/legal-ingestion/fetch-m21-1.mjs
node scripts/legal-ingestion/fetch-cavc.mjs
node scripts/legal-ingestion/fetch-fedcir.mjs

# 2) Chunk + embed → public/legal-index/v{semver}/
node scripts/legal-ingestion/chunk.mjs
node scripts/legal-ingestion/embed.mjs

# OR run everything in one go
node scripts/legal-ingestion/run-all.mjs

# OR diff a new run against the previous index
node scripts/legal-ingestion/diff.mjs --against v0.1.0
```

## Court decisions in the curated knowledge file

`public/data/diamond_knowledge.json` holds one plain entry per court decision
listed in `src/data/verifiedCaseLaw.json` (name, citation, court, one-sentence
holding, source link; each checked against a public copy of the decision, not
reviewed by a lawyer). `rewrite-court-entries.mjs` replaces every entry whose
`metadata.source` is `CAVC`, `FEDERAL_CIRCUIT` or `SUPREME_COURT` with those
entries and keeps `public/data/dkb_search_index.json` in step. No network access.

```bash
node scripts/legal-ingestion/rewrite-court-entries.mjs --dry-run --expect-removed N
node scripts/legal-ingestion/rewrite-court-entries.mjs --expect-removed N
```

After a run, set `WEB_DATABASE_COUNT` and `DKB_FILE_VERSION` in
`src/utils/dkbIndexedDB.js` to the new count and version (a test pins both).
`src/__tests__/utils/caseLawCitations.test.js` fails when any case the app or
the file names is missing from the list.

## Output layout

```
public/legal-index/
└── v0.1.0/
    ├── manifest.json           # version, fetched_at, source_versions, total_chunks
    ├── chunks/
    │   ├── ecfr.jsonl          # one chunk per line
    │   ├── m21-1.jsonl
    │   ├── cavc.jsonl
    │   └── fedcir.jsonl
    └── vectors/
        ├── ecfr.bin            # Q8-quantized embeddings
        ├── m21-1.bin
        ├── cavc.bin
        └── fedcir.bin
```

The runtime ([src/services/legalRag.js](../../src/services/legalRag.js))
lazy-loads `manifest.json` first, then fetches the chunk + vector shards
on-demand. Total bundle target: ≤25 MB.

## Lethal-trifecta hardening

Every fetcher passes its raw HTML/markdown through
[sanitize-html.mjs](./sanitize-html.mjs) before chunking:

- Drops `<script>`, `<style>`, `<iframe>` tags entirely.
- Strips inline event handlers (`on*`).
- Replaces non-government URLs inline with `[external-link]`.
- Decodes HTML entities to a normalized form.

Combined with `untrustedSection()` delimiters added at retrieval time
(see [src/utils/aiSystemPrompts.js](../../src/utils/aiSystemPrompts.js)), the
pipeline meets the OWASP LLM01 indirect-prompt-injection bar documented in
[docs/THREAT_MODEL.md §5.3](../../docs/THREAT_MODEL.md).

## Failure modes

- **Section fetch failures** — a network error, HTTP 429, HTTP 5xx or a blank
  body on an eCFR section is retried (three attempts, 2 s then 6 s apart); any
  other 4xx fails at once. A section that still fails, or whose body has no
  text left after sanitizing, stops the run: the script logs the failing
  section and the reason, exits 1 and writes no `ecfr.jsonl`, so a section the
  structure endpoint lists is never published as absent. `run-all.mjs` then
  reports that every fetcher failed, skips the rebuild and exits 3, leaving
  the committed index in place.
  - **One issue is filed for that.** The weekly workflow opens a
    `legal-ingestion-stale` issue for exit code 3 (and for any pipeline
    failure), unless one is already open. The run itself stays green, so an
    eCFR outage does not look like a regression; close the issue once a later
    run succeeds.
  - `ECFR_MAX_FAIL_RATE` (a fraction, default `0`, below `1`) allows a
    deliberate partial run, for example `ECFR_MAX_FAIL_RATE=0.05`. The file it
    writes lacks the failed sections, and the diff step reports every missing
    section as removed: do not merge a refresh built that way.
- **Schema mismatch** — fail fast; do NOT silently coerce. A changed
  upstream API requires a human review.
- **Empty result** — fail fast; an empty fetch is more dangerous than a
  failed one (it would silently break the runtime).

## Determinism / reproducibility

Fetchers do not currently send ETag / If-Modified-Since headers; change detection is post-hoc. Each fetcher emits `content_hash` per record, and `diff.mjs` compares hashes between two index versions to detect the symmetric difference — used by the weekly cron action to open a PR titled `chore(legal): refresh index → v{x.y.z}` when changes are detected. Conditional-GET support (skipping unchanged resources) is a planned improvement — see [docs/SPRINT_PLAN_S18-S26_KB_INGESTION.md § S26](../../docs/SPRINT_PLAN_S18-S26_KB_INGESTION.md).

## Status: SCAFFOLD (Sprint 6)

These scripts are real code, structured for production use, but have NOT
been run against live sources in this session. Before promotion to CI:

1. Add `node scripts/legal-ingestion/fetch-ecfr.mjs` to a local devloop
   and verify it returns ≥1 record for a known section (e.g., § 4.71a).
2. Verify content-hash determinism: two runs over the same eCFR snapshot
   produce identical hashes.
3. Confirm chunker output passes the schema validator.
4. Run embed.mjs once locally to confirm transformer model loads + emits
   Q8-quantized vectors.

See [docs/SPRINT_PLAN.md § Sprint 6](../../docs/SPRINT_PLAN.md) for the
Definition of Done.
