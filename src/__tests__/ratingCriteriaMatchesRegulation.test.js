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

// Rules that 38 CFR Part 4 prints in one section for codes in another. The
// text is read from the bundled section; the codes are the ones the rule
// itself names or the table it belongs to, written out by hand.
const printedLine = (section, start) => {
  const found = schedule.linesOf
    .get(section)
    .map((cells) => cells[0])
    .find((text) => text.startsWith(start));
  if (!found) throw new Error(`§ ${section} has no line starting "${start}"`);
  return found;
};
const MARKER = /^(Note: |\([a-z0-9]\) )/;
const noteOf = ({ section, start, through, cite }) => {
  const lines = schedule.linesOf.get(section).map((cells) => cells[0]);
  const first = lines.indexOf(printedLine(section, start));
  const last = through ? lines.indexOf(printedLine(section, through)) : first;
  const text = lines
    .slice(first, last + 1)
    .join(" ")
    .replace(MARKER, "");
  return cite ? `${text} (${cite})` : text;
};
const codesShowing = (note) =>
  entries
    .filter((e) => (e.ratingCriteria.notes ?? []).includes(note))
    .map((e) => e.diagnosticCode);
const sharedRulesOn = (rules) =>
  it.each(rules)("§ $section: $start shows on exactly $codes", (rule) => {
    const note = noteOf(rule);
    expect(note.length).toBeGreaterThan(60);
    expect(codesShowing(note)).toEqual(rule.codes);
    const opening = note.slice(0, 50);
    const startingTheSame = entries
      .filter((e) =>
        (e.ratingCriteria.notes ?? []).some((n) => n.startsWith(opening)),
      )
      .map((e) => e.diagnosticCode);
    expect(startingTheSame).toEqual(rule.codes);
  });

describe("visual acuity: the one-eye rules of § 4.75", () => {
  sharedRulesOn([
    {
      section: "4.75",
      start: "(c) Service-connected visual impairment of only one eye",
      cite: "38 CFR § 4.75(c)",
      codes: ["6063", "6064", "6065", "6066"],
    },
    {
      section: "4.75",
      start: "(d) Maximum evaluation for visual impairment of one eye",
      cite: "38 CFR § 4.75(d)",
      codes: ["6063", "6064", "6065", "6066"],
    },
    {
      section: "4.75",
      start: "(e) Anatomical loss of one eye with inability to wear",
      cite: "38 CFR § 4.75(e)",
      codes: ["6063"],
    },
  ]);

  it("the cap is shown with its one exception, anatomical loss", () => {
    const six = entries.find((e) => e.diagnosticCode === "6066");
    expect(six.ratingCriteria.notes.join(" ")).toContain(
      "must not exceed 30 percent unless there is anatomical loss of the eye",
    );
  });
});

describe("peripheral nerves: the combined nerve injuries note", () => {
  const arm = [8510, 8610, 8710].flatMap((first) =>
    Array.from({ length: 10 }, (_, i) => String(first + i)),
  );

  sharedRulesOn([
    {
      section: "4.124a",
      start: "Note: Combined nerve injuries should be rated by reference",
      codes: arm,
    },
  ]);

  it("closes the table of arm nerves, so the leg nerves do not show it", () => {
    const rows = schedule.linesOf.get("4.124a");
    const at = rows.findIndex(([text]) => text.startsWith("Note: Combined"));
    expect(rows[at - 1][0]).toBe("8719 Neuralgia.");
    expect(rows.slice(at + 1, at + 3)).toEqual([
      ["", "Rating"],
      ["Sciatic nerve", ""],
    ]);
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
