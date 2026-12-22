// @vitest-environment node
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";

import {
  expectedCriteria,
  normalize,
  parseRatingSchedule,
} from "../../../scripts/rating-criteria/rating-schedule.mjs";
import {
  EXTRA_NOTES,
  GROUP_ENTRIES,
} from "../../../scripts/rating-criteria/exceptions.mjs";
import {
  MAX_PART_CHARS,
  OUTSIDE_SCHEDULE_NOTE,
  buildAllEcfrEntries,
  regulationProblems,
  sentencePieces,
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

/** What one entry states, read back from its text, line by line. */
function parse(entry) {
  const items = [];
  let partLabel = null;
  for (const line of entry.output.split("\n")) {
    const cont =
      /^(Formula|Rated under|Special instructions|\d+ percent|Note) \(continued\): (.*)$/.exec(
        line,
      );
    const level = /^(\d+) percent: (.*)$/.exec(line);
    const head = /^(Formula|Rated under|Special instructions): (.*)$/.exec(
      line,
    );
    const part = /^Part (\d+) of (\d+):/.exec(line);
    if (cont) items.push({ kind: "continued", key: cont[1], text: cont[2] });
    else if (level)
      items.push({ kind: "level", key: level[1], text: level[2] });
    else if (line.startsWith("- ")) {
      const outside = line.startsWith(`- ${OUTSIDE_SCHEDULE_NOTE}`);
      const text = line.slice(outside ? 2 + OUTSIDE_SCHEDULE_NOTE.length : 2);
      items.push({ kind: "note", outside, text });
    } else if (head) items.push({ kind: "head", key: head[1], text: head[2] });
    else if (part) partLabel = [Number(part[1]), Number(part[2])];
  }
  return { items, partLabel };
}

/**
 * What a code's entries state together, in order. A line the generator cut
 * between sentences is rejoined with the one space it replaced.
 */
function assemble(entries) {
  const out = { levels: {}, notes: [], outside: [], head: {}, levelCount: 0 };
  for (const { items } of entries.map(parse)) {
    for (const { kind, key, text, outside } of items) {
      if (kind === "level") {
        out.levels[key] = text;
        out.levelCount += 1;
      } else if (kind === "head") out.head[key] = text;
      else if (kind === "note") {
        out.notes.push(text);
        out.outside.push(outside);
      } else if (key === "Note") out.notes[out.notes.length - 1] += ` ${text}`;
      else if (key.endsWith(" percent"))
        out.levels[key.split(" ")[0]] += ` ${text}`;
      else out.head[key] += ` ${text}`;
    }
  }
  return out;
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
  const n = entries.length;
  const wrong = [];
  entries.map(parse).forEach(({ partLabel: label }, i) => {
    if (n === 1 ? label !== null : label?.[0] !== i + 1 || label[1] !== n) {
      wrong.push(`${code}: part ${i + 1} of ${n} is labeled ${label}`);
    }
  });
  const stated = assemble(entries);
  if (JSON.stringify(stated.levels) !== JSON.stringify(rc.ratings ?? {})) {
    wrong.push(`${code}: levels differ`);
  }
  if (stated.levelCount !== Object.keys(rc.ratings ?? {}).length) {
    wrong.push(`${code}: a level is repeated or missing`);
  }
  const headWant = {
    ...(rc.formula && { Formula: rc.formula }),
    ...(rc.ratedUnder && { "Rated under": rc.ratedUnder }),
    ...(rc.specialInstructions && {
      "Special instructions": rc.specialInstructions,
    }),
  };
  if (JSON.stringify(stated.head) !== JSON.stringify(headWant)) {
    wrong.push(`${code}: formula, rated-under or instructions differ`);
  }
  if (JSON.stringify(stated.notes) !== JSON.stringify(rc.notes ?? [])) {
    wrong.push(`${code}: notes differ`);
  }
  const marked = stated.notes.filter((_, i) => stated.outside[i]);
  const outsideWant = EXTRA_NOTES[code] ? [EXTRA_NOTES[code].text] : [];
  if (JSON.stringify(marked) !== JSON.stringify(outsideWant)) {
    wrong.push(`${code}: notes marked as outside the schedule differ`);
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
      const have = assemble(entries).levels;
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
});

describe("the ECFR entries' notes and parts", () => {
  it("label every EXTRA_NOTES note as not part of the rating schedule, and no other note", () => {
    expect(Object.keys(EXTRA_NOTES).length).toBeGreaterThan(0);
    for (const [code, { text }] of Object.entries(EXTRA_NOTES)) {
      const stated = assemble(grouped.get(code));
      expect(stated.notes.filter((_, i) => stated.outside[i])).toEqual([text]);
    }
    const others = [...grouped]
      .filter(([code]) => !(code in EXTRA_NOTES))
      .filter(([, entries]) =>
        entries.some((e) => e.output.includes(OUTSIDE_SCHEDULE_NOTE)),
      );
    expect(others.map(([code]) => code)).toEqual([]);
  });

  it("keep every entry within the context budget, MAX_PART_CHARS", () => {
    const tooLong = ecfr
      .filter((e) => e.output.length > MAX_PART_CHARS)
      .map((e) => `${e.id}: ${e.output.length}`);
    expect(tooLong).toEqual([]);
  });

  it("rejoin a line cut between parts into exactly the disabilityData.json text", () => {
    const cut = ecfr.filter((e) => /^.+ \(continued\): /m.test(e.output));
    expect(cut.length).toBeGreaterThan(0);
    for (const code of new Set(cut.map(codeOf))) {
      const rc = byCode.get(code).ratingCriteria;
      const stated = assemble(grouped.get(code));
      expect(stated.head["Special instructions"] ?? null).toBe(
        rc.specialInstructions ?? null,
      );
      expect(stated.levels).toEqual(rc.ratings ?? {});
      expect(stated.notes).toEqual(rc.notes ?? []);
    }
  });
});

describe("sentencePieces", () => {
  const text =
    "Rate under 38 CFR 4.124a. See Pub. L. 90-493 for No. 5 cases. Pay 4.5 percent. Then stop.";

  it("gives the text back when its pieces are joined by one space", () => {
    const pieces = sentencePieces(text, 35);
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.join(" ")).toBe(text);
    expect(pieces.every((p) => p.length <= 35)).toBe(true);
  });

  it("does not cut after an abbreviation or inside a decimal", () => {
    const pieces = sentencePieces(text, 35);
    expect(pieces.some((p) => p.endsWith("Pub."))).toBe(false);
    expect(pieces.some((p) => p.endsWith("No."))).toBe(false);
    expect(pieces.some((p) => p.endsWith("4.5"))).toBe(false);
  });

  it("returns short text whole and throws on a sentence longer than the limit", () => {
    expect(sentencePieces("One. Two.", 50)).toEqual(["One. Two."]);
    expect(() => sentencePieces(`${"a".repeat(60)}. Next.`, 40)).toThrow(
      /one sentence is/,
    );
  });
});
