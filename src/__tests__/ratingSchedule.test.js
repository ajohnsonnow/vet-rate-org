// @vitest-environment node
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";

import {
  parseRatingSchedule,
  expectedCriteria,
  compareEntry,
  sectionOf,
} from "../../scripts/rating-criteria/rating-schedule.mjs";

// Expectations here were read off the regulation by hand, so they hold the
// parser to the text rather than to its own output.

let schedule;
const levels = (code) =>
  Object.keys(expectedCriteria(schedule, code).ratings ?? {})
    .map(Number)
    .sort((a, b) => a - b);
const level = (code, pct) => expectedCriteria(schedule, code).ratings[pct];

beforeAll(() => {
  schedule = parseRatingSchedule(
    readFileSync("public/legal-index/v0.1.0/chunks/ecfr.jsonl", "utf8"),
  );
});

describe("parseRatingSchedule", () => {
  it("finds the whole schedule and skips removed codes", () => {
    expect(schedule.codes.size).toBeGreaterThan(700);
    for (const code of ["5018", "5020", "5022", "9202", "6266", "6268", "7803"])
      expect(schedule.codes.has(code), code).toBe(false);
  });

  it("reads plain tables", () => {
    expect(levels("7319")).toEqual([10, 20, 30]);
    expect(level("7319", 30)).toMatch(
      /^Abdominal pain related to defecation at least one day per week/,
    );
    expect(levels("7206")).toEqual([0, 10, 30, 50, 80]);
    expect(levels("7117")).toEqual([10, 20, 40, 60, 100]);
    expect(level("7117", 40)).toBe(
      "Characteristic attacks occurring at least daily",
    );
    expect(levels("6205")).toEqual([30, 60, 100]);
    expect(level("8520", 60)).toBe(
      "Incomplete: Severe, with marked muscular atrophy",
    );
  });

  it("keeps dominant and non-dominant columns apart", () => {
    expect(levels("5201")).toEqual([20, 30, 40]);
    expect(level("5201", 30)).toBe(
      "Flexion and/or abduction limited to 25° from side (non-dominant) / " +
        "Midway between side and shoulder level (flexion and/or abduction limited to 45°) (dominant)",
    );
    expect(levels("8510")).toEqual([20, 30, 40, 50, 60, 70]);
    expect(levels("5054")).toEqual([30, 50, 70, 90, 100]);
  });

  it("does not read footnote marks as part of the percentage", () => {
    expect(levels("5120")).toEqual([90, 100]);
    expect(levels("5275")).toEqual([10, 20, 30, 40, 50, 60]);
    expect(levels("7522")).toEqual([0]);
    expect(levels("7523")).toEqual([0, 20]);
    expect(levels("5317")).toEqual([0, 20, 40, 50]);
  });

  it("ends a sub-heading where the regulation ends it", () => {
    expect(level("5203", 10)).toBe(
      "Nonunion of: Without loose movement (dominant/non-dominant) / " +
        "Malunion of (dominant/non-dominant)",
    );
    expect(level("5255", 60)).toBe(
      "Fracture of shaft or anatomical neck of: With nonunion, without loose motion, weight bearing preserved with aid of brace / " +
        "Fracture of surgical neck of, with false joint",
    );
    expect(level("9905", 10)).toBe(
      "Interincisal range: 30 to 34 mm of maximum unassisted vertical opening. Without dietary restrictions to mechanically altered foods / " +
        "Lateral excursion range of motion: 0 to 4 mm",
    );
    expect(level("9913", 0)).toBe(
      "Where the loss of masticatory surface can be restored by suitable prosthesis",
    );
  });

  it("joins criteria that run over several rows", () => {
    expect(level("7338", 20)).toBe(
      "Irreparable hernia (new or recurrent) present for 12 months or more; with both of the following present for 12 months or more: " +
        "1. Size equal to 3 cm or greater but less than 15 cm in one dimension; and " +
        "2. Pain when performing one of the following activities: (1) bending over, (2) activities of daily living (ADLs), (3) walking, and (4) climbing stairs",
    );
    expect(level("5257", 20)).toMatch(
      /^Recurrent subluxation or instability: One of the following: \(a\) Sprain.* \(b\) Unrepaired.* \/ Patellar instability: /,
    );
    expect(levels("7806")).toEqual([0, 10, 30, 60]);
    expect(level("7806", 30)).toMatch(
      /^At least one of the following: Characteristic lesions involving 20 to 40 percent/,
    );
    expect(level("7806", 10)).toMatch(/topical|less than 6 weeks/);
    expect(levels("7817")).toEqual([0, 10, 30, 60, 100]);
  });
});

describe("expectedCriteria", () => {
  it("follows general formulas, including minimum ratings", () => {
    expect(levels("5237")).toEqual([10, 20, 30, 40, 50, 100]);
    expect(levels("9411")).toEqual([0, 10, 30, 50, 70, 100]);
    expect(levels("7005")).toEqual([10, 30, 60, 100]);
    expect(levels("7002")).toEqual([10, 30, 60, 100]);
    expect(level("7002", 100)).toMatch(
      /^During active infection with cardiac involvement.* \/ Workload of 3\.0 METs or less/,
    );
    expect(levels("7019")).toEqual([30, 60, 100]);
    expect(levels("6012")).toEqual([10, 20, 40, 60]);
    expect(levels("6017")).toEqual([30, 40, 60]);
    expect(levels("7502")).toEqual([0, 30, 60, 80, 100]);
    expect(levels("7512")).toEqual([0, 10, 20, 30, 40, 60]);
    expect(levels("6319")).toEqual([0, 100]);
    expect(expectedCriteria(schedule, "5237").formula).toMatch(
      /^General Rating Formula for Diseases and Injuries of the Spine/,
    );
  });

  it("follows a code rated as one other code", () => {
    expect(levels("7346")).toEqual(levels("7203"));
    expect(expectedCriteria(schedule, "7346").ratedUnder).toBe(
      "Rate as esophagus, stricture of (DC 7203).",
    );
    expect(levels("7354")).toEqual([0, 20, 40, 60, 100]);
  });

  it("caps neuritis and neuralgia as §§ 4.123 and 4.124 do", () => {
    expect(levels("8620")).toEqual([10, 20, 40, 60]);
    expect(levels("8720")).toEqual([10, 20]);
    expect(levels("8405")).toEqual([10, 30, 50]);
  });

  it("keeps a general instruction apart from the levels below it", () => {
    expect(level("7509", 30)).toBe(
      "Frequent attacks of colic with infection (pyonephrosis), kidney function impaired",
    );
    expect(expectedCriteria(schedule, "7509").ratedUnder).toBe(
      "Severe; Rate as renal dysfunction.",
    );
    expect(level("8100", 10)).toBe(
      "With characteristic prostrating attacks averaging one in 2 months over last several months",
    );
  });

  it("does not carry a heading into the neighbouring code", () => {
    expect(expectedCriteria(schedule, "7020").ratedUnder).toBeUndefined();
    expect(expectedCriteria(schedule, "7703").notes.join(" ")).not.toContain(
      "Myeloproliferative Disorders",
    );
    expect(schedule.codes.get("8540").group).toBeNull();
  });

  it("says which level a note such as 'this evaluation' belongs to", () => {
    const { notes } = expectedCriteria(schedule, "7903");
    expect(notes[0]).toMatch(/^For the 100 percent evaluation: .* crisis stab/);
    expect(notes[1]).toMatch(/^For the 30 percent evaluation: .* six months/);
  });

  it("leaves levels out where the regulation gives none", () => {
    for (const code of ["5010", "7311", "7507", "6090", "7917"]) {
      const c = expectedCriteria(schedule, code);
      expect(c.ratings, code).toBeUndefined();
      expect(c.ratedUnder, code).toBeTruthy();
    }
  });

  it("reads the traumatic brain injury facet table", () => {
    expect(levels("8045")).toEqual([0, 10, 40, 70, 100]);
  });
});

describe("compareEntry", () => {
  const entryFor = (code) => ({
    diagnosticCode: code,
    conditionName: schedule.codes.get(code).title,
    ratingSchedule: sectionOf(schedule, code),
    ratingCriteria: expectedCriteria(schedule, code),
  });

  it("accepts the regulation's own text", () => {
    expect(compareEntry(entryFor("7319"), schedule)).toEqual([]);
  });

  it("reports a wrong level, wrong text, a missing level and a wrong name", () => {
    const e = structuredClone(entryFor("7319"));
    e.conditionName = "Colon, Malignant";
    e.ratingCriteria.ratings = { 10: "Operable", 60: "Inoperable" };
    const kinds = compareEntry(e, schedule).map((p) => p.kind);
    expect(kinds).toContain("extra-level");
    expect(kinds).toContain("missing-level");
    expect(kinds).toContain("level-text");
    expect(kinds).toContain("name");
  });

  it("reports text that is not in the regulation", () => {
    const e = structuredClone(entryFor("7319"));
    e.ratingCriteria.notes = [
      ...e.ratingCriteria.notes,
      "Invented advice that is not in the schedule",
    ];
    expect(compareEntry(e, schedule).map((p) => p.kind)).toEqual(["notes"]);
  });

  it("reports a code that is not in the schedule", () => {
    const e = { ...entryFor("7319"), diagnosticCode: "6266" };
    expect(compareEntry(e, schedule).map((p) => p.kind)).toEqual([
      "not-in-schedule",
    ]);
  });
});
