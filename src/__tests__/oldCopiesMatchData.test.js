// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

import disabilityData from "../data/disabilityData.json";
import dynamicCopy from "../data/dynamicCopy.json";
import secondaryDb from "../data/secondary_conditions_db.json";
import pactActData from "../data/pactActData.json";
import { EVIDENCE_ADVICE } from "../data/evidenceAdvice";
import {
  EVIDENCE_REQUIREMENTS,
  clausesOf,
  isAlternatives,
  getRequirements,
} from "../data/evidenceRequirements";
import { findDCCode } from "../utils/findDCCode";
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
// Words that many unrelated conditions share, which say nothing about whether
// two names mean the same condition.
const GENERIC_WORDS = new Set([
  "and",
  "the",
  "other",
  "with",
  "chronic",
  "disease",
  "disorder",
  "syndrome",
  "injury",
  "residual",
  "condition",
]);
const words = (text) =>
  new Set(
    text
      .toLowerCase()
      .replace(/[^a-z ]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !GENERIC_WORDS.has(w))
      .map((w) => w.replace(/s$/, "")),
  );
const shareAWord = (name, entry) => {
  const theirs = words(
    `${entry.conditionName} ${(entry.aliases ?? []).join(" ")}`,
  );
  return [...words(name)].some((w) => theirs.has(w));
};

// A clause of the General Rating Formula applies to a segment of the spine if
// it names that segment, the entire spine, or neither segment.
const inSegment = (clause, segment) => {
  const other = segment === "cervical" ? "thoracolumbar" : "cervical";
  return (
    /entire spine/i.test(clause) ||
    !new RegExp(other, "i").test(clause) ||
    new RegExp(segment, "i").test(clause)
  );
};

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
      const wanted = [...dataLevels]
        .filter((level) =>
          advice.segment
            ? BY_CODE.get(advice.ratingCodes[0])
                .ratingCriteria.ratings[level].split(/;\s*or,?\s*/)
                .some((clause) => inSegment(clause, advice.segment))
            : true,
        )
        .sort((a, b) => a - b);
      expect(Object.keys(built.ratings)).toEqual(wanted);
      for (const [level, tier] of Object.entries(built.ratings)) {
        for (const code of advice.ratingCodes) {
          const text = BY_CODE.get(code).ratingCriteria.ratings[level];
          if (text && !advice.segment)
            expect(tier.label, `${code} at ${level}`).toContain(text);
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

// Advice written by hand may repeat a figure from the regulation, such as
// "FEV-1 of 56-70%". Every figure in it must be one the data shows for that
// level, in the words the built level shows (a spine condition shows only its
// own segment). A figure the data words differently is listed with the reason.
const SAME_RANGE_WRITTEN_OUT = {
  // the one-year period after service in which a chronic disease is presumed
  // to have started in service (38 CFR 3.307, 3.309), which is not a rating figure
  hypertension: ["1"],
  // "once a month" and "one to four times a month" are written as words
  menieres: ["1", "4"],
  diabetes: ["1", "2", "3"],
  // "One or two scars", "Three or four", "Five or more"
  scars_painful: ["1", "2", "3", "4", "5"],
};

// Figures a tip may state that no rating level states. The cervical and jaw
// figures are in the data's own notes (checked below). The knee and ankle
// normal ranges are only in the Plate II image of 38 CFR 4.71, so the text
// cannot confirm them. The rest are codes or periods the tip itself names.
const TIP_FIGURES = {
  lumbar_strain: ["8520"],
  cervical_strain: ["45", "80"],
  knee_limitation: ["140", "5257"],
  ankle_limitation: ["20", "45"],
  hypertension: ["3"],
  radiculopathy: ["8510", "8519"],
  tmj: ["35", "50"],
  scars_painful: ["7801", "7805"],
};

// A section number or the DD-214 form is a name, not a figure.
const citationsRemoved = (text) =>
  text
    .replace(/38 CFR (?:§ ?)?[\d.]+[a-z]?|§ ?[\d.]+[a-z]?/g, "")
    .replace(/Note \(\d\)|DD-214/g, "");

const shownFor = (id, level) =>
  numbersIn(EVIDENCE_REQUIREMENTS[id].ratings[level].label);

describe("evidence advice and checklists state only what the data says", () => {
  const conditions = Object.entries(EVIDENCE_ADVICE);

  it.each(conditions)(
    "%s advice states no figure the data does not show",
    (id, advice) => {
      const allowed = new Set(SAME_RANGE_WRITTEN_OUT[id] ?? []);
      const problems = [];
      for (const [level, items] of Object.entries(advice.tiers)) {
        const shown = shownFor(id, level);
        for (const item of items) {
          if (item.from) continue;
          for (const n of numbersIn(`${item.label} ${item.description}`))
            if (!shown.has(n) && !allowed.has(n))
              problems.push(`${level}%: ${n} in "${item.description}"`);
        }
      }
      expect(problems).toEqual([]);
    },
  );
});

describe("evidence tips and the figures reviewed by hand", () => {
  const conditions = Object.entries(EVIDENCE_ADVICE);

  it.each(conditions)(
    "%s tips state no figure that is not a level, a code or a reviewed one",
    (id, advice) => {
      const allowed = new Set([
        ...(TIP_FIGURES[id] ?? []),
        ...advice.ratingCodes,
      ]);
      const levelsShown = new Set(
        Object.values(EVIDENCE_REQUIREMENTS[id].ratings).flatMap((r) => [
          ...numbersIn(r.label),
        ]),
      );
      const problems = [];
      for (const tip of advice.tips)
        for (const n of numbersIn(citationsRemoved(tip)))
          if (!levelsShown.has(n) && !allowed.has(n))
            problems.push(`${n} in "${tip}"`);
      expect(problems).toEqual([]);
    },
  );

  it("every figure on a reviewed list is used by that condition's advice", () => {
    const unused = [];
    for (const [id, figures] of Object.entries(SAME_RANGE_WRITTEN_OUT)) {
      const text = Object.values(EVIDENCE_ADVICE[id].tiers)
        .flat()
        .filter((i) => !i.from)
        .map((i) => `${i.label} ${i.description}`)
        .join(" ");
      const used = numbersIn(text);
      for (const n of figures) if (!used.has(n)) unused.push(`${id} ${n}`);
    }
    for (const [id, figures] of Object.entries(TIP_FIGURES)) {
      const used = numbersIn(
        citationsRemoved(EVIDENCE_ADVICE[id].tips.join(" ")),
      );
      for (const n of figures) if (!used.has(n)) unused.push(`${id} tip ${n}`);
    }
    expect(unused).toEqual([]);
  });

  it("a level with no advice gets a checklist that quotes the data", () => {
    const tier = getRequirements("gerd", 30);
    const words = BY_CODE.get("7206").ratingCriteria.ratings["30"];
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

describe("evidence advice is filed under the code the data gives the condition", () => {
  const conditions = Object.entries(EVIDENCE_ADVICE);

  // A condition whose plain name shares no word with the schedule's name for
  // the code. Each is the schedule's own name for it.
  const NAMED_DIFFERENTLY = {
    dry_eye:
      "no code names dry eye; 6025, the lacrimal apparatus, is the code the schedule offers for it",
    urinary_frequency:
      "7542 is Neurogenic bladder, which the schedule rates as voiding dysfunction",
  };

  it.each(conditions)(
    "%s is named in words the data's name for its first code shares",
    (id, advice) => {
      const entry = BY_CODE.get(advice.ratingCodes[0]);
      if (id in NAMED_DIFFERENTLY) return;
      expect(
        shareAWord(advice.name, entry),
        `${advice.name} is filed under ${entry.diagnosticCode} (${entry.conditionName})`,
      ).toBe(true);
    },
  );

  it("plantar fasciitis is rated under its own code, and says nothing of another foot code", () => {
    expect(EVIDENCE_ADVICE.plantar_fasciitis.ratingCodes).toEqual(["5269"]);
    expect(BY_CODE.get("5269").conditionName).toMatch(/Plantar fasciitis/i);
    expect(EVIDENCE_ADVICE.plantar_fasciitis.tips.join(" ")).not.toMatch(
      /5276|5284/,
    );
    expect(
      Object.keys(EVIDENCE_REQUIREMENTS.plantar_fasciitis.ratings),
    ).toEqual(Object.keys(BY_CODE.get("5269").ratingCriteria.ratings));
  });

  it("GERD is filed under the reflux code, not the hiatal hernia code", () => {
    expect(EVIDENCE_ADVICE.gerd.ratingCodes).toEqual(["7206"]);
    expect(BY_CODE.get("7206").conditionName).toMatch(/GERD/);
  });

  it("each listed exception is still needed", () => {
    expect(
      Object.keys(NAMED_DIFFERENTLY).filter(
        (id) =>
          !(id in EVIDENCE_ADVICE) ||
          shareAWord(
            EVIDENCE_ADVICE[id].name,
            BY_CODE.get(EVIDENCE_ADVICE[id].ratingCodes[0]),
          ),
      ),
    ).toEqual([]);
  });
});

describe("the two spine conditions take only their own segment of code 5237", () => {
  const cervical = EVIDENCE_REQUIREMENTS.cervical_strain.ratings;
  const lumbar = EVIDENCE_REQUIREMENTS.lumbar_strain.ratings;

  it("cervical strain has no 50% level and lumbar strain has no 30% level", () => {
    expect(Object.keys(cervical)).not.toContain("50");
    expect(Object.keys(lumbar)).not.toContain("30");
    expect(Object.keys(cervical)).toContain("30");
    expect(Object.keys(lumbar)).toContain("50");
  });

  it("both reach 100% only through the entire spine", () => {
    for (const ratings of [cervical, lumbar])
      expect(ratings[100].label).toBe(
        "100% - Unfavorable ankylosis of the entire spine",
      );
  });

  it("no cervical criterion names the thoracolumbar spine, or the reverse, unless it is the whole spine", () => {
    const crossed = [];
    for (const [name, ratings, other] of [
      ["cervical", cervical, /thoracolumbar/i],
      ["lumbar", lumbar, /cervical/i],
    ])
      for (const [level, tier] of Object.entries(ratings))
        for (const clause of clausesOf(tier.label.replace(/^\d+% - /, "")))
          if (other.test(clause)) crossed.push(`${name} ${level}%: ${clause}`);
    expect(crossed).toEqual([]);
  });

  it("the criterion lists keep the data's own clauses for their segment", () => {
    const text = BY_CODE.get("5237").ratingCriteria.ratings;
    expect(cervical[30].label).toContain(clausesOf(text[30])[0]);
    expect(lumbar[40].label.toLowerCase()).toContain(clausesOf(text[40])[1]);
    expect(lumbar[10].label).toContain("muscle spasm, guarding, or localized");
    expect(cervical[10].label).toContain("vertebral body fracture");
  });
});

const OFF_THE_LEVEL = new Set(["diagnosis", "stressor", "nexus", "diabetes"]);
// Two required items that the regulation does ask for together: both of its
// clauses need the restricted diet, so medication and diet are both needed.
const BOTH_REQUIRED = new Set(["diabetes 20"]);

describe("advice asks for no more than the regulation does", () => {
  it("a level of several alternatives has one required item for them, not one each", () => {
    const tooMany = [];
    for (const [id, advice] of Object.entries(EVIDENCE_ADVICE)) {
      if (advice.ratingCodes.length > 1) continue;
      for (const [level, tier] of Object.entries(
        EVIDENCE_REQUIREMENTS[id].ratings,
      )) {
        const text = tier.label.replace(/^\d+% - /, "");
        const clauses = isAlternatives(text) ? clausesOf(text) : [text];
        const required = tier.requirements.filter(
          (r) => r.type === "required" && !OFF_THE_LEVEL.has(r.id),
        );
        if (
          clauses.length > 1 &&
          required.length > 1 &&
          !BOTH_REQUIRED.has(`${id} ${level}`)
        )
          tooMany.push(
            `${id} ${level}%: ${required.map((r) => r.id).join(", ")}`,
          );
      }
    }
    expect(tooMany).toEqual([]);
  });

  it.each([
    ["asthma", 10],
    ["asthma", 100],
    ["copd", 100],
    ["sinusitis", 50],
    ["eczema", 60],
    ["chronic_kidney_disease", 100],
    ["hypertension", 10],
    ["seizures", 20],
  ])(
    "%s at %i percent lists every alternative as 'any one of these'",
    (id, level) => {
      const text = BY_CODE.get(EVIDENCE_ADVICE[id].ratingCodes[0])
        .ratingCriteria.ratings[level];
      const item = getRequirements(id, level).requirements.find(
        (r) => r.id === "criteria",
      );
      expect(item.type).toBe("required");
      expect(item.label).toBe("Records Showing Any One of These");
      for (const clause of clausesOf(text))
        expect(item.description).toContain(clause);
    },
  );

  it("kidney disease at 100% keeps 'for at least 3 consecutive months' with the GFR clause", () => {
    const item = getRequirements(
      "chronic_kidney_disease",
      100,
    ).requirements.find((r) => r.id === "criteria");
    expect(item.description).toContain(
      "for at least 3 consecutive months during the past 12 months",
    );
  });
});

describe("advice for particular levels uses the data's words", () => {
  it("diabetes at 100% asks for weight loss or compensable complications, not both", () => {
    const items = getRequirements("diabetes", 100).requirements;
    expect(items.find((r) => r.id === "weight_loss")).toBeUndefined();
    expect(
      items.find((r) => r.id === "weight_or_complications").description,
    ).toMatch(
      /either progressive loss of weight and strength, or complications/,
    );
  });

  it("seizures at 20% does not ask for continuous medication", () => {
    const items = getRequirements("seizures", 20).requirements;
    expect(items.map((r) => r.id)).toEqual(["diagnosis", "criteria", "nexus"]);
  });

  it.each([
    [60, "Averaging at least 1 major seizure in 4 months over the last year"],
    [80, "Averaging at least 1 major seizure in 3 months over the last year"],
  ])(
    "seizures at %i percent uses the data's wording of the major-seizure rate",
    (level, words) => {
      const item = getRequirements("seizures", level).requirements.find(
        (r) => r.id === "criteria",
      );
      expect(item.description).toContain(words);
      expect(BY_CODE.get("8910").ratingCriteria.ratings[level]).toContain(
        words,
      );
    },
  );

  it("mental-health levels require the impairment, and list the symptoms as examples", () => {
    for (const id of ["ptsd", "depression", "anxiety"])
      for (const level of [30, 50, 70, 100]) {
        const tier = getRequirements(id, level).requirements;
        const required = tier.filter(
          (r) => r.type === "required" && !OFF_THE_LEVEL.has(r.id),
        );
        expect(
          required.map((r) => r.id),
          `${id} ${level}`,
        ).toEqual(["criteria"]);
        expect(required[0].description).not.toMatch(/such symptoms as/);
      }
  });

  it("migraine at 10% does not ask for lying down, which 8100 does not say", () => {
    const text = JSON.stringify(EVIDENCE_REQUIREMENTS.migraines);
    expect(text).not.toMatch(/lie down|stop activity|stop what you are doing/);
    expect(
      getRequirements("migraines", 10).requirements.map((r) => r.id),
    ).toEqual(["diagnosis", "frequency", "nexus"]);
  });

  it("the seizure tip defines a minor seizure as Note (2) of 8910 does", () => {
    const notes = BY_CODE.get("8910").ratingCriteria.notes.join(" ");
    expect(notes).toContain(
      "brief interruption in consciousness or conscious control",
    );
    const tips = EVIDENCE_ADVICE.seizures.tips.join(" ");
    expect(tips).toContain(
      "brief interruption in consciousness or conscious control",
    );
    expect(tips).not.toMatch(/partial|focal/i);
  });
});

const STOP = new Set([
  "more",
  "than",
  "least",
  "less",
  "over",
  "per",
  "from",
  "that",
  "which",
  "each",
  "only",
  "both",
  "such",
  "must",
]);
const significant = (text) =>
  [...words(text)].filter((w) => w.length > 3 && !STOP.has(w));

const withoutParentheses = (text) =>
  text
    .split("(")
    .map((part, i) => (i ? part.slice(part.indexOf(")") + 1) : part))
    .join("");

const upTo = (text, markers) =>
  markers.reduce((kept, m) => kept.split(m)[0], text);

const splitOn = (parts, separators) =>
  separators.reduce(
    (list, sep) => list.flatMap((part) => part.split(sep)),
    parts,
  );

// The elements the data joins with "and" in one clause: "insulin, restricted
// diet, and regulation of activities" is three. Text after "with" or "plus"
// describes a further condition and is an element of its own.
const elementsOf = (clause) =>
  splitOn(
    [
      upTo(withoutParentheses(clause), [
        " due to such symptoms as",
        " such as ",
      ]),
    ],
    [" with ", " plus ", ", and ", ", ", " and "],
  )
    .map((part) => part.trim())
    .filter(Boolean);

// Words the regulation uses to say what a level lacks or allows, which are
// not things to gather records for.
const NOT_AN_ELEMENT = new Set([
  'sleep_apnea 0%: "Asymptomatic but"',
  'allergic_rhinitis 10%: "Without polyps"',
  'menieres 30%: "or without tinnitus"',
  'menieres 60%: "or without tinnitus"',
  'menieres 100%: "or without tinnitus"',
]);

const gapsAt = (id, advice, level) => {
  const text = BY_CODE.get(advice.ratingCodes[0]).ratingCriteria.ratings?.[
    level
  ];
  if (!text || advice.ratingCodes.length > 1 || !isAlternatives(text))
    return [];
  const required = EVIDENCE_REQUIREMENTS[id].ratings[level].requirements
    .filter((r) => r.type === "required")
    .map((r) => `${r.label} ${r.description}`)
    .join(" ")
    .toLowerCase();
  return clausesOf(text)
    .map(elementsOf)
    .filter((elements) => elements.length > 1)
    .flat()
    .filter((element) => {
      const keys = significant(element);
      return keys.length && !keys.some((w) => required.includes(w.slice(0, 6)));
    })
    .map((element) => `${id} ${level}%: "${element}"`);
};

const gaps = () =>
  Object.entries(EVIDENCE_ADVICE).flatMap(([id, advice]) =>
    Object.keys(advice.tiers).flatMap((level) => gapsAt(id, advice, level)),
  );

describe("every element the regulation joins with 'and' has a required item", () => {
  it("no element is left without a required item that names it", () => {
    expect(gaps().filter((gap) => !NOT_AN_ELEMENT.has(gap))).toEqual([]);
  });

  it.each([
    [40, ["insulin", "diet", "activity_regulation"]],
    [
      60,
      [
        "insulin",
        "diet",
        "activity_regulation",
        "hospitalizations",
        "complications",
      ],
    ],
    [
      100,
      [
        "multiple_injections",
        "diet",
        "activity_regulation",
        "hospitalizations_severe",
        "weight_or_complications",
      ],
    ],
  ])("diabetes at %i percent requires each element of 7913", (level, ids) => {
    const required = getRequirements("diabetes", level)
      .requirements.filter((r) => r.type === "required")
      .map((r) => r.id);
    expect(required).toEqual(["diagnosis", ...ids, "nexus"]);
    const text = getRequirements("diabetes", level)
      .requirements.map((r) => r.description)
      .join(" ");
    expect(text).toContain("restricted diet");
    expect(text).toContain("regulation of activities");
  });
});

describe("the clause splitter refuses text whose semicolons are not 'or'", () => {
  it("throws for a description that uses ';' to join its own parts", () => {
    const complete = BY_CODE.get("8515").ratingCriteria.ratings[70];
    expect(isAlternatives(complete)).toBe(false);
    expect(() => clausesOf(complete)).toThrow(/not an "or" boundary/);
    const pronounced = BY_CODE.get("5276").ratingCriteria.ratings[50];
    expect(() => clausesOf(pronounced)).toThrow(/not an "or" boundary/);
  });

  it("splits the two ways the data writes alternatives", () => {
    expect(clausesOf("A, or; B, or; C.")).toEqual(["A", "B", "C"]);
    expect(clausesOf("At least one of the following: A; or B; or, C")).toEqual([
      "A",
      "B",
      "C",
    ]);
    expect(clausesOf("Just one thing")).toEqual(["Just one thing"]);
  });

  it("is only used on texts it can split", () => {
    expect(() => EVIDENCE_REQUIREMENTS).not.toThrow();
  });
});

describe("shoulder, hearing and the other readings the second review corrected", () => {
  it("shoulder levels quote the data's words for both arms", () => {
    for (const level of [20, 30, 40]) {
      const item = getRequirements(
        "shoulder_limitation",
        level,
      ).requirements.find((r) => r.id === "criteria");
      const words = BY_CODE.get("5201").ratingCriteria.ratings[level];
      expect(item.description).toContain(words);
    }
    const thirty = getRequirements("shoulder_limitation", 30).requirements.find(
      (r) => r.id === "criteria",
    );
    expect(thirty.description).toContain("25° from side (non-dominant)");
    expect(thirty.description).toContain("45°) (dominant)");
  });

  it("hearing loss names 10% as its default target", () => {
    expect(EVIDENCE_REQUIREMENTS.hearing_loss.defaultRating).toBe(10);
    for (const tier of Object.values(
      EVIDENCE_REQUIREMENTS.hearing_loss.ratings,
    ))
      expect(tier.label).toContain("38 CFR 4.85, Table VII");
  });

  it("cervical levels start with a capital letter", () => {
    for (const tier of Object.values(
      EVIDENCE_REQUIREMENTS.cervical_strain.ratings,
    ))
      expect(tier.label).toMatch(/^\d+% - [A-Z]/);
    for (const tier of Object.values(
      EVIDENCE_REQUIREMENTS.lumbar_strain.ratings,
    ))
      expect(tier.label).toMatch(/^\d+% - [A-Z]/);
  });

  it("the GERD tips do not blame PTSD medicines", () => {
    expect(EVIDENCE_ADVICE.gerd.tips.join(" ")).not.toMatch(/NSAID|PTSD/);
  });

  it("the jaw opening and spine motion tips state the data's own notes", () => {
    const jaw = BY_CODE.get("9905").ratingCriteria.notes.join(" ");
    expect(jaw).toContain("from 35 to 50 mm");
    const tmj = EVIDENCE_ADVICE.tmj.tips.join(" ");
    expect(tmj).toContain("35 to 50 mm");
    expect(tmj).toContain("38 CFR 4.150");
    expect(tmj).toMatch(/not the measurement alone/);
    const spine = BY_CODE.get("5237").ratingCriteria.notes.join(" ");
    expect(spine).toContain("cervical spine is zero to 45 degrees");
    expect(spine).toContain("rotation are zero to 80 degrees");
    expect(EVIDENCE_ADVICE.cervical_strain.tips.join(" ")).toContain(
      "Note (2)",
    );
  });

  it("knee and ankle normal ranges cite the image they come from", () => {
    expect(EVIDENCE_ADVICE.knee_limitation.tips.join(" ")).toContain(
      "38 CFR 4.71, Plate II",
    );
    expect(EVIDENCE_ADVICE.ankle_limitation.tips.join(" ")).toContain(
      "38 CFR 4.71, Plate II",
    );
  });

  it("dry eye is shown as rated by analogy to 6025, not listed there", () => {
    expect(EVIDENCE_ADVICE.dry_eye.diagnosticCode).toBe("6025, by analogy");
    expect(EVIDENCE_REQUIREMENTS.dry_eye.cfr).toMatch(/by analogy/);
    expect(EVIDENCE_ADVICE.dry_eye.tips[0]).toMatch(
      /No eye code names dry eye/,
    );
    expect(read("src/components/SecondaryScoutLauncher.jsx")).toContain(
      '"Dry Eye Syndrome (rated analogously under DC 6025)"',
    );
  });
});

describe("the code lookup matches whole words only", () => {
  it("does not find cystitis inside cholecystitis", () => {
    const toCode = { "cystitis, chronic": "7512", cystitis: "7512" };
    expect(findDCCode("Cholecystitis, Chronic", toCode)).toBeNull();
    expect(findDCCode("Cystitis, Chronic, Interstitial", toCode)).toBe("7512");
  });

  it("takes the longest name inside the one given", () => {
    const toCode = { "plantar fasciitis": "5269", "foot conditions": "5276" };
    expect(findDCCode("Plantar Fasciitis - Left Foot Conditions", toCode)).toBe(
      "5269",
    );
  });
});

describe("a claim of a presumption names a code the PACT Act data maps", () => {
  const mapped = pactActData.diagnosticCodePactMapping;
  // Presumptions that do not run through the PACT Act mapping: none reviewed.
  const OTHER_PRESUMPTIONS = new Set([]);

  it("every tip or item that says 'presum' is for a mapped code", () => {
    const unbacked = [];
    for (const [id, advice] of Object.entries(EVIDENCE_ADVICE)) {
      const texts = [
        ...advice.tips,
        ...Object.values(advice.tiers).flatMap((items) =>
          items
            .filter((i) => !i.from)
            .map((i) => `${i.label} ${i.description}`),
        ),
      ].filter((t) => /presum/i.test(t));
      if (
        texts.length &&
        !mapped[advice.ratingCodes[0]] &&
        !OTHER_PRESUMPTIONS.has(id)
      )
        unbacked.push(`${id} (${advice.ratingCodes[0]}): ${texts[0]}`);
    }
    expect(unbacked).toEqual([]);
  });

  it("kidney disease makes no presumption claim, because code 7502 is not mapped", () => {
    expect(mapped["7502"] ?? null).toBeNull();
    expect(JSON.stringify(EVIDENCE_ADVICE.chronic_kidney_disease)).not.toMatch(
      /presum|Agent Orange/i,
    );
  });
});

describe("hearing loss does not offer a target list that stops at 10", () => {
  it("offers the Table VII levels and says the level comes from the audiogram", () => {
    const levels = Object.keys(EVIDENCE_REQUIREMENTS.hearing_loss.ratings).map(
      Number,
    );
    expect(Math.max(...levels)).toBe(100);
    expect(levels.length).toBeGreaterThan(2);
    for (const tier of Object.values(
      EVIDENCE_REQUIREMENTS.hearing_loss.ratings,
    ))
      expect(tier.label).toMatch(/Table VII.*from your audiogram/);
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

  it("each body-map entry is named for what its code is", () => {
    const entries = [
      ...source.matchAll(/code: "(\d{4})",\s*name: "([^"]+)"/g),
    ].map(([, code, name]) => ({ code, name }));
    expect(entries.length).toBeGreaterThan(40);
    const strangers = entries
      // 8510 is the upper radicular group, which is how the schedule rates
      // radiculopathy of the neck nerves.
      .filter(({ name, code }) => !shareAWord(name, BY_CODE.get(code)))
      .filter(
        ({ name, code }) => `${name} ${code}` !== "Cervical Radiculopathy 8510",
      )
      .map(
        ({ name, code }) =>
          `${name}: ${code} ${BY_CODE.get(code).conditionName}`,
      );
    expect(strangers).toEqual([]);
  });

  it("GERD is the reflux code and the hiatal hernia has its own entry", () => {
    expect(source).toMatch(/code: "7206",\s*name: "GERD"/);
    expect(source).toMatch(/code: "7346",\s*name: "Hiatal Hernia"/);
    expect(source).not.toMatch(/GERD\/Hiatal/);
  });

  it.each([
    ["5297", "either hand", 50],
    ["7346", "either hand", 80],
    ["7206", "either hand", 80],
    ["7301", "either hand", 80],
    ["5243", "either hand", 100],
    ["5201", "minor", 30],
    ["5201", "major", 40],
    ["5200", "minor", 40],
    ["5200", "major", 50],
    ["8515", "minor", 60],
    ["8515", "major", 70],
    ["6260", "either hand", 10],
  ])("%s (%s) tops out at %i", (code, hand, expected) => {
    expect(highestLevel(code, hand === "either hand" ? undefined : hand)).toBe(
      expected,
    );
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

const lines = read("src/components/SecondaryScoutLauncher.jsx").split("\n");
const pairs = lines
  .map((line) => /^\s*"([^"]+?) \(DC (\d{4})\)",?$/.exec(line))
  .filter(Boolean)
  .map(([, name, code]) => ({ name, code }));
// The name differs from the code's own in words, but the schedule rates the
// condition under it. Each entry names the words that tie the two together in
// the bundled regulation, looked up under that code's rows (the regulation's
// text for the code, or, where the code only says "rate as", the section it
// points to).
const RATED_UNDER_THIS_CODE = {
  "Cholesteatoma 6200": { inRows: /cholesteatoma/i },
  "Hepatitis B 7345": { inRows: /Hepatitis B/ },
  "Esophagus, Spasm of 7204": { inRows: /esophageal spasm|spasm/i },
  "Fecal Incontinence 7332": { inRows: /incontinence/i },
  "Urinary Incontinence 7542": {
    inRows: /voiding dysfunction/i,
    elsewhere: /Urinary Incontinence/,
  },
  "Urinary Frequency 7542": {
    inRows: /voiding dysfunction/i,
    elsewhere: /urine leakage, frequency/,
  },
  "Spleen, Removal of 7706": { inRows: /splenectomy/i },
  "Pemphigus 7815": { inRows: /pemphigus/i },
  "Osteoradionecrosis 9900": { inRows: /osteoradionecrosis/i },
};

describe("Secondary Scout's condition list pairs names with codes that exist", () => {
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
        return (
          !shareAWord(name, BY_CODE.get(code)) &&
          !(`${name} ${code}` in RATED_UNDER_THIS_CODE)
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
    expect(
      Object.keys(RATED_UNDER_THIS_CODE).filter((k) => !have.has(k)),
    ).toEqual([]);
  });
});

describe("Secondary Scout's list holds up against the regulation and the lookup", () => {
  it("each listed exception is backed by the bundled regulation's own words", () => {
    const text = readFileSync(
      "public/legal-index/v0.1.0/chunks/ecfr.jsonl",
      "utf8",
    )
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line).text)
      .join("\n");
    const rowsOf = (code) => {
      const start = text.indexOf(`| ${code} `);
      if (start < 0) return "";
      const rest = text.slice(start + 6);
      const next = /\n\| \d{4}[ \-/]/.exec(rest);
      return text.slice(start, start + 6 + (next ? next.index : rest.length));
    };
    const unbacked = Object.entries(RATED_UNDER_THIS_CODE)
      .filter(([key, { inRows, elsewhere }]) => {
        const code = key.slice(-4);
        return !(
          inRows.test(rowsOf(code)) &&
          (!elsewhere || elsewhere.test(text))
        );
      })
      .map(([key]) => key);
    expect(unbacked).toEqual([]);
  });

  it("names that lost their code do not pick up a wrong one from the lookup", () => {
    const toCode = {};
    for (const e of disabilityData.disabilities) {
      toCode[e.conditionName.toLowerCase()] = e.diagnosticCode;
      for (const alias of e.aliases ?? [])
        toCode[alias.toLowerCase()] = e.diagnosticCode;
    }
    const bare = lines
      .map((line) => /^\s*"([^"()]+)",?$/.exec(line))
      .filter(Boolean)
      .map(([, name]) => name);
    expect(bare.length).toBeGreaterThan(20);
    const wrong = bare
      .map((name) => [name, findDCCode(name, toCode)])
      .filter(([name, code]) => code && !shareAWord(name, BY_CODE.get(code)))
      .map(
        ([name, code]) => `${name}: ${code} ${BY_CODE.get(code).conditionName}`,
      );
    expect(wrong).toEqual([]);
  });

  it("the code lookup does not match a short alias inside a longer name", () => {
    const toCode = { ra: "5002", "rheumatoid arthritis": "5002" };
    expect(findDCCode("Macular Degeneration", toCode)).toBeNull();
    expect(findDCCode("RA", toCode)).toBe("5002");
    expect(findDCCode("Rheumatoid Arthritis, Seropositive", toCode)).toBe(
      "5002",
    );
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
    "%s percent says what the data says",
    (level, words) => {
      expect(source).toContain(`rating: ${level}, description: "${words}"`);
    },
  );

  it("does not claim 50% is one attack a month", () => {
    expect(source).not.toMatch(/50% migraines need/);
  });
});
