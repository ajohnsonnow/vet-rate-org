#!/usr/bin/env node
/**
 * rewrite-court-entries.mjs - replace the court-decision entries of the
 * curated knowledge file with one plain entry per case in the checked list.
 *
 * Reads public/data/diamond_knowledge.json and src/data/verifiedCaseLaw.json,
 * drops every entry whose metadata.source is CAVC or FEDERAL_CIRCUIT (the same
 * test aiSystemPrompts.js uses to keep court decisions off the on-device
 * path), appends one entry per listed case and keeps
 * public/data/dkb_search_index.json in step. Other entries pass through byte
 * for byte. No network access; running it twice gives the same entries.
 *
 * Usage:
 *   node scripts/legal-ingestion/rewrite-court-entries.mjs [--dry-run]
 *     [--expect-removed N] [--generated ISO] [--dkb PATH] [--index PATH]
 *     [--cases PATH]
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");

export const CHECKED_ON = "2026-12-20";
export const NOT_REVIEWED_LINE = `Checked against a public copy of the decision on ${CHECKED_ON}; not reviewed by a lawyer.`;

// metadata.source values that mark a court decision. Must stay equal to
// COURT_DECISION_SOURCES in src/utils/aiSystemPrompts.js (a test pins both).
export const COURT_SOURCES = ["CAVC", "FEDERAL_CIRCUIT", "SUPREME_COURT"];

const COURTS = {
  CAVC: {
    source: "CAVC",
    fullName: "U.S. Court of Appeals for Veterans Claims",
    yearPrefix: "",
  },
  "Federal Circuit": {
    source: "FEDERAL_CIRCUIT",
    fullName: "U.S. Court of Appeals for the Federal Circuit",
    yearPrefix: "Fed. Cir. ",
  },
  "U.S. Supreme Court": {
    source: "SUPREME_COURT",
    fullName: "Supreme Court of the United States",
    yearPrefix: "",
  },
};

// Categories the old scrape wrote as placeholders, not as a topic.
const PLACEHOLDER_CATEGORY = /^(?:Year \d{4}|cavc)$/;
const DEFAULT_CATEGORY = "Case law";

export const isCourtEntry = (entry) =>
  COURT_SOURCES.includes(entry?.metadata?.source);

export function fullCitation(c) {
  return `${c.name}, ${c.citation} (${COURTS[c.court].yearPrefix}${c.year})`;
}

export function caseId(c) {
  const slug = c.citation
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join("-");
  return `DKB-CASE-${slug}`;
}

const isText = (v) => typeof v === "string" && v.trim() !== "";

function caseProblems(c) {
  const problems = [];
  for (const field of ["name", "citation", "holding"]) {
    if (!isText(c[field])) problems.push(`missing ${field}`);
  }
  if (!Number.isInteger(c.year)) problems.push("year is not an integer");
  if (!COURTS[c.court]) problems.push(`court "${c.court}" is not allowed`);
  if (c.limits != null && !isText(c.limits)) {
    problems.push("limits must be a sentence or null");
  }
  if (!/^https:\/\/\S+$/.test(String(c.source_url ?? ""))) {
    problems.push("source_url must be https");
  }
  return problems;
}

export function validateCaseList(list) {
  if (!list || !Array.isArray(list.cases) || list.cases.length === 0) {
    throw new Error("case list has no cases");
  }
  const problems = [];
  if (!String(list._about ?? "").includes(CHECKED_ON)) {
    problems.push(`_about does not name the check date ${CHECKED_ON}`);
  }
  const ids = new Set();
  for (const c of list.cases) {
    const label = `${c?.name ?? "?"} / ${c?.citation ?? "?"}`;
    problems.push(...caseProblems(c).map((p) => `${label}: ${p}`));
    if (isText(c.citation)) {
      const id = caseId(c);
      if (ids.has(id)) problems.push(`${label}: duplicate id ${id}`);
      ids.add(id);
    }
  }
  if (problems.length > 0) {
    throw new Error(`case list invalid:\n  ${problems.join("\n  ")}`);
  }
}

const norm = (s) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim();

function nameAndYear(entry) {
  const text = norm(entry.metadata?.condition_name);
  const m = /\((\d{4})\)$/.exec(text);
  return m
    ? { name: text.slice(0, m.index).trim(), year: Number(m[1]) }
    : { name: text, year: null };
}

const oldName = (entry) => nameAndYear(entry).name;

function oldYear(entry) {
  const output = entry.output ?? "";
  const fromOutput =
    /^YEAR: (\d{4})/m.exec(output) ??
    /\((?:Fed\. Cir\. )?(\d{4})\)/.exec(/^CASE: .*$/m.exec(output)?.[0] ?? "");
  return fromOutput ? Number(fromOutput[1]) : nameAndYear(entry).year;
}

export function carriedCategory(c, oldEntries) {
  const name = norm(c.name);
  const sameCase = oldEntries.filter((e) => {
    if (oldName(e) !== name) return false;
    const year = oldYear(e);
    return year === null || year === c.year;
  });
  const exact = sameCase.filter((e) =>
    norm(e.metadata?.citation).includes(norm(c.citation)),
  );
  for (const e of [...exact, ...sameCase]) {
    const category = e.metadata?.category;
    if (
      typeof category === "string" &&
      category &&
      !PLACEHOLDER_CATEGORY.test(category)
    ) {
      return category;
    }
  }
  return DEFAULT_CATEGORY;
}

export function buildEntry(c, oldEntries) {
  const court = COURTS[c.court];
  const cite = fullCitation(c);
  const lines = [
    `CASE: ${cite}`,
    `COURT: ${court.fullName}`,
    `HOLDING: ${c.holding.trim()}`,
  ];
  if (c.limits) lines.push(`LIMITS: ${c.limits.trim()}`);
  lines.push(`SOURCE: ${c.source_url}`, "", NOT_REVIEWED_LINE);
  return {
    id: caseId(c),
    instruction: `What did the court decide in ${c.name}?`,
    output: lines.join("\n"),
    metadata: {
      source: court.source,
      citation: cite,
      url: c.source_url,
      category: carriedCategory(c, oldEntries),
      type: "case_law",
      condition_name: `${c.name} (${c.year})`,
    },
  };
}

export function bumpMinor(version) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version));
  if (!m) throw new Error(`version "${version}" is not major.minor.patch`);
  return `${m[1]}.${Number(m[2]) + 1}.0`;
}

/**
 * @returns {{dkb: object, index: object, counts: object}} new objects; the
 * inputs are not modified.
 */
export function rewriteCourtEntries(
  dkb,
  index,
  caseList,
  { generated = new Date().toISOString(), expectRemoved = null } = {},
) {
  validateCaseList(caseList);
  const removed = dkb.entries.filter(isCourtEntry);
  if (expectRemoved !== null && removed.length !== expectRemoved) {
    throw new Error(
      `selection rule matched ${removed.length} court entries, expected ${expectRemoved}`,
    );
  }
  const kept = dkb.entries.filter((e) => !isCourtEntry(e));
  const added = caseList.cases.map((c) => buildEntry(c, removed));
  const keptIds = new Set(kept.map((e) => e.id));
  const clash = added.find((e) => keptIds.has(e.id));
  if (clash) throw new Error(`new id ${clash.id} collides with a kept entry`);

  const entries = [...kept, ...added];
  const version = bumpMinor(dkb.version);
  const indexById = new Map(index.entries.map((r) => [r.id, r]));
  const newIndex = {
    ...index,
    v: version,
    entries: entries.map(
      (e) => indexById.get(e.id) ?? { id: e.id, t: "", cat: "", s: "", dc: [] },
    ),
  };
  const newDkb = {
    ...dkb,
    version,
    generated,
    total_entries: entries.length,
    entries,
  };
  return {
    dkb: newDkb,
    index: newIndex,
    counts: {
      before: dkb.entries.length,
      removed: removed.length,
      removedBySource: Object.fromEntries(
        COURT_SOURCES.map((s) => [
          s,
          removed.filter((e) => e.metadata.source === s).length,
        ]),
      ),
      added: added.length,
      kept: kept.length,
      after: entries.length,
    },
  };
}

function parseArgs(argv) {
  const opts = {
    dkb: path.join(ROOT, "public", "data", "diamond_knowledge.json"),
    index: path.join(ROOT, "public", "data", "dkb_search_index.json"),
    cases: path.join(ROOT, "src", "data", "verifiedCaseLaw.json"),
    dryRun: false,
    expectRemoved: null,
    generated: undefined,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--dkb") opts.dkb = path.resolve(value());
    else if (a === "--index") opts.index = path.resolve(value());
    else if (a === "--cases") opts.cases = path.resolve(value());
    else if (a === "--generated") opts.generated = value();
    else if (a === "--expect-removed") {
      opts.expectRemoved = Number(value());
      if (!Number.isInteger(opts.expectRemoved)) {
        throw new Error("--expect-removed needs an integer");
      }
    } else throw new Error(`unknown argument ${a}`);
  }
  return opts;
}

export function main(argv) {
  const opts = parseArgs(argv);
  const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
  const { dkb, index, counts } = rewriteCourtEntries(
    readJson(opts.dkb),
    readJson(opts.index),
    readJson(opts.cases),
    { generated: opts.generated, expectRemoved: opts.expectRemoved },
  );
  console.log(`entries before:  ${counts.before}`);
  console.log(
    `court removed:   ${counts.removed} ` +
      `(${Object.entries(counts.removedBySource)
        .map(([s, n]) => `${s} ${n}`)
        .join(", ")})`,
  );
  console.log(`cases added:     ${counts.added}`);
  console.log(`other kept:      ${counts.kept}`);
  console.log(`entries after:   ${counts.after}`);
  console.log(`version:         ${dkb.version}  generated: ${dkb.generated}`);
  if (opts.dryRun) {
    console.log("dry run: nothing written");
    return counts;
  }
  writeFileSync(opts.dkb, JSON.stringify(dkb));
  writeFileSync(opts.index, JSON.stringify(index));
  console.log(`wrote ${opts.dkb}\nwrote ${opts.index}`);
  return counts;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(`rewrite-court-entries: ${err.message}`);
    process.exit(1);
  }
}
