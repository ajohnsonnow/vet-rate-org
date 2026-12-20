// @vitest-environment node
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";

import {
  compareEntry,
  parseRatingSchedule,
  unshownText,
} from "../../scripts/rating-criteria/rating-schedule.mjs";
import {
  CODES_WITHOUT_ENTRY,
  EXTRA_NOTES,
  GROUP_ENTRIES,
  NAMES,
  NOT_SHOWN,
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
        name: NAMES[e.diagnosticCode]?.name,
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

  it("group entries cover a run of codes, never one code", () => {
    for (const key of Object.keys(GROUP_ENTRIES))
      expect(key).toMatch(/^\d{4}-\d{4}$/);
  });

  it("the peripheral nerve group shows the rule that covers all its codes", () => {
    const group = entries.find((e) => e.diagnosticCode === "8510-8540");
    const one = entries.find((e) => e.diagnosticCode === "8510");
    const rule = one.ratingCriteria.notes.find((n) =>
      n.includes("wholly sensory"),
    );
    expect(group.ratingCriteria.notes).toEqual([rule]);
  });

  it("every extra note is still in use", () => {
    for (const [code, { text }] of Object.entries(EXTRA_NOTES)) {
      const entry = entries.find((e) => e.diagnosticCode === code);
      expect(entry.ratingCriteria.notes, code).toContain(text);
    }
  });

  it("every sentence of the schedule is shown or listed with a reason", () => {
    const { unshown, unused } = unshownText(schedule, entries, NOT_SHOWN);
    expect(unshown).toEqual([]);
    expect(unused).toEqual([]);
  });

  it("every exception gives its reason in words", () => {
    const reasons = [
      ...Object.entries(CODES_WITHOUT_ENTRY),
      ...Object.entries(GROUP_ENTRIES),
      ...Object.entries(EXTRA_NOTES).map(([code, e]) => [code, e.reason]),
      ...Object.entries(NAMES).map(([code, e]) => [code, e.reason]),
      ...NOT_SHOWN.map((e) => [`${e.section} ${e.text}`, e.reason]),
    ];
    const blank = reasons.filter(
      ([, reason]) => (reason?.match(/[A-Za-z]{2,}/g) ?? []).length < 3,
    );
    expect(blank).toEqual([]);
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

describe("a condition the schedule does not list", () => {
  it.each([
    "CRPS",
    "RSD",
    "reflex sympathetic dystrophy",
    "complex regional pain syndrome",
  ])("%s leads to a pointer that names no code as the rule", (term) => {
    const results = searchDisabilityData(term, disabilityData);
    expect(results.map((r) => r.diagnosticCode)).toEqual(["8510-8540"]);
    const { ratings, ratedUnder } = results[0].ratingCriteria;
    expect(ratings).toBeUndefined();
    expect(ratedUnder).toContain(
      "(CRPS), also called reflex sympathetic dystrophy (RSD), has no diagnostic code of its own",
    );
    expect(ratedUnder).toContain("38 CFR § 4.20");
  });

  it("is not offered as another name for the entry", () => {
    const { aliases } = entries.find((e) => e.diagnosticCode === "8510-8540");
    expect(aliases.join(" ")).not.toMatch(/CRPS|RSD|sympathetic|regional/);
  });
});
