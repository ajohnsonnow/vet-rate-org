// @vitest-environment node
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";

import {
  expectedCriteria,
  normalize,
  parseRatingSchedule,
} from "../../../scripts/rating-criteria/rating-schedule.mjs";
import { GROUP_ENTRIES } from "../../../scripts/rating-criteria/exceptions.mjs";
import {
  MAX_PART_CHARS,
  buildAllEcfrEntries,
  regulationProblems,
} from "../../../scripts/rating-criteria/rewrite-ecfr-entries.mjs";

// The browser's curated knowledge file (public/data/diamond_knowledge.json)
// carries one set of entries for 38 CFR Part 4, source "ECFR". The assistant
// quotes them to veterans, so each must say what disabilityData.json says for
// its diagnostic code, and that must be what the bundled regulation says. When
// this fails after an edit to disabilityData.json, run
//   node scripts/rating-criteria/rewrite-ecfr-entries.mjs
// and commit the file, the search index and the version it bumps.

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const dkb = readJson("public/data/diamond_knowledge.json");
const { disabilities } = readJson("src/data/disabilityData.json");
const byCode = new Map(disabilities.map((d) => [String(d.diagnosticCode), d]));
const ecfr = dkb.entries.filter((e) => e.metadata?.source === "ECFR");

const codeOf = (entry) =>
  /^DC (\S+) - /.exec(entry.metadata.condition_name)?.[1];

/** What one entry states, read back from its text. */
function parse(entry) {
  const found = { levels: {}, notes: [], head: {}, partLabel: null };
  for (const line of entry.output.split("\n")) {
    const level = /^(\d+) percent: (.*)$/.exec(line);
    const head = /^(Formula|Rated under|Special instructions): (.*)$/.exec(
      line,
    );
    const part = /^Part (\d+) of (\d+):/.exec(line);
    if (level) found.levels[level[1]] = level[2];
    else if (line.startsWith("- ")) found.notes.push(line.slice(2));
    else if (head) found.head[head[1]] = head[2];
    else if (part) found.partLabel = [Number(part[1]), Number(part[2])];
  }
  return found;
}

const grouped = new Map();
for (const e of ecfr) {
  const code = codeOf(e);
  if (!grouped.has(code)) grouped.set(code, []);
  grouped.get(code).push(e);
}

/** Where the entries for one code differ from disabilityData.json's record. */
function statedProblems(code, entries) {
  const rc = byCode.get(code).ratingCriteria;
  const parsed = entries.map(parse);
  const n = entries.length;
  const wrong = [];
  parsed.forEach(({ partLabel: label }, i) => {
    if (n === 1 ? label !== null : label?.[0] !== i + 1 || label[1] !== n) {
      wrong.push(`${code}: part ${i + 1} of ${n} is labeled ${label}`);
    }
  });
  const levels = Object.assign({}, ...parsed.map((p) => p.levels));
  const levelCount = parsed.reduce(
    (sum, p) => sum + Object.keys(p.levels).length,
    0,
  );
  if (JSON.stringify(levels) !== JSON.stringify(rc.ratings ?? {})) {
    wrong.push(`${code}: levels differ`);
  }
  if (levelCount !== Object.keys(rc.ratings ?? {}).length) {
    wrong.push(`${code}: a level is repeated or missing`);
  }
  const head = Object.assign({}, ...parsed.map((p) => p.head));
  const headWant = {
    ...(rc.formula && { Formula: rc.formula }),
    ...(rc.ratedUnder && { "Rated under": rc.ratedUnder }),
    ...(rc.specialInstructions && {
      "Special instructions": rc.specialInstructions,
    }),
  };
  if (JSON.stringify(head) !== JSON.stringify(headWant)) {
    wrong.push(`${code}: formula, rated-under or instructions differ`);
  }
  const notes = parsed.flatMap((p) => p.notes);
  if (JSON.stringify(notes) !== JSON.stringify(rc.notes ?? [])) {
    wrong.push(`${code}: notes differ`);
  }
  return wrong;
}

let schedule;
beforeAll(() => {
  schedule = parseRatingSchedule(
    readFileSync("public/legal-index/v0.1.0/chunks/ecfr.jsonl", "utf8"),
  );
});

describe("the ECFR entries in diamond_knowledge.json", () => {
  it("cover every diagnostic code in disabilityData.json once, and no other code", () => {
    expect([...grouped.keys()].sort()).toEqual([...byCode.keys()].sort());
    expect(new Set(dkb.entries.map((e) => e.id)).size).toBe(dkb.entries.length);
  });

  it("name their code and condition the way disabilityData.json does", () => {
    const wrong = ecfr.flatMap((e) => {
      const record = byCode.get(codeOf(e));
      if (!record) return [`${e.id}: no record for "${codeOf(e)}"`];
      const want = {
        condition_name: `DC ${record.diagnosticCode} - ${record.conditionName}`,
        citation: record.ratingSchedule,
        url: record.ecfrUrl,
        type: "regulation",
      };
      return Object.entries(want)
        .filter(([key, value]) => e.metadata[key] !== value)
        .map(([key]) => `${e.id}: ${key} is "${e.metadata[key]}"`)
        .concat(
          e.output.startsWith(
            `Diagnostic Code ${record.diagnosticCode}: ${record.conditionName}\n`,
          )
            ? []
            : [`${e.id}: text does not open with the code and condition`],
        );
    });
    expect(wrong).toEqual([]);
  });

  it("state exactly the levels and text of their code, with no part missing or repeated", () => {
    const wrong = [...grouped].flatMap(([code, entries]) =>
      statedProblems(code, entries),
    );
    expect(wrong).toEqual([]);
  });

  it("state the levels the bundled regulation gives for each code", () => {
    const wrong = [];
    for (const [code, entries] of grouped) {
      if (code in GROUP_ENTRIES) continue;
      const have = Object.assign({}, ...entries.map((e) => parse(e).levels));
      const want = expectedCriteria(schedule, code)?.ratings ?? {};
      const same =
        Object.keys(have).join() === Object.keys(want).join() &&
        Object.keys(want).every(
          (k) => normalize(have[k]) === normalize(want[k]),
        );
      if (!same) wrong.push(code);
    }
    expect(wrong).toEqual([]);
  });

  it("come from criteria that match the bundled regulation", () => {
    expect(regulationProblems(disabilities, schedule)).toEqual([]);
  });

  it("are the entries the generator writes from disabilityData.json now", () => {
    expect(ecfr).toEqual(buildAllEcfrEntries(disabilities));
  });

  it("stay within the context budget unless one line of the regulation is longer", () => {
    const tooLong = ecfr
      .filter((e) => e.output.length > MAX_PART_CHARS)
      .filter((e) => {
        const p = parse(e);
        return (
          Object.keys(p.levels).length +
            p.notes.length +
            Object.keys(p.head).length >
          1
        );
      })
      .map((e) => `${e.id}: ${e.output.length}`);
    expect(tooLong).toEqual([]);
  });
});
