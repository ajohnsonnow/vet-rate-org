import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";

import {
  expectedCriteria,
  parseRatingSchedule,
} from "../../../scripts/rating-criteria/rating-schedule.mjs";
import dbqLogicMap from "../../data/dbq_logic_map.json";
import {
  calculateBackPainRating,
  calculateKneePainRating,
  calculateMigraineRating,
  calculatePTSDRating,
  calculateTinnitusRating,
  getCalculatorFunction,
  isQuestionShown,
  SPINE_CRITERIA,
} from "../../utils/capSimulatorLogic";

// The exam simulator tells veterans which disability level their answers
// reach. Every level it states must be a level in the bundled 38 CFR Part 4
// (public/legal-index/v0.1.0/chunks/ecfr.jsonl; the same text is in
// public/pubs/va/38_CFR_Part4.xml). Expected values below are read from that
// text, not typed in, wherever the regulation gives a number to compare.

let schedule;
beforeAll(() => {
  schedule = parseRatingSchedule(
    readFileSync("public/legal-index/v0.1.0/chunks/ecfr.jsonl", "utf8"),
  );
});

const reg = (code) => expectedCriteria(schedule, code);
const regRatings = (code) => reg(code).ratings ?? {};
const regPercents = (code) => Object.keys(regRatings(code)).map(Number);
const degreesOf = (text) => Number(/\d{1,3}(?=°)/.exec(text)[0]);
const percentAtDegrees = (code, degrees) =>
  Number(
    Object.entries(regRatings(code)).find(
      ([, text]) => degreesOf(text) === degrees,
    )[0],
  );

// "favorable ankylosis" is inside "unfavorable ankylosis"; a quote must start
// at the beginning of a word.
function hasPhrase(text, phrase) {
  const lower = text.toLowerCase();
  const wanted = phrase.toLowerCase();
  for (let i = lower.indexOf(wanted); i >= 0; i = lower.indexOf(wanted, i + 1))
    if (i === 0 || !/[a-z]/.test(lower[i - 1])) return true;
  return false;
}

const textOf = (result) =>
  [
    result.ratingRationale,
    ...result.gaps,
    ...result.warnings,
    ...result.actionItems,
  ].join("\n");
const mapText = (key) => JSON.stringify(dbqLogicMap[key]);
const question = (key, id) =>
  dbqLogicMap[key].tipping_points.find((q) => q.id === id);

const BACK = {
  segment: "lumbar",
  q1: "normal",
  combined_lumbar: "over_235",
  ankylosis_lumbar: "none",
  spasm: "none",
  q2: "no_episodes",
  q3: "no",
  q4: "normal",
};
const NECK = {
  segment: "neck",
  neck_flexion: "over_40",
  combined_neck: "over_335",
  ankylosis_neck: "none",
  spasm: "none",
  q2: "no_episodes",
  q3: "no",
  q4: "normal",
};
const KNEE = { q1: "normal", q_extension: "under_10", q2: "no", q3: "no" };
const PTSD = {
  q1: "rarely",
  q2: "none",
  q3: "none",
  q4: "no",
  medication: "no",
};
const back = (over = {}) => calculateBackPainRating({ ...BACK, ...over });
const neck = (over = {}) => calculateBackPainRating({ ...NECK, ...over });
const knee = (over = {}) => calculateKneePainRating({ ...KNEE, ...over });
const ptsd = (over = {}) => calculatePTSDRating({ ...PTSD, ...over });

const FLEXION_BINS = {
  "15_or_less": 15,
  "16_to_30": 30,
  "31_to_45": 45,
  "46_to_60": 60,
};
const EXTENSION_BINS = {
  "45_or_more": 45,
  "30_to_44": 30,
  "20_to_29": 20,
  "15_to_19": 15,
  "10_to_14": 10,
  under_10: 5,
};

describe("rules the criteria review found wrong: knee flexion", () => {
  it("knee: flexion limited to 15 degrees is 30%, 30 is 20%, 45 is 10%, 60 is 0%", () => {
    expect(regPercents("5260").sort((a, b) => a - b)).toEqual([0, 10, 20, 30]);
    for (const [bin, degrees] of Object.entries(FLEXION_BINS)) {
      const result = knee({ q1: bin });
      expect(result.predictedRating, bin).toBe(
        percentAtDegrees("5260", degrees),
      );
    }
    expect(knee({ q1: "normal" }).predictedRating).toBe(0);
  });
  it("knee: 45-90 and 90-110 degrees no longer carry a percentage", () => {
    const values = question("knee_pain", "q1").options.map((o) => o.value);
    expect(values).not.toContain("45_to_90");
    expect(values).not.toContain("90_to_110");
    expect(values).not.toContain("45_or_less");
    expect(mapText("knee_pain")).not.toMatch(/90-110|45-90|110\+/);
    expect(knee({ q1: "46_to_60" }).predictedRating).toBe(0);
  });
  it("knee: the gap text names the regulation's degrees", () => {
    const ten = textOf(knee({ q1: "31_to_45" }));
    expect(ten).toMatch(/20%[^\n]*30 degrees/);
    const twenty = textOf(knee({ q1: "16_to_30" }));
    expect(twenty).toMatch(/30%[^\n]*15 degrees/);
    const definition = question("knee_pain", "q1").definition;
    expect(definition).toMatch(/15 degrees[^.]*30%/);
    expect(definition).toMatch(/30 degrees[^.]*20%/);
    expect(definition).toMatch(/45 degrees[^.]*10%/);
    expect(definition).toMatch(/60 degrees[^.]*0%/);
    expect(definition).toMatch(
      /limited to 15 degrees = 30%; 30 degrees = 20%; 45 degrees = 10%; 60 degrees = 0%/,
    );
    for (const text of [ten, twenty])
      expect(text).not.toMatch(/30%[^\n.]*\b45\b/);
  });
});

describe("rules the criteria review found wrong: knee instability, locking and arthritis", () => {
  it("knee: instability is 10, 20 or 30% by ligament repair and prescribed brace or device", () => {
    expect(regPercents("5257").sort((a, b) => a - b)).toEqual([10, 20, 30]);
    const warn = (over) => textOf(knee(over));
    expect(warn({ q2: "none_prescribed" })).toMatch(/5257[^\n]*\b10%/);
    expect(
      warn({ q2: "one_prescribed", q_cause: "ligament_repaired" }),
    ).toMatch(/5257[^\n]*\b20%/);
    expect(
      warn({ q2: "both_prescribed", q_cause: "ligament_repaired" }),
    ).toMatch(/5257[^\n]*\b20%/);
    expect(
      warn({ q2: "both_prescribed", q_cause: "ligament_unrepaired" }),
    ).toMatch(/5257[^\n]*\b30%/);
    expect(
      textOf(knee({ q2: "both_prescribed", q_cause: "ligament_unrepaired" })),
    ).not.toMatch(/10-20%/);
    const brace = question("knee_pain", "q2");
    expect(JSON.stringify(brace)).toMatch(/brace/i);
  });
  it("knee: swelling adds nothing, and 5258 is 20% only with locking, pain and effusion together", () => {
    const swelling = textOf(knee({ q3: "some" }));
    expect(swelling).not.toMatch(/additional 10%|notes for DC 5260/);
    expect(mapText("knee_pain")).not.toMatch(
      /additional percentage under DC 5260/,
    );
    expect(regPercents("5258")).toEqual([20]);
    const locking = textOf(knee({ q3: "frequent_locking_pain_effusion" }));
    expect(locking).toMatch(/5258[^\n]*20%/);
    expect(locking).not.toMatch(/additional 10%/);
  });
  it("knee: arthritis is rated on limited motion, never beside it", () => {
    const text = textOf(knee());
    expect(text).not.toMatch(/MULTIPLE separate ratings[^\n]*arthritis/);
    expect(text).toMatch(/5003/);
    expect(text).toMatch(/limitation of motion/i);
    expect(text).toMatch(
      /will not be combined with ratings based on limitation of motion/,
    );
    expect(reg("5003").notes[0]).toMatch(
      /will not be combined with ratings based on limitation of motion/,
    );
    expect(mapText("knee_pain")).not.toMatch(
      /flexion limitation \+ instability \+ arthritis/,
    );
  });
  it("knee: extension is asked, and rated under 5261", () => {
    const ask = question("knee_pain", "q_extension");
    expect(ask).toBeDefined();
    expect(ask.options.map((o) => o.value).sort()).toEqual(
      Object.keys(EXTENSION_BINS).sort(),
    );
    expect(regPercents("5261").sort((a, b) => a - b)).toEqual([
      0, 10, 20, 30, 40, 50,
    ]);
    for (const [bin, degrees] of Object.entries(EXTENSION_BINS)) {
      expect(knee({ q_extension: bin }).predictedRating, bin).toBe(
        percentAtDegrees("5261", degrees),
      );
    }
  });
});

describe("rules the criteria review found wrong: spine levels", () => {
  it("back: forward flexion over 60 up to 85 degrees is 10%, not 60 to 90", () => {
    const values = question("back_pain", "q1").options.map((o) => o.value);
    expect(values).toContain("60_to_85");
    expect(values).not.toContain("60_to_90");
    expect(JSON.stringify(question("back_pain", "q1"))).not.toMatch(/60-90/);
    expect(regRatings("5237")[10]).toContain(
      "thoracolumbar spine greater than 60 degrees but not greater than 85 degrees",
    );
    expect(back({ q1: "60_to_85" }).predictedRating).toBe(10);
    expect(back({ q1: "30_to_60" }).predictedRating).toBe(20);
    expect(back({ q1: "30_or_less" }).predictedRating).toBe(40);
  });
  it("back: normal motion with nothing else listed is 0%, with spasm, guarding, tenderness or combined motion 235 or less it is 10%", () => {
    const none = back();
    expect(none.predictedRating).toBe(0);
    expect(textOf(none)).not.toMatch(/at least 10% under 38 CFR . 4\.59/);
    expect(back({ spasm: "spasm_only" }).predictedRating).toBe(10);
    expect(back({ combined_lumbar: "121_to_235" }).predictedRating).toBe(10);
    expect(regRatings("5237")[10]).toMatch(
      /combined range of motion of the thoracolumbar spine greater than 120 degrees but not greater than 235 degrees.*muscle spasm, guarding, or localized tenderness/,
    );
  });
  it("back: normal flexion with combined motion of 120 degrees or less is 20%", () => {
    expect(regRatings("5237")[20]).toContain(
      "combined range of motion of the thoracolumbar spine not greater than 120 degrees",
    );
    const result = back({ combined_lumbar: "120_or_less" });
    expect(result.predictedRating).toBe(20);
    expect(textOf(back())).not.toMatch(
      /maximum rating for ROM limitation is 10%/,
    );
  });
  it("back: disc episodes are an alternative formula under 5243, whichever is higher", () => {
    const text = textOf(back({ q2: "yes_some_episodes" }));
    expect(text).not.toMatch(/additional rating under DC 5243/);
    expect(text).toMatch(/5243/);
    expect(text).toMatch(/whichever[^\n]*higher/);
    expect(reg("5243").formula ?? JSON.stringify(reg("5243"))).toMatch(
      /Incapacitating Episodes/,
    );
  });
});

describe("rules the criteria review found wrong: spine episodes", () => {
  it("back: episodes of 1 to under 2 weeks are 10%, 2 to under 4 are 20%, 4 to under 6 are 40%, 6 or more are 60%", () => {
    const ratings = regRatings("5243");
    expect(ratings[10]).toContain("at least one week but less than 2 weeks");
    expect(ratings[20]).toContain("at least 2 weeks but less than 4 weeks");
    expect(ratings[40]).toContain("at least 4 weeks but less than 6 weeks");
    expect(ratings[60]).toContain("at least 6 weeks");
    const bins = {
      episodes_1_to_2: 10,
      yes_some_episodes: 20,
      episodes_4_to_6: 40,
      yes_frequent_episodes: 60,
    };
    for (const [value, percent] of Object.entries(bins)) {
      expect(textOf(back({ q2: value })), value).toMatch(
        new RegExp(`episodes[^\\n]*\\b${percent}%`),
      );
    }
    expect(mapText("back_pain")).not.toMatch(/2-4 weeks/);
    expect(textOf(back({ q2: "yes_some_episodes" }))).not.toMatch(/20-40%/);
  });
});

describe("rules the criteria review found wrong: spine nerve and spasm", () => {
  it("back: leg nerve symptoms are rated separately under the nerve code, not under 5243", () => {
    const text = textOf(back({ q3: "yes_moderate" }));
    expect(text).not.toMatch(/SEPARATELY under DC 5243/);
    expect(text).toMatch(/8520[^\n]*separate|separate[^\n]*8520/i);
  });
  it("back: nerve levels are mild 10, moderate 20, moderately severe 40, severe with marked atrophy 60", () => {
    expect(regPercents("8520")).toEqual(
      expect.arrayContaining([10, 20, 40, 60]),
    );
    const stated = (value) => textOf(back({ q3: value }));
    expect(stated("yes_mild")).toMatch(/8520[^\n]*mild[^\n]*\b10%/i);
    expect(stated("yes_moderate")).toMatch(/8520[^\n]*moderate[^\n]*\b20%/i);
    expect(stated("yes_severe")).toMatch(
      /8520[^\n]*moderately severe[^\n]*\b40%/i,
    );
    expect(stated("yes_severe_atrophy")).toMatch(
      /8520[^\n]*marked muscular atrophy[^\n]*\b60%/i,
    );
    expect(stated("yes_severe")).not.toMatch(/40-60%|or higher/);
    expect(stated("yes_moderate")).toMatch(
      /wholly sensory[^\n]*at most[^\n]*moderate/i,
    );
  });
  it("back: muscle spasm is part of the spine formula, 10%, or 20% with abnormal gait or contour", () => {
    expect(back({ spasm: "abnormal_gait_or_contour" }).predictedRating).toBe(
      20,
    );
    expect(back({ spasm: "spasm_only" }).predictedRating).toBe(10);
    expect(regRatings("5237")[20]).toContain(
      "muscle spasm or guarding severe enough to result in an abnormal gait or abnormal spinal contour",
    );
    expect(textOf(back())).not.toMatch(
      /additional ratings for[^\n]*muscle spasm/,
    );
  });
});

describe("rules the criteria review found wrong: neck and PTSD", () => {
  it("back: neck motion, combined motion and ankylosis are asked and rated", () => {
    for (const id of [
      "segment",
      "neck_flexion",
      "combined_lumbar",
      "combined_neck",
      "ankylosis_lumbar",
      "ankylosis_neck",
    ])
      expect(question("back_pain", id), id).toBeDefined();
    const ratings = regRatings("5237");
    expect(ratings[30]).toContain(
      "Forward flexion of the cervical spine 15 degrees or less",
    );
    expect(ratings[20]).toContain(
      "cervical spine greater than 15 degrees but not greater than 30 degrees",
    );
    expect(ratings[10]).toContain(
      "cervical spine greater than 30 degrees but not greater than 40 degrees",
    );
    expect(neck({ neck_flexion: "15_or_less" }).predictedRating).toBe(30);
    expect(neck({ neck_flexion: "15_to_30" }).predictedRating).toBe(20);
    expect(neck({ neck_flexion: "30_to_40" }).predictedRating).toBe(10);
    expect(neck({ combined_neck: "170_or_less" }).predictedRating).toBe(20);
    expect(neck({ combined_neck: "171_to_335" }).predictedRating).toBe(10);
    expect(neck({ ankylosis_neck: "favorable" }).predictedRating).toBe(30);
    expect(neck({ ankylosis_neck: "unfavorable" }).predictedRating).toBe(40);
    expect(neck({ ankylosis_neck: "entire_spine" }).predictedRating).toBe(100);
    expect(back({ ankylosis_lumbar: "favorable" }).predictedRating).toBe(40);
    expect(back({ ankylosis_lumbar: "unfavorable" }).predictedRating).toBe(50);
    expect(back({ ankylosis_lumbar: "entire_spine" }).predictedRating).toBe(
      100,
    );
  });
  it("PTSD: panic attacks more than once a week are 50%, weekly or less often 30%", () => {
    expect(regRatings("9411")[50]).toContain(
      "panic attacks more than once a week",
    );
    expect(regRatings("9411")[30]).toContain(
      "panic attacks (weekly or less often)",
    );
    const thirty = textOf(ptsd({ q1: "occasional", q2: "intermittent" }));
    expect(thirty).toMatch(/more than once a week/);
    expect(thirty).not.toMatch(/weekly or more/);
    expect(mapText("ptsd")).not.toMatch(/weekly or more/);
  });
});

describe("rules the criteria review found wrong: PTSD levels", () => {
  it("PTSD: occasional decrease in work efficiency is the 30% wording, not 10%", () => {
    expect(regRatings("9411")[30]).toContain(
      "occasional decrease in work efficiency",
    );
    expect(regRatings("9411")[10]).not.toContain(
      "occasional decrease in work efficiency",
    );
    const occasional = question("ptsd", "q2").options.find(
      (o) => o.value === "occasional",
    );
    expect(occasional.label).not.toMatch(
      /occasional decreases? in work efficiency/i,
    );
    expect(occasional.label).toMatch(/significant stress/);
    const intermittent = question("ptsd", "q2").options.find(
      (o) => o.value === "intermittent",
    );
    expect(intermittent.label).toMatch(
      /occasional decreases? in work efficiency/i,
    );
    expect(ptsd({ q2: "occasional" }).predictedRating).toBe(10);
    expect(ptsd({ q2: "intermittent" }).predictedRating).toBe(30);
  });
  it("PTSD: 10% is mild or transient symptoms, or symptoms controlled by continuous medication, and medication is asked", () => {
    expect(regRatings("9411")[10]).toContain("mild or transient symptoms");
    expect(regRatings("9411")[10]).toContain(
      "controlled by continuous medication",
    );
    expect(question("ptsd", "medication")).toBeDefined();
    expect(ptsd().predictedRating).toBe(0);
    const medicated = ptsd({ medication: "continuous" });
    expect(medicated.predictedRating).toBe(10);
    expect(medicated.ratingRationale).toMatch(/continuous medication/);
    expect(ptsd({ q2: "occasional" }).ratingRationale).not.toMatch(
      /mild or occasional/,
    );
    expect(ptsd({ q2: "occasional" }).ratingRationale).toMatch(
      /mild or transient/,
    );
  });
});

describe("rules the criteria review found wrong: PTSD suicidal ideation, migraine and tinnitus", () => {
  it("PTSD: suicidal ideation is listed at 70%, 100% lists persistent danger of hurting self or others", () => {
    expect(regRatings("9411")[70]).toContain("suicidal ideation");
    expect(regRatings("9411")[100]).toContain(
      "persistent danger of hurting self or others",
    );
    expect(regRatings("9411")[100]).not.toContain("suicidal ideation");
    const result = ptsd({ q4: "yes_occasional" });
    const text = textOf(result);
    expect(text).not.toMatch(/key symptom for high ratings/);
    expect(text).toMatch(/suicidal ideation[^\n]*70%/i);
    expect(text).toMatch(
      /100%[^\n]*persistent danger of hurting self or others/,
    );
    expect(text).toMatch(/988/);
  });
  it("migraine: only the 50% level says completely prostrating", () => {
    expect(regRatings("8100")[50]).toContain("completely prostrating");
    expect(regRatings("8100")[30]).not.toContain("completely");
    expect(regRatings("8100")[10]).not.toContain("completely");
    expect(question("migraines", "q1").definition).not.toMatch(
      /completely prostrating[^.]*30%/,
    );
    expect(mapText("migraines")).not.toMatch(
      /Count only attacks that are completely prostrating/,
    );
    const not = calculateMigraineRating({ q1: "no", q2: "monthly" });
    expect(textOf(not)).not.toMatch(/completely/);
  });
  it("tinnitus: the regulation says recurrent, with no weekly or constant rule", () => {
    expect(regRatings("6260")[10]).toBe("Tinnitus, recurrent");
    expect(mapText("tinnitus")).not.toMatch(
      /weekly|not constant|constant or never/i,
    );
    for (const value of ["yes_constant", "yes_frequent", "yes_recurrent"]) {
      expect(calculateTinnitusRating({ q1: value }).predictedRating).toBe(10);
    }
    const occasional = calculateTinnitusRating({ q1: "occasional" });
    expect(occasional.predictedRating).toBeNull();
    expect(occasional.levels[0].diagnosticCode).toBe("6260");
    expect(occasional.levels[0].ratings).toEqual([
      { percent: 10, text: "Tinnitus, recurrent" },
    ]);
    expect(textOf(occasional)).not.toMatch(/less than weekly|typically weekly/);
  });
  it("tinnitus: hearing loss is DC 6100 only", () => {
    const text = textOf(calculateTinnitusRating({ q1: "yes_constant" }));
    expect(text).not.toMatch(/6100-6130|6100 to 6130/);
    expect(text).toMatch(/\b6100\b/);
    expect(mapText("tinnitus")).not.toMatch(/6130/);
  });
});

function* answerPaths(entry) {
  const questions = entry.tipping_points;
  function* walk(index, answers) {
    if (index === questions.length) {
      yield answers;
      return;
    }
    const q = questions[index];
    if (!isQuestionShown(q, answers)) {
      yield* walk(index + 1, answers);
      return;
    }
    for (const option of q.options)
      yield* walk(index + 1, { ...answers, [q.id]: option.value });
    if (!q.required) yield* walk(index + 1, answers);
  }
  yield* walk(0, {});
}

const CODES = {
  migraines: { primary: ["8100"], also: ["8100"] },
  ptsd: { primary: ["9411"], also: ["9411"] },
  back_pain: {
    primary: ["5237"],
    also: ["5237", "5243", "8520"],
  },
  tinnitus: { primary: ["6260"], also: ["6260"] },
  knee_pain: {
    primary: ["5260", "5261"],
    also: ["5260", "5261", "5257", "5258", "5003"],
  },
};

function levelsProblems(where, result) {
  if (!result.levels?.length) return [`${where}: no level and no levels`];
  return result.levels.flatMap((group) => {
    const regulation = regRatings(group.diagnosticCode);
    const empty = group.ratings.length
      ? []
      : [`${where}: empty levels for ${group.diagnosticCode}`];
    const differing = group.ratings
      .filter(({ percent, text }) => regulation[percent] !== text)
      .map(
        ({ percent }) =>
          `${where}: ${group.diagnosticCode} ${percent}% differs from the regulation`,
      );
    return [...empty, ...differing];
  });
}

function claimProblems(key, where, result, text) {
  const claims = result.claims ?? [];
  const problems = claims.flatMap(({ diagnosticCode, percent, quote }) => {
    const level = regRatings(diagnosticCode)[percent] ?? "";
    const found = [];
    if (!hasPhrase(level, quote))
      found.push(
        `${where}: DC ${diagnosticCode} ${percent}% is not "${quote}" in the regulation`,
      );
    if (!text.includes(`${percent}%`))
      found.push(`${where}: claims ${percent}% but does not state it`);
    return found;
  });
  const primary = CODES[key].primary;
  if (
    result.predictedRating > 0 &&
    !claims.some(
      (c) =>
        primary.includes(c.diagnosticCode) &&
        c.percent === result.predictedRating,
    )
  )
    problems.push(`${where}: ${result.predictedRating}% has no claim`);
  return problems;
}

function pathProblems(key, where, result) {
  const primary = new Set([0, ...CODES[key].primary.flatMap(regPercents)]);
  const allowed = new Set([0, ...CODES[key].also.flatMap(regPercents)]);
  const text = textOf(result);
  const problems = [];
  if (result.predictedRating === null) {
    problems.push(...levelsProblems(where, result));
  } else if (!primary.has(result.predictedRating)) {
    problems.push(`${where}: ${result.predictedRating}% is not a level`);
  }
  problems.push(...claimProblems(key, where, result, text));
  if (!result.ratingRationale?.trim()) problems.push(`${where}: no rationale`);
  if (/undefined|NaN|\bnull\b/.test(text)) problems.push(`${where}: bad text`);
  for (const [, percent] of text.matchAll(/(\d{1,3})\s?(?:%|percent)/g)) {
    if (!allowed.has(Number(percent)))
      problems.push(`${where}: states ${percent}% which no code here has`);
  }
  return problems;
}

const interactive = Object.entries(dbqLogicMap).filter(
  ([, entry]) => entry.tipping_points?.length,
);

describe("every question set in dbq_logic_map.json", () => {
  it("is exactly the five sets with a calculator", () => {
    expect(interactive.map(([key]) => key).sort()).toEqual(
      Object.keys(CODES).sort(),
    );
    for (const [, entry] of interactive)
      expect(typeof getCalculatorFunction(entry.rating_calculator)).toBe(
        "function",
      );
  });

  it.each(Object.keys(CODES))(
    "%s: every answer path ends in a level from the regulation, or its list of levels",
    (key) => {
      const entry = dbqLogicMap[key];
      const calculate = getCalculatorFunction(entry.rating_calculator);
      const problems = [];
      let paths = 0;
      for (const answers of answerPaths(entry)) {
        paths += 1;
        problems.push(
          ...pathProblems(key, JSON.stringify(answers), calculate(answers)),
        );
        if (problems.length > 10) break;
      }
      expect(paths).toBeGreaterThan(0);
      expect(problems.slice(0, 10)).toEqual([]);
    },
    120_000,
  );
});

describe("what the simulator shows when answers cannot settle a level", () => {
  it("an unknown combined range of motion that could change the level shows the regulation's levels", () => {
    const result = back({ combined_lumbar: "unknown" });
    expect(result.predictedRating).toBeNull();
    const group = result.levels.find((g) => g.diagnosticCode === "5237");
    expect(group.ratings.map((r) => r.percent).sort((a, b) => a - b)).toEqual(
      regPercents("5237").sort((a, b) => a - b),
    );
    expect(
      back({ combined_lumbar: "unknown", q1: "30_or_less" }).predictedRating,
    ).toBe(40);
  });

  it("an unsettled instability level shows the levels of 5257, beside the motion rating", () => {
    const result = knee({ q2: "one_prescribed", q_cause: "not_sure" });
    expect(result.predictedRating).toBe(0);
    const group = result.levels.find((g) => g.diagnosticCode === "5257");
    expect(group.ratings.map((r) => r.percent)).toEqual([30, 20, 10]);
  });

  it("every spine criterion the calculator quotes is in the formula at the level it gives", () => {
    const ratings = regRatings("5237");
    const rows = [
      ...Object.values(SPINE_CRITERIA.lumbar.flexion),
      ...Object.values(SPINE_CRITERIA.lumbar.combined),
      ...Object.values(SPINE_CRITERIA.lumbar.ankylosis),
      ...Object.values(SPINE_CRITERIA.neck.flexion),
      ...Object.values(SPINE_CRITERIA.neck.combined),
      ...Object.values(SPINE_CRITERIA.neck.ankylosis),
      ...Object.values(SPINE_CRITERIA.spasm),
      SPINE_CRITERIA.fracture,
    ];
    expect(rows).toHaveLength(19);
    for (const [percent, text] of rows)
      expect(hasPhrase(ratings[percent], text), `${percent}% ${text}`).toBe(
        true,
      );
  });

  it("a zero percent evaluation is assigned when no compensable level is met (38 CFR 4.31)", () => {
    const legalIndex = readFileSync(
      "public/legal-index/v0.1.0/chunks/ecfr.jsonl",
      "utf8",
    );
    expect(legalIndex).toContain(
      "a zero percent evaluation shall be assigned when the requirements for a compensable evaluation are not met",
    );
  });

  it("question ids are unique and every option has a value and a label", () => {
    for (const [key, entry] of interactive) {
      const ids = entry.tipping_points.map((q) => q.id);
      expect(new Set(ids).size, key).toBe(ids.length);
      for (const q of entry.tipping_points) {
        const values = q.options.map((o) => o.value);
        expect(new Set(values).size, `${key}.${q.id}`).toBe(values.length);
        for (const o of q.options)
          expect(o.label?.trim(), `${key}.${q.id}`).toBeTruthy();
        for (const id of Object.keys(q.showIf ?? {}))
          expect(ids.indexOf(id), `${key}.${q.id} showIf ${id}`).toBeLessThan(
            ids.indexOf(q.id),
          );
      }
    }
  });
});
