// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

import disabilityData from "../data/disabilityData.json";
import dynamicCopy from "../data/dynamicCopy.json";
import secondaryDb from "../data/secondary_conditions_db.json";
import { EVIDENCE_ADVICE } from "../data/evidenceAdvice";
import {
  EVIDENCE_REQUIREMENTS,
  getRequirements,
} from "../data/evidenceRequirements";
import { highestLevel } from "../utils/ratingLevels";

// Places outside disabilityData.json that name a diagnostic code and say what
// level or criterion it has. Each is built from the data or checked against
// it here, so none can drift. `node scripts/rating-criteria/check.mjs <code>`
// prints what the regulation says for a code.

const BY_CODE = new Map(
  disabilityData.disabilities.map((e) => [e.diagnosticCode, e]),
);
const read = (path) => readFileSync(path, "utf8");
const numbersIn = (text) => new Set(text.match(/\d+(?:\.\d+)?/g) ?? []);

describe("evidence requirements follow the rating schedule data", () => {
  const conditions = Object.entries(EVIDENCE_ADVICE);

  it("builds one condition for each piece of advice", () => {
    expect(Object.keys(EVIDENCE_REQUIREMENTS)).toEqual(
      conditions.map(([id]) => id),
    );
  });

  it.each(conditions)("%s names codes that exist", (id, advice) => {
    for (const code of advice.ratingCodes) expect(BY_CODE.has(code)).toBe(true);
    const shown = advice.diagnosticCode.match(/\d{4}/g);
    expect(shown[0]).toBe(advice.ratingCodes[0]);
    for (const code of shown) expect(BY_CODE.has(code), code).toBe(true);
  });

  it.each(conditions)(
    "%s has the levels the data has, each worded as the data words it",
    (id, advice) => {
      const built = EVIDENCE_REQUIREMENTS[id];
      const dataLevels = new Set(
        advice.ratingCodes.flatMap((code) =>
          Object.keys(BY_CODE.get(code).ratingCriteria.ratings ?? {}),
        ),
      );
      if (advice.formulaLabels) {
        expect(
          dataLevels.size,
          "formula labels are only for a code with no levels",
        ).toBe(0);
        return;
      }
      expect(Object.keys(built.ratings)).toEqual(
        [...dataLevels].sort((a, b) => a - b),
      );
      for (const [level, tier] of Object.entries(built.ratings)) {
        for (const code of advice.ratingCodes) {
          const words = BY_CODE.get(code).ratingCriteria.ratings[level];
          if (words) expect(tier.label, `${code} at ${level}`).toContain(words);
        }
        expect(tier.label.startsWith(`${level}% - `)).toBe(true);
      }
    },
  );

  it.each(conditions)(
    "%s keeps advice only for levels the data has",
    (id, advice) => {
      const levels = Object.keys(EVIDENCE_REQUIREMENTS[id].ratings);
      for (const level of Object.keys(advice.tiers))
        expect(levels, `${id} ${level}`).toContain(level);
    },
  );
});

describe("evidence advice and checklists state only what the data says", () => {
  const conditions = Object.entries(EVIDENCE_ADVICE);

  // Advice written by hand may repeat a figure from the regulation, such as
  // "FEV-1 of 56-70%". Every figure in it must be one the data shows for that
  // level. A figure the data words differently is listed with the reason:
  // ranges written out (61-85 for "greater than 60"), counts the data spells
  // as words, and CKD stage 5, which is GFR under 15.
  const SAME_RANGE_WRITTEN_OUT = {
    sinusitis: ["1", "2", "3", "6"],
    lumbar_strain: ["61", "121", "31"],
    cervical_strain: ["31", "171", "16"],
    shoulder_limitation: ["20", "30"],
    hypertension: ["109", "199", "119", "129", "1"],
    menieres: ["1", "4"],
    migraines: ["1"],
    carpal_tunnel: ["20", "40", "60"],
    diabetes: ["1", "2", "3"],
    scars_painful: ["1", "2", "3", "4", "5"],
    seizures: ["1"],
    asthma: ["1"],
    chronic_kidney_disease: ["5"],
  };

  it.each(conditions)(
    "%s advice states no figure the data does not show",
    (id, advice) => {
      const allowed = new Set(SAME_RANGE_WRITTEN_OUT[id] ?? []);
      const problems = [];
      for (const [level, items] of Object.entries(advice.tiers)) {
        const shown = numbersIn(
          advice.ratingCodes
            .map((c) => BY_CODE.get(c).ratingCriteria.ratings?.[level] ?? "")
            .join(" ") +
            ` ${level}` +
            (advice.formulaLabels?.[level] ?? ""),
        );
        for (const item of items) {
          for (const n of numbersIn(`${item.label} ${item.description}`))
            if (!shown.has(n) && !allowed.has(n))
              problems.push(`${level}%: ${n} in "${item.description}"`);
        }
      }
      expect(problems).toEqual([]);
    },
  );

  it("a level with no advice gets a checklist that quotes the data", () => {
    const tier = getRequirements("gerd", 30);
    const words = BY_CODE.get("7346").ratingCriteria.ratings["30"];
    expect(tier.ratingLabel).toBe(`30% - ${words}`);
    expect(
      tier.requirements.find((r) => r.id === "criteria").description,
    ).toContain(words);
  });

  it("the citation is the one the data gives for the code", () => {
    for (const [id, built] of Object.entries(EVIDENCE_REQUIREMENTS)) {
      const first = BY_CODE.get(EVIDENCE_ADVICE[id].ratingCodes[0]);
      expect(built.cfr.startsWith(first.ratingSchedule), id).toBe(true);
    }
  });

  it("the advice the file once carried for levels the data does not have is gone", () => {
    expect(EVIDENCE_REQUIREMENTS.anemia).toBeUndefined();
    expect(Object.keys(EVIDENCE_REQUIREMENTS.hypothyroidism.ratings)).toEqual([
      "30",
      "100",
    ]);
    expect(Object.keys(EVIDENCE_REQUIREMENTS.ibs.ratings)).toEqual([
      "10",
      "20",
      "30",
    ]);
  });
});

describe("the body map's highest levels are read from the data", () => {
  const source = read("src/components/PainPainter.jsx");

  it("types no maximum of its own", () => {
    expect(source).not.toMatch(/maxRating:\s*\d/);
  });

  it("names only codes the data has", () => {
    const codes = [...source.matchAll(/code: "(\d{4})"/g)].map((m) => m[1]);
    expect(codes.length).toBeGreaterThan(40);
    expect(codes.filter((c) => !BY_CODE.has(c))).toEqual([]);
    const suggested = [
      ...source.matchAll(/suggestedCodes: \[([^\]]*)\]/g),
    ].flatMap((m) => m[1].match(/\d{4}/g));
    expect(suggested.filter((c) => !BY_CODE.has(c))).toEqual([]);
  });

  it.each([
    ["5297", undefined, 50],
    ["7346", undefined, 80],
    ["7301", undefined, 80],
    ["5243", undefined, 100],
    ["5201", "minor", 30],
    ["5201", "major", 40],
    ["5200", "minor", 40],
    ["5200", "major", 50],
    ["8515", "minor", 60],
    ["8515", "major", 70],
    ["6260", undefined, 10],
  ])("%s %s tops out at %i", (code, hand, expected) => {
    expect(highestLevel(code, hand)).toBe(expected);
  });

  it("gives nothing for a code with no levels of its own", () => {
    expect(highestLevel("6100")).toBeNull();
    expect(highestLevel("0000")).toBeNull();
  });
});

describe("the secondary-condition list names codes that are those conditions", () => {
  const WHAT_THE_CODE_IS = {
    6100: /Hearing/,
    6260: /Tinnitus/,
    6817: /Pulmonary/,
    6847: /Sleep Apnea/,
    7005: /Coronary|Heart/,
    7010: /Tachycardia|Fibrillation/,
    7101: /Hypertens/,
    7206: /reflux|GERD/i,
    7319: /Irritable Bowel/,
    7522: /Erectile/,
    7527: /Prostate/,
    7542: /bladder/i,
    7913: /Diabetes/,
    8007: /Brain, vessels/,
    8008: /Brain, vessels/,
    8009: /Brain, vessels/,
    8045: /Brain Injury/,
    8100: /Migraine/,
    8510: /radicular/i,
    8513: /radicular/i,
    8520: /Sciatic/,
    9326: /Neurocognitive/,
    9400: /Anxiety/,
    9411: /Post-Traumatic/,
    9434: /Depressive/,
    9905: /Temporomandibular/,
    5284: /Foot/,
  };

  const named = [];
  const collect = (node) => {
    if (Array.isArray(node)) node.forEach(collect);
    else if (node && typeof node === "object") {
      if (typeof node.ecfr_diagnostic_code === "string")
        for (const code of node.ecfr_diagnostic_code.match(/\b\d{4}\b/g) ?? [])
          named.push([code, node.condition ?? node.name]);
      Object.values(node).forEach(collect);
    }
  };
  collect(secondaryDb);

  it("finds the codes", () => {
    expect(named.length).toBeGreaterThan(30);
  });

  it("every code named is one that has been looked at, and means that condition", () => {
    const unreviewed = [...new Set(named.map(([code]) => code))].filter(
      (code) => !(code in WHAT_THE_CODE_IS),
    );
    expect(unreviewed).toEqual([]);
    const wrong = named
      .filter(
        ([code]) =>
          !WHAT_THE_CODE_IS[code].test(BY_CODE.get(code).conditionName),
      )
      .map(([code, name]) => `${name}: ${code}`);
    expect(wrong).toEqual([]);
  });

  it("pulmonary hypertension is not filed under systemic hypertension", () => {
    const pairs = named.filter(([, name]) =>
      /Pulmonary Hypertension/.test(name),
    );
    expect(pairs).toEqual([["6817", "Pulmonary Hypertension"]]);
  });
});

describe("no copy says more was checked than was", () => {
  it("the glossary does not call itself verified", () => {
    expect(read("src/utils/vaGlossary.js")).not.toMatch(/verified against/i);
  });

  it("the condition counter reports a count and nothing about validation", () => {
    const source = read("src/utils/disabilityCount.js");
    expect(source).not.toMatch(/validated|validationDate|WithValidation/);
  });

  it("the copy deck says compared, not validated or read line by line", () => {
    const values = [];
    const walk = (node) => {
      if (typeof node === "string") values.push(node);
      else if (node && typeof node === "object")
        Object.values(node).forEach(walk);
    };
    walk(dynamicCopy);
    const claims = values.filter((v) =>
      /validated|cross-referenc|line by line|by hand/i.test(v),
    );
    expect(claims).toEqual([]);
  });

  it("the exam simulator names the regulation text it follows", () => {
    const source = read("src/components/CAPSimulator.jsx").replace(/\s+/g, " ");
    expect(source).toContain("July 2026 text of 38 CFR Part 4");
    expect(source).not.toMatch(/38 CFR Part 4 as of January 2026/);
  });

  it("the knowledge base panel does not certify the eCFR copy as current", () => {
    const source = read("src/components/KnowledgeBaseStatus.jsx");
    expect(source).not.toMatch(/ecfrCurrent|eCFR Current|Diamond Certified/);
  });

  it("the evidence advice file does not claim a date or a source it cannot back", () => {
    const source = read("src/data/evidenceAdvice.js");
    expect(source).not.toMatch(/SOURCED DIRECTLY|Last Updated: January/i);
  });
});

describe("Secondary Scout's condition list pairs names with codes that exist", () => {
  const lines = read("src/components/SecondaryScoutLauncher.jsx").split("\n");
  const pairs = lines
    .map((line) => /^\s*"([^"]+?) \(DC (\d{4})\)",?$/.exec(line))
    .filter(Boolean)
    .map(([, name, code]) => ({ name, code }));
  const words = (text) =>
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z ]/g, " ")
        .split(/\s+/)
        .filter(
          (w) => w.length > 2 && !["and", "the", "other", "with"].includes(w),
        )
        .map((w) => w.replace(/s$/, "")),
    );

  // The code names a different thing in words, but the schedule rates the
  // condition under it: hepatitis under chronic liver disease, urinary
  // incontinence under voiding dysfunction, and so on.
  const RATED_UNDER_THIS_CODE = new Set([
    "Cholesteatoma 6200",
    "Hepatitis B 7345",
    "Arteriosclerosis Obliterans 7114",
    "Lymphedema 7121",
    "Esophagus, Spasm of 7204",
    "Cholecystitis, Chronic 7314",
    "Cholelithiasis 7314",
    "Celiac Disease 7325",
    "Malabsorption Syndrome 7325",
    "Fecal Incontinence 7332",
    "Urinary Incontinence 7542",
    "Urinary Frequency 7542",
    "Urinary Tract Infection 7512",
    "Spleen, Removal of 7706",
    "Pemphigus 7815",
    "Pheochromocytoma 7915",
    "Osteoradionecrosis 9900",
  ]);

  it("finds the pairs", () => {
    expect(pairs.length).toBeGreaterThan(300);
  });

  it("every code is in the data", () => {
    expect(
      pairs
        .filter(({ code }) => !BY_CODE.has(code))
        .map((p) => `${p.name} ${p.code}`),
    ).toEqual([]);
  });

  it("every code is the named condition's, or listed as the one it is rated under", () => {
    const strangers = pairs
      .filter(({ code }) => BY_CODE.has(code))
      .filter(({ name, code }) => {
        const entry = BY_CODE.get(code);
        const theirs = words(
          `${entry.conditionName} ${(entry.aliases ?? []).join(" ")}`,
        );
        return (
          ![...words(name)].some((w) => theirs.has(w)) &&
          !RATED_UNDER_THIS_CODE.has(`${name} ${code}`)
        );
      })
      .map(
        ({ name, code }) =>
          `${name} ${code}: ${BY_CODE.get(code).conditionName}`,
      );
    expect(strangers).toEqual([]);
  });

  it("the listed exceptions are still in the list", () => {
    const have = new Set(pairs.map(({ name, code }) => `${name} ${code}`));
    expect([...RATED_UNDER_THIS_CODE].filter((k) => !have.has(k))).toEqual([]);
  });

  it("the code lookup does not match a short alias inside a longer name", () => {
    const source = read("src/components/SecondaryScoutLauncher.jsx");
    expect(source).toMatch(/key\.length > 5 && lowerName\.includes\(key\)/);
  });
});

describe("the condition picker's code ranges are read from the data", () => {
  it("types none of its own", () => {
    expect(read("src/components/QuickConditionPicker.jsx")).not.toMatch(
      /\(DC \d{4}-\d{4}\)/,
    );
  });
});

describe("the symptom logger's migraine levels are the data's words", () => {
  const source = read("src/components/SymptomLogger.jsx").replace(/\s+/g, " ");

  it.each(Object.entries(BY_CODE.get("8100").ratingCriteria.ratings))(
    "%s%% says what the data says",
    (level, words) => {
      expect(source).toContain(`rating: ${level}, description: "${words}"`);
    },
  );

  it("does not claim 50% is one attack a month", () => {
    expect(source).not.toMatch(/50% migraines need/);
  });
});
