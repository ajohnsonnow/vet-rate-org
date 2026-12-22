#!/usr/bin/env node
/**
 * rewrite-ecfr-entries.mjs - rebuild the ECFR entries of the curated knowledge
 * file from src/data/disabilityData.json.
 *
 * The old entries were chunked scrapes of 38 CFR Part 4: cut at 1,500
 * characters, labeled with a diagnostic code taken from the middle of a
 * sentence, and repeated for the same code. This writes one entry per
 * diagnostic code instead, with the code's levels and criteria text copied from
 * disabilityData.json. An entry that would be too long for the assistant's
 * context budget is split at a level or note boundary into numbered parts that
 * each repeat the heading. Nothing is cut and nothing is written that
 * disabilityData.json does not say.
 *
 * Before it writes anything it checks disabilityData.json against the bundled
 * regulation (public/legal-index/v0.1.0/chunks/ecfr.jsonl) the way
 * check.mjs does, and stops if they differ. Entries of every other source pass
 * through byte for byte. public/data/dkb_search_index.json is kept in step. No
 * network access. When the rebuilt entries equal the current ones it prints
 * "no change" and writes nothing, version and date included.
 *
 * Usage:
 *   node scripts/rating-criteria/rewrite-ecfr-entries.mjs [--dry-run]
 *     [--expect-removed N] [--generated ISO] [--dkb PATH] [--index PATH]
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { compareEntry, parseRatingSchedule } from "./rating-schedule.mjs";
import { EXTRA_NOTES, GROUP_ENTRIES, NAMES } from "./exceptions.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");

export const ECFR_SOURCE = "ECFR";
export const ECFR_CATEGORY = "Rating schedule";

// The character budget of the on-device answer context is 4,000. A part this
// size, with the context heading, still leaves room for a second entry.
export const MAX_PART_CHARS = 2500;

export const isEcfrEntry = (entry) => entry?.metadata?.source === ECFR_SOURCE;

export const entryId = (code, part, parts) =>
  parts > 1 ? `DKB-ECFR-${code}-p${part}` : `DKB-ECFR-${code}`;

function criteriaLines(rc) {
  const lines = [];
  if (rc.formula) lines.push({ group: "head", text: `Formula: ${rc.formula}` });
  if (rc.ratedUnder) {
    lines.push({ group: "head", text: `Rated under: ${rc.ratedUnder}` });
  }
  if (rc.specialInstructions) {
    lines.push({
      group: "head",
      text: `Special instructions: ${rc.specialInstructions}`,
    });
  }
  for (const [level, text] of Object.entries(rc.ratings ?? {})) {
    lines.push({ group: "levels", text: `${level} percent: ${text}` });
  }
  for (const note of rc.notes ?? []) {
    lines.push({ group: "notes", text: `- ${note}` });
  }
  return lines;
}

const GROUP_HEADINGS = { levels: "Rating criteria:", notes: "Notes:" };

function renderBody(lines) {
  const out = [];
  let group = null;
  for (const line of lines) {
    if (line.group !== group) {
      group = line.group;
      if (GROUP_HEADINGS[group]) out.push("", GROUP_HEADINGS[group]);
    }
    out.push(line.text);
  }
  return out;
}

function splitLines(lines, room) {
  const parts = [[]];
  let size = 0;
  for (const line of lines) {
    const cost = line.text.length + 1;
    if (size + cost > room && parts.at(-1).length > 0) {
      parts.push([]);
      size = 0;
    }
    parts.at(-1).push(line);
    size += cost;
  }
  return parts;
}

/** The entries for one disabilityData.json record: one, or several parts. */
export function buildEcfrEntries(record) {
  const code = String(record.diagnosticCode);
  const heading = [
    `Diagnostic Code ${code}: ${record.conditionName}`,
    `Rating schedule: ${record.ratingSchedule}`,
  ];
  const lines = criteriaLines(record.ratingCriteria);
  const reserve = heading.join("\n").length + 200;
  const parts = splitLines(lines, MAX_PART_CHARS - reserve);
  return parts.map((partLines, i) => {
    const label =
      parts.length > 1
        ? [
            `Part ${i + 1} of ${parts.length}: this entry carries part of the criteria for this diagnostic code; the rest is in the other parts.`,
          ]
        : [];
    return {
      id: entryId(code, i + 1, parts.length),
      instruction: `What are the rating criteria for diagnostic code ${code} (${record.conditionName})?`,
      output: [...heading, ...label, ...renderBody(partLines)].join("\n"),
      metadata: {
        source: ECFR_SOURCE,
        citation: record.ratingSchedule,
        url: record.ecfrUrl,
        category: ECFR_CATEGORY,
        type: "regulation",
        condition_name: `DC ${code} - ${record.conditionName}`,
      },
    };
  });
}

export const buildAllEcfrEntries = (disabilities) =>
  disabilities.flatMap(buildEcfrEntries);

/** Differences between disabilityData.json and the bundled regulation. */
export function regulationProblems(disabilities, schedule) {
  return disabilities
    .filter((e) => !(e.diagnosticCode in GROUP_ENTRIES))
    .flatMap((e) => {
      const extra = EXTRA_NOTES[e.diagnosticCode];
      return compareEntry(e, schedule, {
        allow: extra ? [extra.text] : [],
        name: NAMES[e.diagnosticCode]?.name,
      }).map((p) => `${p.code} ${p.kind}: ${p.detail ?? ""}`.slice(0, 300));
    });
}

export function bumpMinor(version) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version));
  if (!m) throw new Error(`version "${version}" is not major.minor.patch`);
  return `${m[1]}.${Number(m[2]) + 1}.0`;
}

/**
 * @returns {{dkb: object, index: object, counts: object, changed: boolean}}
 * The inputs are not modified. When the rebuilt entries and index records equal
 * the current ones, changed is false and dkb and index come back as given, with
 * their version and date.
 */
export function rewriteEcfrEntries(
  dkb,
  index,
  disabilities,
  { generated = new Date().toISOString(), expectRemoved = null } = {},
) {
  const removed = dkb.entries.filter(isEcfrEntry);
  if (expectRemoved !== null && removed.length !== expectRemoved) {
    throw new Error(
      `selection rule matched ${removed.length} ECFR entries, expected ${expectRemoved}`,
    );
  }
  const kept = dkb.entries.filter((e) => !isEcfrEntry(e));
  const added = buildAllEcfrEntries(disabilities);
  const ids = new Set(kept.map((e) => e.id));
  for (const e of added) {
    if (ids.has(e.id)) throw new Error(`new id ${e.id} collides with an entry`);
    ids.add(e.id);
  }

  const entries = [...kept, ...added];
  const indexById = new Map(index.entries.map((r) => [r.id, r]));
  const indexEntries = entries.map(
    (e) => indexById.get(e.id) ?? { id: e.id, t: "", cat: "", s: "", dc: [] },
  );
  const changed =
    JSON.stringify(entries) !== JSON.stringify(dkb.entries) ||
    JSON.stringify(indexEntries) !== JSON.stringify(index.entries);
  const version = changed ? bumpMinor(dkb.version) : dkb.version;
  return {
    dkb: changed
      ? { ...dkb, version, generated, total_entries: entries.length, entries }
      : dkb,
    index: changed ? { ...index, v: version, entries: indexEntries } : index,
    changed,
    counts: {
      before: dkb.entries.length,
      removed: removed.length,
      kept: kept.length,
      added: added.length,
      codes: disabilities.length,
      after: entries.length,
    },
  };
}

function parseArgs(argv) {
  const opts = {
    dkb: path.join(ROOT, "public", "data", "diamond_knowledge.json"),
    index: path.join(ROOT, "public", "data", "dkb_search_index.json"),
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

const say = (line) => process.stdout.write(`${line}\n`);

export function main(argv) {
  const opts = parseArgs(argv);
  const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
  const { disabilities } = readJson(
    path.join(ROOT, "src", "data", "disabilityData.json"),
  );
  const schedule = parseRatingSchedule(
    readFileSync(
      path.join(
        ROOT,
        "public",
        "legal-index",
        "v0.1.0",
        "chunks",
        "ecfr.jsonl",
      ),
      "utf8",
    ),
  );
  const problems = regulationProblems(disabilities, schedule);
  if (problems.length > 0) {
    throw new Error(
      `disabilityData.json differs from the bundled regulation (${problems.length}); run scripts/rating-criteria/check.mjs:\n  ${problems.slice(0, 10).join("\n  ")}`,
    );
  }
  const { dkb, index, counts, changed } = rewriteEcfrEntries(
    readJson(opts.dkb),
    readJson(opts.index),
    disabilities,
    { generated: opts.generated, expectRemoved: opts.expectRemoved },
  );
  say(`entries before:    ${counts.before}`);
  say(`ECFR removed:      ${counts.removed}`);
  say(`ECFR added:        ${counts.added} (${counts.codes} diagnostic codes)`);
  say(`other kept:        ${counts.kept}`);
  say(`entries after:     ${counts.after}`);
  say(`version:           ${dkb.version}  generated: ${dkb.generated}`);
  if (!changed) {
    say("no change: nothing written");
    return counts;
  }
  if (opts.dryRun) {
    say("dry run: nothing written");
    return counts;
  }
  writeFileSync(opts.dkb, JSON.stringify(dkb));
  writeFileSync(opts.index, JSON.stringify(index));
  say(`wrote ${opts.dkb}`);
  say(`wrote ${opts.index}`);
  return counts;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`rewrite-ecfr-entries: ${err.message}\n`);
    process.exit(1);
  }
}
