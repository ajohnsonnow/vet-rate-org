#!/usr/bin/env node
/**
 * Compares src/data/disabilityData.json with the bundled 38 CFR Part 4.
 * Reads local files only and changes nothing.
 *
 *   node scripts/rating-criteria/check.mjs              list every difference
 *   node scripts/rating-criteria/check.mjs --summary    counts only
 *   node scripts/rating-criteria/check.mjs 7319 8520    show the regulation's
 *                                                       criteria for these codes
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  compareEntry,
  expectedCriteria,
  parseRatingSchedule,
  unshownText,
} from "./rating-schedule.mjs";
import { EXTRA_NOTES, GROUP_ENTRIES, NAMES, NOT_SHOWN } from "./exceptions.mjs";

const read = (path) =>
  readFileSync(
    fileURLToPath(new URL(`../../${path}`, import.meta.url)),
    "utf8",
  );

const schedule = parseRatingSchedule(
  read("public/legal-index/v0.1.0/chunks/ecfr.jsonl"),
);
const args = process.argv.slice(2);
const codes = args.filter((a) => /^\d{4}$/.test(a));

if (codes.length) {
  for (const code of codes) {
    const title = schedule.codes.get(code)?.title ?? "";
    console.log(`${code} ${title}`);
    console.log(JSON.stringify(expectedCriteria(schedule, code), null, 2));
  }
} else {
  const { disabilities } = JSON.parse(read("src/data/disabilityData.json"));
  const compared = disabilities.filter(
    (e) => !(e.diagnosticCode in GROUP_ENTRIES),
  );
  const kinds = {};
  let matching = 0;
  for (const entry of compared) {
    const extra = EXTRA_NOTES[entry.diagnosticCode];
    const problems = compareEntry(entry, schedule, {
      allow: extra ? [extra.text] : [],
      name: NAMES[entry.diagnosticCode]?.name,
    });
    if (!problems.length) matching += 1;
    for (const kind of new Set(problems.map((p) => p.kind)))
      kinds[kind] = (kinds[kind] ?? 0) + 1;
    if (!args.includes("--summary"))
      for (const p of problems) console.log(p.code, p.kind, p.detail ?? "");
  }
  console.log(
    `${compared.length} entries compared, ${matching} match, ${compared.length - matching} differ`,
  );
  console.log("entries with each kind of difference:", kinds);
  const { unshown } = unshownText(schedule, disabilities, NOT_SHOWN);
  for (const text of unshown) console.log("not shown or listed:", text);
  console.log(`${unshown.length} sentences neither shown nor listed`);
  if (matching < compared.length || unshown.length) process.exitCode = 1;
}
