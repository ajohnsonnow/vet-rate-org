// @vitest-environment node
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";

import {
  parseRatingSchedule,
  expectedCriteria,
  compareEntry,
  nameMatches,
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

const span = (from, to) =>
  Array.from({ length: to - from + 1 }, (_, i) => String(from + i));

// Code lists are the ones the regulation prints next to each rule, or were
// read off the tables by hand where it prints none.
const peripheralNerves = [
  ...span(8510, 8530),
  ...span(8610, 8630),
  ...span(8710, 8730),
];
const cranialNerves = ["05", "07", "09", "10", "11", "12"].flatMap((n) => [
  `82${n}`,
  `83${n}`,
  `84${n}`,
]);
const pulmonaryFunctionCodes = [
  ...["6600", "6603", "6604"],
  ...span(6825, 6833),
  ...span(6840, 6845),
];
const skinFormulaCodes = [
  ...["7806", "7809", "7813", "7815", "7816"],
  ...["7820", "7821", "7822", "7824"],
];
const visualAcuity = [
  ...["6000", "6001", "6002", "6006", "6007", "6008", "6009"],
  ...["6011", "6012", "6013", "6014", "6015", "6017", "6018", "6019"],
  ...["6026", "6027", "6029", "6032", "6034", "6035", "6036"],
  ...["6040", "6042", "6046", "6063", "6064", "6065", "6066"],
  ...["6081", "6091"],
];
const genitourinary = [
  ...["7500", "7501", "7502", "7504", "7507", "7508", "7509", "7511"],
  ...["7512", "7515", "7516", "7517", "7518", "7519", "7525"],
  ...span(7527, 7542),
  ...["7544", "7545"],
];

const sharedRules = [
  ["the rating should be for the mild, or at most", peripheralNerves, 63],
  ["with application of the bilateral factor", peripheralNerves, 63],
  ["combine but without the bilateral factor", cranialNerves, 18],
  ["may be rated from 10 percent to 100 percent", span(8000, 8025), 23],
  [
    "will not be combined with each other",
    [...span(6600, 6817), "6819", "6820", ...span(6822, 6847)],
    45,
  ],
  ["use post-bronchodilator results", pulmonaryFunctionCodes, 18],
  ["both greater than 100 percent", pulmonaryFunctionCodes, 18],
  ["Pulmonary function tests (PFT's) are", pulmonaryFunctionCodes, 18],
  [
    "Entitled on August 19, 1968",
    [...span(6701, 6704), ...span(6721, 6724)],
    8,
  ],
  ["Initially Evaluated After August 19, 1968", span(6730, 6732), 3],
  [
    "Do not combine ratings under diagnostic codes 7301",
    [
      ...span(7301, 7329),
      ...["7331", "7342", "7352"],
      ...span(7345, 7350),
      ...span(7355, 7357),
    ],
    31,
  ],
  ["unless otherwise directed", span(5051, 5056), 6],
  ["Only evaluate a revision procedure", span(5051, 5056), 6],
  ["The 100 percent rating for 1 year", ["5051", "5052", "5053", "5056"], 4],
  ["The 100 percent rating for 4 months", ["5054", "5055"], 2],
  ["for multiple finger amputations apply", span(5126, 5151), 26],
  ["When two or more digits of the same hand", span(5216, 5230), 15],
  [
    "Evaluation of ankylosis of the index, long",
    [...span(5216, 5223), ...span(5225, 5227)],
    11,
  ],
  ["Evaluation of ankylosis of the thumb", span(5216, 5224), 9],
  ["evaluate each digit separately", span(5228, 5230), 3],
  ["criteria contained in § 4.56", span(5301, 5323), 23],
  [
    "As applicable, consider the long-term health effects",
    ["6301", "6304", "6311", "6316", "6330", "6331", "6333", "6334", "6335"],
    9,
  ],
  [
    "Evaluate hypertension separately from hypertensive heart",
    [...span(7000, 7020), "7101"],
    19,
  ],
  ["only the predominant area of dysfunction", genitourinary, 33],
  [
    "systemic therapy is treatment that is administered",
    [...skinFormulaCodes, "7817", "7826", "7827"],
    12,
  ],
  ["same area of skin", span(7806, 7833), 25],
  ["diagnostic imaging studies include", ["9903", "9916"], 2],
  ["Separately evaluate loss of vocal", span(9900, 9918), 15],
  ["The personality disorder will be rated", span(8910, 8914), 5],
  ["on the basis of corrected distance vision", visualAcuity, 31],
  ["diagnosis of chronic fatigue syndrome requires", ["6354"], 1],
];

describe("rules printed once for a section or group", () => {
  const codesShowing = (phrase) =>
    [...schedule.codes.keys()]
      .filter((code) =>
        (expectedCriteria(schedule, code).notes ?? []).some((n) =>
          n.includes(phrase),
        ),
      )
      .sort();
  const inSchedule = (codes) => codes.filter((c) => schedule.codes.has(c));

  it.each(sharedRules)("%s", (phrase, codes, count) => {
    expect(codesShowing(phrase)).toEqual(inSchedule(codes).sort());
    expect(inSchedule(codes)).toHaveLength(count);
  });

  it("quotes each rule in full, with the regulation's exceptions", () => {
    const note = (code, start) =>
      expectedCriteria(schedule, code).notes.find((n) => n.startsWith(start));
    expect(note("8515", "The term")).toBe(
      "The term “incomplete paralysis,” with this and other peripheral nerve injuries, indicates a degree of lost or impaired function substantially less than the type picture for complete paralysis given with each nerve, whether due to varied level of the nerve lesion or to partial regeneration. When the involvement is wholly sensory, the rating should be for the mild, or at most, the moderate degree. The ratings for the peripheral nerves are for unilateral involvement; when bilateral, combine with application of the bilateral factor.",
    );
    expect(note("6829", "When evaluating based on PFT's")).toBe(
      "When evaluating based on PFT's, use post-bronchodilator results in applying the evaluation criteria in the rating schedule unless the post-bronchodilator results were poorer than the pre-bronchodilator results. In those cases, use the pre-bronchodilator values for rating purposes. (38 CFR § 4.96(d))",
    );
    expect(note("6722", "Rating coexisting")).toMatch(
      /However, in cases protected by the provisions of Pub\. L\. 90-493, the graduated ratings of 50 and 30 percent for inactive tuberculosis will not be elevated\. \(38 CFR § 4\.96\(a\)\)$/,
    );
    expect(note("6600", "Pulmonary function tests")).toMatch(
      /except: \(i\) When the results .*\(iv\) When outpatient oxygen therapy is required\./,
    );
    expect(note("5216", "Evaluation of ankylosis of the index")).toContain(
      "at proximal interphalangeal joint or proximal thereto; (ii) If both",
    );
    expect(note("7319", "Do not combine")).toMatch(
      /elevate it to the next higher evaluation if warranted by the severity of the overall disability\.$/,
    );
  });

  it("does not pass one code's section rule on to a code rated as it", () => {
    // § 4.114 leaves 7354 out although it is rated as 7345.
    expect(JSON.stringify(expectedCriteria(schedule, "7345"))).toContain(
      "Do not combine",
    );
    expect(JSON.stringify(expectedCriteria(schedule, "7354"))).not.toContain(
      "Do not combine",
    );
  });
});

describe("nameMatches", () => {
  it.each([
    ["5260", "Leg, limitation of flexion of", true],
    ["5260", "Leg, limitation of extension", false],
    ["5260", "Leg, limitation of motion", false],
    ["5260", "Leg, limitation of", false],
    ["8520", "Sciatic nerve, paralysis of", true],
    ["8520", "Femoral nerve, paralysis of", false],
    ["8520", "Paralysis of nerve", false],
    ["7003", "Pericarditis", false],
    ["7117", "", false],
  ])("%s as %s: %s", (code, name, ok) => {
    expect(nameMatches(name, schedule, code)).toBe(ok);
  });
});
