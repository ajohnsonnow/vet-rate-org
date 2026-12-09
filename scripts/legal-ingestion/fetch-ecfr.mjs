#!/usr/bin/env node
/**
 * fetch-ecfr.mjs — fetch 38 CFR Parts 3, 4, 19, 20 from the eCFR API.
 *
 * The eCFR API splits a Title across two endpoints:
 *
 *   1. structure/{date}/title-{N}.json  — JSON tree of chapters/parts/sections,
 *      metadata only (no body content).
 *   2. renderer/v1/content/enhanced/{date}/title-{N}?part=X&section=Y
 *      — HTML body for a single section.
 *
 * Strategy: walk the structure once, then GET the renderer per section
 * inside Parts 3/4/19/20, throttled to be a good citizen.
 *
 * Output: scripts/legal-ingestion/.work/ecfr.jsonl
 *
 * Usage:
 *   node scripts/legal-ingestion/fetch-ecfr.mjs                # all 4 parts, today's snapshot
 *   node scripts/legal-ingestion/fetch-ecfr.mjs 2026-05-01     # explicit date
 *   node scripts/legal-ingestion/fetch-ecfr.mjs --part=4       # one part only (for testing)
 *   node scripts/legal-ingestion/fetch-ecfr.mjs --limit=5      # cap section count
 */

import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { makeRecord } from "./sanitize-html.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORK_DIR = path.join(__dirname, ".work");

const ECFR_BASE = "https://www.ecfr.gov";
const TITLE = 38;
const DEFAULT_PARTS = new Set(["3", "4", "19", "20"]);
const USER_AGENT =
  "vet-rate-org legal-ingestion/0.1 (anthony.johnson.now@gmail.com)";
const THROTTLE_MS = 500;
// Delays before the 2nd and 3rd attempt at a section (three attempts in total).
const RETRY_DELAYS_MS = [2000, 6000];

const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Coverage floor (C-H01): the structure endpoint lists a section, so a body we
// could not fetch must never reach the snapshot as "absent" — downstream diff
// would report it as a repeal and the weekly job would open a PR deleting it.
// Zero tolerance by default: any section still failing after its retries fails
// the run. ECFR_MAX_FAIL_RATE (a fraction, at least 0 and below 1) allows a
// deliberate partial run against a flaky upstream; 1 would switch the floor off.
export function resolveMaxFailRate(env = process.env) {
  const raw = env.ECFR_MAX_FAIL_RATE ?? "0";
  const rate = Number(raw);
  if (!Number.isFinite(rate) || rate < 0 || rate >= 1) {
    throw new Error(
      `ECFR_MAX_FAIL_RATE must be a fraction of at least 0 and below 1, got "${raw}"`,
    );
  }
  return rate;
}

const MAX_SECTION_FAIL_RATE = resolveMaxFailRate();

/**
 * Enforce the per-run section coverage floor. Returns the observed fail rate;
 * throws when it exceeds `maxRate` (default: no failed section tolerated) so the
 * pipeline refuses to embed and publish an index missing part of the schedule.
 */
export function assertCoverageFloor(
  failCount,
  total,
  maxRate = MAX_SECTION_FAIL_RATE,
) {
  const failRate = total > 0 ? failCount / total : 0;
  if (failRate > maxRate) {
    throw new Error(
      `eCFR coverage floor breached: ${failCount}/${total} sections failed ` +
        `(${(failRate * 100).toFixed(1)}% > ${(maxRate * 100).toFixed(1)}% allowed). ` +
        `Sections that still fail after retries are never published as absent — ` +
        `re-run after the upstream recovers, or set ECFR_MAX_FAIL_RATE ` +
        `(a fraction, e.g. 0.05) for a deliberate partial run.`,
    );
  }
  return failRate;
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function isoMinusDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/**
 * Resolve the most recent date for which eCFR has published a title-38 version.
 *
 * eCFR's `structure/{date}` returns the version in effect on that date, but a
 * request for *today* (or any date past eCFR's latest published data) 404s —
 * which is why the weekly cron, pinned to `todayIso()`, went red. Walk back
 * day-by-day to the newest available version instead of failing on an
 * unpublished future date. A non-404 error is a real fault and is re-thrown.
 */
async function resolveStructure(startDate, maxBackDays = 14) {
  let lastErr;
  for (let back = 0; back <= maxBackDays; back++) {
    const date = isoMinusDays(startDate, back);
    try {
      const structure = await fetchStructure(date);
      if (back > 0) {
        console.log(
          `[ecfr] ${startDate} not yet published; using latest available version ${date} (${back}d back)`,
        );
      }
      return { date, structure };
    } catch (e) {
      if (!/HTTP 404/.test(e.message)) throw e;
      lastErr = e;
    }
  }
  throw new Error(
    `eCFR structure unavailable for ${startDate} and the ${maxBackDays} prior days: ${lastErr?.message}`,
  );
}

function parseArgs(argv) {
  const out = { parts: null, limit: null, date: null };
  for (const a of argv) {
    if (a.startsWith("--part=")) {
      out.parts = new Set(
        a
          .slice(7)
          .split(",")
          .map((s) => s.trim()),
      );
    } else if (a.startsWith("--limit=")) {
      out.limit = Number.parseInt(a.slice(8), 10);
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(a)) {
      out.date = a;
    }
  }
  return out;
}

async function fetchStructure(date) {
  const url = `${ECFR_BASE}/api/versioner/v1/structure/${date}/title-${TITLE}.json`;
  console.log(`[ecfr] GET ${url}`);
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
  });
  if (!res.ok) throw new Error(`structure ${url} → HTTP ${res.status}`);
  return res.json();
}

const isRetryableStatus = (status) => status === 429 || status >= 500;

async function fetchSectionHtml(
  { date, part, section },
  { fetchImpl = fetch, sleep = defaultSleep } = {},
) {
  const url = `${ECFR_BASE}/api/renderer/v1/content/enhanced/${date}/title-${TITLE}?part=${part}&section=${section}`;
  let lastFailure;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    if (attempt > 0) await sleep(RETRY_DELAYS_MS[attempt - 1]);
    let res;
    try {
      res = await fetchImpl(url, {
        headers: { Accept: "text/html", "User-Agent": USER_AGENT },
        redirect: "follow",
      });
      if (res.ok) {
        const html = await res.text();
        if (html.trim()) return html;
        lastFailure = "empty body";
        continue;
      }
    } catch (e) {
      lastFailure = e.message;
      continue;
    }
    lastFailure = `HTTP ${res.status}`;
    if (!isRetryableStatus(res.status)) break;
  }
  throw new Error(`section ${url} → ${lastFailure}`);
}

/**
 * Walk the structure tree and emit `{ part, section, label }` for every
 * section node inside the target parts.
 *
 * @param {Object} root
 * @param {Set<string>} wantParts
 * @returns {Array<{ part: string, section: string, label: string }>}
 */
export function enumerateSections(root, wantParts) {
  const out = [];
  function walk(node, currentPart) {
    if (!node || typeof node !== "object") return;
    let part = currentPart;
    if (node.type === "part") {
      part = String(node.identifier);
      if (!wantParts.has(part)) return; // prune whole subtree
    }
    if (node.type === "section" && part) {
      out.push({
        part,
        section: String(node.identifier),
        label: node.label || node.label_description || "",
      });
    }
    if (Array.isArray(node.children)) {
      for (const c of node.children) walk(c, part);
    }
  }
  walk(root, null);
  return out;
}

/**
 * Fetch every listed section, in order, and return one record per section.
 *
 * A section that cannot be fetched, or whose body has no text left after
 * sanitizing (even a "[Reserved]" section has its heading), is counted against
 * the coverage floor at once. With the default floor the run therefore stops at
 * the first lost section instead of fetching every remaining one first.
 *
 * @param {Array<{ part: string, section: string, label: string }>} sections
 * @param {{ date: string, maxFailRate?: number, fetchSection?: Function, throttle?: Function }} options
 * @returns {Promise<Array<Object>>}
 */
export async function fetchSectionRecords(
  sections,
  {
    date,
    maxFailRate = MAX_SECTION_FAIL_RATE,
    fetchSection = fetchSectionHtml,
    throttle = defaultSleep,
  },
) {
  const records = [];
  let failCount = 0;
  let i = 0;
  for (const sec of sections) {
    i += 1;
    try {
      const html = await fetchSection({
        date,
        part: sec.part,
        section: sec.section,
      });
      const record = await makeRecord({
        source: "ecfr",
        citation: `38 CFR § ${sec.section}`,
        title: sec.label,
        body: html,
        source_url: `${ECFR_BASE}/current/title-${TITLE}/chapter-I/part-${sec.part}/section-${sec.section}`,
      });
      if (!record.body) throw new Error("no text left after sanitizing");
      records.push(record);
      if (i % 10 === 0 || i === sections.length) {
        console.log(`[ecfr] fetched ${i}/${sections.length} sections`);
      }
    } catch (e) {
      failCount += 1;
      console.error(`[ecfr] section ${sec.section} failed: ${e.message}`);
      assertCoverageFloor(failCount, sections.length, maxFailRate);
    }
    if (i < sections.length) await throttle(THROTTLE_MS);
  }
  return records;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const startDate = args.date || todayIso();
  const wantParts = args.parts || DEFAULT_PARTS;

  mkdirSync(WORK_DIR, { recursive: true });

  // Resolve to the latest published version on/before startDate (today often
  // 404s); reuse the same date for every section render below.
  const { date, structure } = await resolveStructure(startDate);
  let sections = enumerateSections(structure, wantParts);

  console.log(
    `[ecfr] discovered ${sections.length} sections across parts: ${[...wantParts].join(", ")}`,
  );

  if (args.limit && sections.length > args.limit) {
    sections = sections.slice(0, args.limit);
    console.log(`[ecfr] --limit applied: capped to ${sections.length}`);
  }

  if (sections.length === 0) {
    throw new Error(
      "eCFR structure returned ZERO sections in target parts — check parts filter or API",
    );
  }

  const records = await fetchSectionRecords(sections, { date });

  if (records.length === 0) {
    throw new Error("eCFR fetcher produced ZERO records after fetching");
  }

  const out = records.map((r) => JSON.stringify(r)).join("\n") + "\n";
  const outPath = path.join(WORK_DIR, "ecfr.jsonl");
  writeFileSync(outPath, out);
  console.log(`[ecfr] wrote ${records.length} sections → ${outPath}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(`[ecfr] FAILED: ${e.message}`);
    process.exit(1);
  });
}

export { fetchStructure, fetchSectionHtml };
