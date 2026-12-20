// @vitest-environment node
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";

import {
  compareEntry,
  parseRatingSchedule,
} from "../../scripts/rating-criteria/rating-schedule.mjs";
import {
  CODES_WITHOUT_ENTRY,
  EXTRA_NOTES,
  GROUP_ENTRIES,
} from "../../scripts/rating-criteria/exceptions.mjs";
import disabilityData from "../data/disabilityData.json";
import { searchDisabilityData } from "../utils/searchUtils";

// Veterans plan claims around these percentages. Every entry must say what the
// bundled 38 CFR Part 4 says. `node scripts/rating-criteria/check.mjs <code>`
// prints the regulation's criteria for a code when this fails.

const entries = disabilityData.disabilities;
const single = entries.filter((e) => !(e.diagnosticCode in GROUP_ENTRIES));
let schedule;

beforeAll(() => {
  schedule = parseRatingSchedule(
    readFileSync("public/legal-index/v0.1.0/chunks/ecfr.jsonl", "utf8"),
  );
});

describe("rating criteria match 38 CFR Part 4", () => {
  it("every entry has the regulation's levels, text and name", () => {
    const problems = single.flatMap((e) => {
      const extra = EXTRA_NOTES[e.diagnosticCode];
      return compareEntry(e, schedule, {
        allow: extra ? [extra.text] : [],
      }).map((p) => `${p.code} ${p.kind}: ${p.detail ?? ""}`.slice(0, 300));
    });
    expect(problems).toEqual([]);
  });

  it("every code in the schedule has exactly one entry", () => {
    const have = entries.map((e) => e.diagnosticCode);
    expect(have).toHaveLength(new Set(have).size);
    const missing = [...schedule.codes.keys()].filter((c) => !have.includes(c));
    expect(missing).toEqual(Object.keys(CODES_WITHOUT_ENTRY));
  });

  it("group entries state no percentages and only name codes in the schedule", () => {
    const groups = entries.filter((e) => e.diagnosticCode in GROUP_ENTRIES);
    expect(groups.map((e) => e.diagnosticCode).sort()).toEqual(
      Object.keys(GROUP_ENTRIES).sort(),
    );
    for (const { diagnosticCode, ratingCriteria } of groups) {
      expect(ratingCriteria.ratings, diagnosticCode).toBeUndefined();
      const named = ratingCriteria.ratedUnder.match(/\b\d{4}\b/g);
      expect(named.filter((c) => !schedule.codes.has(c))).toEqual([]);
    }
  });

  it("every extra note is still in use", () => {
    for (const [code, { text, reason }] of Object.entries(EXTRA_NOTES)) {
      const entry = entries.find((e) => e.diagnosticCode === code);
      expect(entry.ratingCriteria.notes, code).toContain(text);
      expect(reason).toBeTruthy();
    }
  });
});

describe("links between conditions use codes that exist", () => {
  const codes = new Set(entries.map((e) => e.diagnosticCode));

  it("related secondary conditions", () => {
    const broken = entries.flatMap((e) =>
      (e.relatedSecondaryConditions ?? [])
        .filter((r) => r.diagnosticCode && !codes.has(r.diagnosticCode))
        .map((r) => `${e.diagnosticCode}: ${r.name} ${r.diagnosticCode}`),
    );
    expect(broken).toEqual([]);
  });

  it("the synonym dictionary", () => {
    const broken = Object.entries(disabilityData.synonymDictionary).flatMap(
      ([word, list]) =>
        list
          .filter((t) => /^\d{4}$/.test(t) && !codes.has(t))
          .map((t) => `${word}: ${t}`),
    );
    expect(broken).toEqual([]);
  });
});

describe("common names and old codes lead to the current code", () => {
  it.each([
    ["heart failure", "7020"],
    ["PAD", "7114"],
    ["Meniere's disease", "6205"],
    ["vertigo", "6204"],
    ["hearing loss", "6100"],
    ["type 2 diabetes", "7913"],
    ["Bell's palsy", "8207"],
    ["chronic kidney disease", "7502"],
    ["vision loss", "6066"],
    ["iritis", "6000"],
    ["flat feet", "5276"],
    ["kidney stones", "7508"],
    ["6266", "6204"],
    ["6268", "6205"],
    ["6079", "6066"],
  ])("%s -> %s", (term, code) => {
    const [first] = searchDisabilityData(term, disabilityData);
    expect(first.diagnosticCode).toBe(code);
  });
});
