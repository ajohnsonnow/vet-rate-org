import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";

import {
  expectedCriteria,
  parseRatingSchedule,
} from "../../../scripts/rating-criteria/rating-schedule.mjs";
import dbqLogicMap from "../../data/dbq_logic_map.json";
import { handOffBlockedReason } from "../../components/SimulatorFeedback";
import { getConditionByCode } from "../../services/knowledgeQuery";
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
    ...(result.codeLevels ?? []).map(
      (line) =>
        `${line.percent}% DC ${line.diagnosticCode} ${line.name}: ${line.text}`,
    ),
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
  ivds: "no",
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
  ivds: "no",
  q2: "no_episodes",
  q3_arm: "no",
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

// The degrees an answer option states in its own label, as an inclusive range.
function binOf(label) {
  const patterns = [
    [/Over (\d{1,3}) up to (\d{1,3}) degrees/i, (m) => [+m[1] + 1, +m[2]]],
    [/(\d{1,3}) to (\d{1,3}) degrees/i, (m) => [+m[1], +m[2]]],
    [/(\d{1,3}) degrees or more/i, (m) => [+m[1], Infinity]],
    [/(\d{1,3}) degrees or less/i, (m) => [0, +m[1]]],
    [/More than (\d{1,3}) degrees/i, (m) => [+m[1] + 1, Infinity]],
    [/Less than (\d{1,3}) degrees/i, (m) => [0, +m[1] - 1]],
  ];
  for (const [pattern, range] of patterns) {
    const match = pattern.exec(label);
    if (match) return range(match);
  }
  return null;
}

const optionsOf = (key, id) =>
  question(key, id).options.filter((o) => binOf(o.label));

// The level the regulation gives every measurement in an option's range: the
// highest row whose limit that whole range meets.
function kneeFlexionExpected(code, [, hi]) {
  const rows = Object.entries(regRatings(code)).map(([percent, text]) => ({
    percent: Number(percent),
    degrees: degreesOf(text),
  }));
  return Math.max(
    0,
    ...rows.filter((r) => hi <= r.degrees).map((r) => r.percent),
  );
}
function kneeExtensionExpected(code, [lo]) {
  const rows = Object.entries(regRatings(code)).map(([percent, text]) => ({
    percent: Number(percent),
    degrees: degreesOf(text),
  }));
  return Math.max(
    0,
    ...rows.filter((r) => lo >= r.degrees).map((r) => r.percent),
  );
}

// "Forward flexion of the thoracolumbar spine greater than 60 degrees but not
// greater than 85 degrees", and the like, read out of the regulation's rows.
const SPINE_CLAUSE_PATTERNS = [
  [
    /(forward flexion|combined range of motion) of the (thoracolumbar|cervical) spine greater than (\d{1,3}) degrees but not greater than (\d{1,3}) degrees/gi,
    (m) => [m[1], m[2], Number(m[3]) + 1, Number(m[4])],
  ],
  [
    /(forward flexion) of the (thoracolumbar|cervical) spine (\d{1,3}) degrees or less/gi,
    (m) => [m[1], m[2], 0, Number(m[3])],
  ],
  [
    /(combined range of motion) of the (thoracolumbar|cervical) spine not greater than (\d{1,3}) degrees/gi,
    (m) => [m[1], m[2], 0, Number(m[3])],
  ],
];

function spineClauses() {
  const clauses = [];
  for (const [percent, text] of Object.entries(regRatings("5237")))
    for (const [pattern, read] of SPINE_CLAUSE_PATTERNS)
      for (const match of text.matchAll(pattern)) {
        const [kind, segment, lo, hi] = read(match);
        clauses.push({
          percent: Number(percent),
          kind: kind.toLowerCase().startsWith("forward")
            ? "flexion"
            : "combined",
          segment: segment.toLowerCase(),
          lo,
          hi,
        });
      }
  return clauses;
}
function spineExpected(kind, segment, [lo, hi]) {
  return Math.max(
    0,
    ...spineClauses()
      .filter((c) => c.kind === kind && c.segment === segment)
      .filter((c) => lo >= c.lo && hi <= c.hi)
      .map((c) => c.percent),
  );
}

describe("rules the criteria review found wrong: knee flexion", () => {
  it("knee: flexion limited to 15 degrees is 30%, 30 is 20%, 45 is 10%, 60 is 0%", () => {
    expect(regPercents("5260").sort((a, b) => a - b)).toEqual([0, 10, 20, 30]);
    expect(percentAtDegrees("5260", 15)).toBe(30);
    expect(percentAtDegrees("5260", 30)).toBe(20);
    expect(percentAtDegrees("5260", 45)).toBe(10);
    expect(percentAtDegrees("5260", 60)).toBe(0);
    const options = optionsOf("knee_pain", "q1");
    expect(options).toHaveLength(5);
    for (const option of options) {
      const expected = kneeFlexionExpected("5260", binOf(option.label));
      expect(knee({ q1: option.value }).predictedRating, option.label).toBe(
        expected,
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
    expect(regPercents("5261").sort((a, b) => a - b)).toEqual([
      0, 10, 20, 30, 40, 50,
    ]);
    expect(ask.options).toHaveLength(6);
    for (const option of optionsOf("knee_pain", "q_extension")) {
      const expected = kneeExtensionExpected("5261", binOf(option.label));
      const result = knee({ q_extension: option.value });
      expect(result.predictedRating, option.label).toBe(expected);
      if (expected > 0)
        expect(result.codeLevels[0].diagnosticCode, option.label).toBe("5261");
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
    const text = textOf(back({ ivds: "yes", q2: "yes_some_episodes" }));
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
      const result = back({ ivds: "yes", q2: value });
      expect(result.predictedRating, value).toBe(percent);
      expect(result.codeLevels[0].diagnosticCode, value).toBe("5243");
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
    expect(neck({ q3_arm: "yes" }).predictedRating).toBeNull();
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
    const thirty = textOf(
      ptsd({ q1: "occasional", q2: "intermittent", q3: "moderate" }),
    );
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
    expect(ptsd({ q2: "intermittent", q3: "moderate" }).predictedRating).toBe(
      30,
    );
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
    primary: ["5237", "5243", "8520"],
    also: ["5237", "5243", "8520"],
  },
  tinnitus: { primary: ["6260"], also: ["6260"] },
  knee_pain: {
    primary: ["5260", "5261", "5257", "5258"],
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

function headlineProblems(where, result, primary) {
  const lines = result.codeLevels ?? [];
  const blocked = handOffBlockedReason(result);
  const problems = [];
  if (result.predictedRating === null) {
    if (result.levels?.length) problems.push(...levelsProblems(where, result));
    else if (lines.length < 2)
      problems.push(`${where}: no level, no levels, and fewer than 2 lines`);
    if (!blocked)
      problems.push(`${where}: no single level but the hand-off is offered`);
    return problems;
  }
  if (!primary.has(result.predictedRating))
    problems.push(`${where}: ${result.predictedRating}% is not a level`);
  if (result.levels?.length || lines.length > 1)
    problems.push(`${where}: a headline beside an unsettled or second code`);
  if (Boolean(blocked) !== Boolean(result.codeLevels && lines.length !== 1))
    problems.push(`${where}: hand-off rule broken (${blocked})`);
  if (lines.length === 1 && lines[0].percent !== result.predictedRating)
    problems.push(`${where}: headline differs from its one line`);
  return problems;
}

function lineProblems(where, result) {
  const unnamed = (result.codeLevels ?? [])
    .filter((line) => !line.name || !line.diagnosticCode)
    .map((line) => `${where}: a ${line.percent}% line has no name or code`);
  return (result.codeLevels ?? [])
    .filter((line) => line.percent > 0)
    .filter(
      (line) =>
        !(result.claims ?? []).some(
          (c) =>
            c.diagnosticCode === line.diagnosticCode &&
            c.percent === line.percent,
        ),
    )
    .map((line) => `${where}: line ${line.diagnosticCode} has no claim`)
    .concat(unnamed);
}

function pathProblems(key, where, result) {
  const primary = new Set([0, ...CODES[key].primary.flatMap(regPercents)]);
  const allowed = new Set([0, ...CODES[key].also.flatMap(regPercents)]);
  const text = textOf(result);
  const problems = [
    ...headlineProblems(where, result, primary),
    ...lineProblems(where, result),
    ...claimProblems(key, where, result, text),
  ];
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

  it("an unsettled instability level shows the levels of 5257, and no single percentage", () => {
    const result = knee({ q2: "one_prescribed", q_cause: "not_sure" });
    expect(result.predictedRating).toBeNull();
    expect(result.codeLevels.map((l) => [l.diagnosticCode, l.percent])).toEqual(
      [["5260", 0]],
    );
    const group = result.levels.find((g) => g.diagnosticCode === "5257");
    expect(group.ratings.map((r) => r.percent)).toEqual([30, 20, 10]);
    const withMotion = knee({
      q1: "16_to_30",
      q2: "one_prescribed",
      q_cause: "not_sure",
    });
    expect(withMotion.predictedRating).toBeNull();
    expect(withMotion.codeLevels.map((l) => l.diagnosticCode)).toEqual([
      "5260",
    ]);
    expect(handOffBlockedReason(withMotion)).toMatch(/do not settle one level/);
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

// Plain text of the bundled regulation, for quotes the calculators print.
let regulationText;
beforeAll(() => {
  regulationText = readFileSync("public/pubs/va/38_CFR_Part4.xml", "utf8")
    .replace(/<[^<>]*>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
});

const NOTE_6 =
  "Separately evaluate disability of the thoracolumbar and cervical spine segments, except when there is unfavorable ankylosis of both segments, which will be rated as a single disability.";
const IVDS_EITHER_FORMULA =
  "Evaluate intervertebral disc syndrome (preoperatively or postoperatively) either under the General Rating Formula for Diseases and Injuries of the Spine or under the Formula for Rating Intervertebral Disc Syndrome Based on Incapacitating Episodes, whichever method results in the higher evaluation when all disabilities are combined under § 4.25.";
const IVDS_ASSIGNMENT =
  "Assign this diagnostic code only when there is disc herniation with compression and/or irritation of the adjacent nerve root";
const PAINFUL_MOTION =
  "The intent of the schedule is to recognize painful motion with joint or periarticular pathology as productive of disability. It is the intention to recognize actually painful, unstable, or malaligned joints, due to healed injury, as entitled to at least the minimum compensable rating for the joint.";
const OBJECTIVE_TINNITUS =
  "Do not evaluate objective tinnitus (in which the sound is audible to other people and has a definable cause that may or may not be pathologic) under this diagnostic code, but evaluate it as part of any underlying condition causing it.";
const PRECEDENT_9_2004 =
  "VAOPGCPREC 9-2004 (69 Fed. Reg., Oct. 6, 2004, https://www.govinfo.gov/content/pkg/FR-2004-10-06/html/04-22436.htm)";
const BURTON = "Burton v. Shinseki, 25 Vet. App. 1, 5 (2011)";
const SOUTHALL_NORMAN = "Southall-Norman v. McDonald, 28 Vet. App. 346 (2016)";
const CHARLES = "Charles v. Principi, 16 Vet. App. 370 (2002)";

describe("quotes the calculators print are in the bundled regulation", () => {
  it("regulation quotes match the XML word for word", () => {
    for (const quote of [
      NOTE_6,
      IVDS_EITHER_FORMULA,
      IVDS_ASSIGNMENT,
      PAINFUL_MOTION,
      OBJECTIVE_TINNITUS,
    ])
      expect(regulationText, quote.slice(0, 40)).toContain(quote);
  });
});

describe("answer options mean what their own labels say", () => {
  const cases = [
    ["lumbar", "q1", "flexion", "thoracolumbar"],
    ["lumbar", "combined_lumbar", "combined", "thoracolumbar"],
    ["neck", "neck_flexion", "flexion", "cervical"],
    ["neck", "combined_neck", "combined", "cervical"],
  ];
  it.each(cases)(
    "spine %s: %s options give the level the regulation row states for the degrees in the label",
    (segment, id, kind, word) => {
      const options = optionsOf("back_pain", id);
      expect(options.length).toBeGreaterThanOrEqual(3);
      for (const option of options) {
        const expected = spineExpected(kind, word, binOf(option.label));
        const calculate = segment === "neck" ? neck : back;
        expect(
          calculate({ [id]: option.value }).predictedRating,
          option.label,
        ).toBe(expected);
      }
    },
  );

  it.each([
    ["ankylosis_lumbar", "lumbar"],
    ["ankylosis_neck", "neck"],
  ])(
    "spine: %s options give the level of the ankylosis row they name",
    (id, segment) => {
      const ratings = Object.entries(regRatings("5237"));
      for (const option of question("back_pain", id).options) {
        if (option.value === "none") continue;
        let part = "spine";
        if (!/entire spine/.test(option.label))
          part = /thoracolumbar/.test(option.label)
            ? "thoracolumbar spine"
            : "cervical spine";
        const kind = /unfavorabl/.test(option.label)
          ? "unfavorable"
          : "favorable";
        const phrase = `${kind} ankylosis of the entire ${part}`;
        const expected = Number(
          ratings.find(([, text]) => hasPhrase(text, phrase))[0],
        );
        const calculate = segment === "neck" ? neck : back;
        expect(
          calculate({ [id]: option.value }).predictedRating,
          option.label,
        ).toBe(expected);
      }
    },
  );

  it("spine: spasm options give the level of the spasm row they describe", () => {
    const ratings = Object.entries(regRatings("5237"));
    for (const option of question("back_pain", "spasm").options) {
      if (option.value === "none") continue;
      const phrase = /walk abnormally/.test(option.label)
        ? "muscle spasm or guarding severe enough to result in an abnormal gait"
        : "muscle spasm, guarding, or localized tenderness not resulting in abnormal gait";
      const expected = Number(
        ratings.find(([, text]) => hasPhrase(text, phrase))[0],
      );
      expect(back({ spasm: option.value }).predictedRating, option.label).toBe(
        expected,
      );
    }
  });
});

describe("explicit expectations: migraine", () => {
  // [q1 prostrating, q2 frequency, q3 economic, q4 duration, level]
  const paths = [
    ["no", "very_frequent", "yes_severe", "days", 0],
    ["no", "monthly", "no", "few_hours", 0],
    ["yes_always", "less_frequent", "yes_severe", "days", 0],
    ["yes_always", "bi_monthly", "no", "few_hours", 10],
    ["yes_always", "bi_monthly", "yes_severe", "days", 10],
    ["yes_sometimes", "bi_monthly", "no", "under_hour", 10],
    ["yes_always", "monthly", "no", "few_hours", 30],
    ["yes_always", "monthly", "yes_severe", "days", 30],
    ["yes_sometimes", "monthly", "yes_moderate", "many_hours", 30],
    ["yes_always", "very_frequent", "yes_moderate", "days", 30],
    ["yes_always", "very_frequent", "no", "many_hours", 30],
    ["yes_always", "very_frequent", "yes_severe", "few_hours", 30],
    ["yes_sometimes", "very_frequent", "yes_severe", "days", 30],
    ["yes_always", "very_frequent", "yes_severe", "many_hours", 50],
    ["yes_always", "very_frequent", "yes_severe", "days", 50],
  ];
  it.each(paths)("%s, %s, %s, %s is %d%%", (q1, q2, q3, q4, level) => {
    expect(calculateMigraineRating({ q1, q2, q3, q4 }).predictedRating).toBe(
      level,
    );
  });
  it("states that very frequent and prolonged are the simulator's readings", () => {
    const fifty = textOf(
      calculateMigraineRating({
        q1: "yes_always",
        q2: "very_frequent",
        q3: "yes_severe",
        q4: "days",
      }),
    );
    expect(fifty).toMatch(
      /does not define "very frequent" or "prolonged"[\s\S]*assumptions/,
    );
    const thirty = textOf(
      calculateMigraineRating({
        q1: "yes_always",
        q2: "monthly",
        q3: "no",
        q4: "few_hours",
      }),
    );
    expect(thirty).toMatch(/does not define the term[^.]*assumption/);
    expect(question("migraines", "q2").definition).toMatch(/assumption/);
    expect(question("migraines", "q4").definition).toMatch(/assumption/);
  });
});

describe("explicit expectations: knee instability", () => {
  const cases = [
    ["none_prescribed", undefined, 10],
    ["one_prescribed", "ligament_repaired", 20],
    ["one_prescribed", "ligament_unrepaired", 20],
    ["one_prescribed", "patellar_repaired", 20],
    ["both_prescribed", "ligament_repaired", 20],
    ["both_prescribed", "ligament_unrepaired", 30],
    ["both_prescribed", "patellar_repaired", 30],
  ];
  it.each(cases)("%s, %s is DC 5257 %d%%", (q2, q_cause, level) => {
    const result = knee({ q2, q_cause });
    expect(result.codeLevels).toHaveLength(1);
    expect(result.codeLevels[0]).toMatchObject({
      diagnosticCode: "5257",
      percent: level,
    });
    expect(result.predictedRating).toBe(level);
    expect(handOffBlockedReason(result)).toBeNull();
  });
  it.each([
    ["one_prescribed", "patellar_not_repaired"],
    ["both_prescribed", "patellar_not_repaired"],
    ["one_prescribed", "not_sure"],
    ["both_prescribed", "not_sure"],
  ])("%s, %s settles no level and lists DC 5257", (q2, q_cause) => {
    const result = knee({ q2, q_cause });
    expect(result.predictedRating).toBeNull();
    expect(result.codeLevels.map((l) => [l.diagnosticCode, l.percent])).toEqual(
      [["5260", 0]],
    );
    expect(result.levels[0].diagnosticCode).toBe("5257");
  });
});

describe("explicit expectations: unknown combined motion and tinnitus", () => {
  it("unknown combined motion settles only when no value of it could change the level", () => {
    const open = back({ combined_lumbar: "unknown" });
    expect(open.predictedRating).toBeNull();
    expect(open.levels[0].diagnosticCode).toBe("5237");
    expect(
      back({ combined_lumbar: "unknown", q1: "60_to_85" }).predictedRating,
    ).toBeNull();
    expect(
      back({ combined_lumbar: "unknown", q1: "30_to_60" }).predictedRating,
    ).toBe(20);
    expect(
      back({ combined_lumbar: "unknown", q1: "30_or_less" }).predictedRating,
    ).toBe(40);
    expect(
      back({ combined_lumbar: "unknown", spasm: "abnormal_gait_or_contour" })
        .predictedRating,
    ).toBe(20);
    expect(
      back({ combined_lumbar: "unknown", spasm: "spasm_only" }).predictedRating,
    ).toBeNull();
    expect(neck({ combined_neck: "unknown" }).predictedRating).toBeNull();
    expect(
      neck({ combined_neck: "unknown", neck_flexion: "15_to_30" })
        .predictedRating,
    ).toBe(20);
  });
  it("tinnitus: occasional is unsettled, never 'you do not have tinnitus'", () => {
    const occasional = calculateTinnitusRating({ q1: "occasional" });
    expect(occasional.predictedRating).toBeNull();
    expect(occasional.ratingRationale).toMatch(/does not say how often/);
    expect(occasional.ratingRationale).not.toMatch(/do not have tinnitus/);
    const none = calculateTinnitusRating({ q1: "no" });
    expect(none.ratingRationale).toMatch(/do not have tinnitus/);
    expect(none.predictedRating).toBeNull();
    for (const q1 of ["yes_constant", "yes_frequent", "yes_recurrent"]) {
      const result = calculateTinnitusRating({ q1 });
      expect(result.predictedRating, q1).toBe(10);
      expect(result.ratingRationale, q1).not.toMatch(/do not have tinnitus/);
    }
  });
});

describe("fix round F-1: the knee states one line per code", () => {
  const repro = {
    q1: "normal",
    q_extension: "30_to_44",
    q2: "both_prescribed",
    q_cause: "ligament_unrepaired",
    q3: "no",
  };
  it("a 5261 level is never labelled 5260, and no headline is shown beside another code", () => {
    const result = knee(repro);
    expect(result.predictedRating).toBeNull();
    expect(result.codeLevels.map((l) => [l.diagnosticCode, l.percent])).toEqual(
      [
        ["5261", 40],
        ["5257", 30],
      ],
    );
    expect(regRatings("5260")[40]).toBeUndefined();
    expect(result.codeLevels.every((l) => l.name)).toBe(true);
    expect(textOf(result)).not.toMatch(/higher of flexion and extension/);
    expect(textOf(result)).not.toMatch(/does not add them/);
    expect(handOffBlockedReason(result)).toMatch(
      /more than one diagnostic code/,
    );
  });
  it("each code that produced a level is its own line with its own percentage", () => {
    const all = knee({
      q1: "16_to_30",
      q_extension: "20_to_29",
      q2: "one_prescribed",
      q_cause: "ligament_repaired",
      q3: "frequent_locking_pain_effusion",
    });
    expect(all.codeLevels.map((l) => [l.diagnosticCode, l.percent])).toEqual([
      ["5260", 20],
      ["5261", 30],
      ["5257", 20],
      ["5258", 20],
    ]);
    expect(all.predictedRating).toBeNull();
  });
  it("the hand-off is offered only when exactly one code produced a level", () => {
    const one = knee({ q_extension: "30_to_44" });
    expect(one.predictedRating).toBe(40);
    expect(one.codeLevels).toHaveLength(1);
    expect(one.codeLevels[0].diagnosticCode).toBe("5261");
    expect(handOffBlockedReason(one)).toBeNull();
    expect(
      handOffBlockedReason(knee({ q1: "16_to_30", q_extension: "30_to_44" })),
    ).toMatch(/more than one/);
    expect(
      handOffBlockedReason(calculateMigraineRating({ q1: "no" })),
    ).toBeNull();
  });
  it("flexion and extension are stated as separable under the General Counsel opinion", () => {
    const both = knee({ q1: "16_to_30", q_extension: "30_to_44" });
    expect(both.ratingRationale).toContain(PRECEDENT_9_2004);
    expect(both.ratingRationale).toMatch(/4\.25/);
    expect(knee({ q1: "16_to_30" }).ratingRationale).not.toContain("9-2004");
  });
  it("the spine states a nerve level as its own code, so no headline hides it", () => {
    const result = back({ q1: "30_to_60", q3: "yes_mild" });
    expect(result.predictedRating).toBeNull();
    expect(result.codeLevels.map((l) => [l.diagnosticCode, l.percent])).toEqual(
      [
        ["5237", 20],
        ["8520", 10],
      ],
    );
    expect(handOffBlockedReason(result)).toMatch(/more than one/);
  });
});

describe("fix round F-3: the PTSD level comes from the impairment answers", () => {
  // [q2 work, q3 relationships, level]: answers at most one level apart
  const impairment = [
    ["none", "none", 0],
    ["occasional", "none", 10],
    ["none", "mild", 10],
    ["occasional", "mild", 10],
    ["intermittent", "mild", 30],
    ["occasional", "moderate", 30],
    ["intermittent", "moderate", 30],
    ["reduced_reliability", "moderate", 50],
    ["intermittent", "severe", 50],
    ["reduced_reliability", "severe", 50],
    ["severe", "severe", 70],
    ["reduced_reliability", "total", 70],
    ["severe", "total", 100],
  ];
  it.each(impairment)(
    "work %s and relationships %s give %d%%",
    (q2, q3, level) => {
      const result = ptsd({ q2, q3 });
      expect(result.predictedRating).toBe(level);
    },
  );
  // more than one level apart
  const split = [
    ["none", "total"],
    ["severe", "none"],
    ["intermittent", "none"],
    ["reduced_reliability", "none"],
    ["none", "severe"],
    ["none", "moderate"],
    ["reduced_reliability", "mild"],
    ["severe", "moderate"],
  ];
  it.each(split)(
    "work %s and relationships %s point to different levels and list DC 9411",
    (q2, q3) => {
      const result = ptsd({ q2, q3 });
      expect(result.predictedRating).toBeNull();
      expect(result.levels[0].diagnosticCode).toBe("9411");
      expect(result.ratingRationale).toMatch(/more than one level apart/);
      expect(result.ratingRationale).toMatch(/point to different levels/);
      expect(handOffBlockedReason(result)).toMatch(/do not settle one level/);
    },
  );
});

describe("fix round F-3: the PTSD symptom floors", () => {
  it("near-continuous symptoms with no work or social effect do not settle 30%", () => {
    const result = ptsd({ q1: "near_continuous" });
    expect(result.predictedRating).toBeNull();
    expect(result.levels[0].diagnosticCode).toBe("9411");
    expect(result.ratingRationale).toMatch(/near-continuous symptoms[^.]*70%/);
    expect(result.ratingRationale).toMatch(/describe 0%/);
    expect(textOf(result)).not.toMatch(/aligns with a 30%/);
  });
  it("past suicidal ideation alone is not 10%", () => {
    const result = ptsd({ q4: "past_not_current" });
    expect(result.predictedRating).toBe(0);
    expect(textOf(result)).not.toMatch(/mild or transient/);
  });
  it("symptoms listed at a higher level than the impairment answers leave the level unsettled", () => {
    const both = (q2, q3, over) => ptsd({ q2, q3, ...over }).predictedRating;
    expect(both("intermittent", "moderate", { q1: "weekly" })).toBeNull();
    expect(both("reduced_reliability", "severe", { q1: "weekly" })).toBe(50);
    expect(both("severe", "severe", { q1: "near_continuous" })).toBe(70);
    expect(
      both("reduced_reliability", "severe", { q1: "near_continuous" }),
    ).toBeNull();
    expect(
      both("reduced_reliability", "severe", { q4: "yes_occasional" }),
    ).toBeNull();
    expect(both("severe", "severe", { q4: "yes_frequent" })).toBe(70);
    expect(ptsd({ q1: "occasional", q2: "none" }).predictedRating).toBe(0);
  });
  it("the reason shown names the answers that set the level", () => {
    expect(ptsd({ q2: "intermittent", q3: "mild" }).ratingRationale).toMatch(
      /^Your answer about work sets this level\./,
    );
    expect(ptsd({ q2: "intermittent", q3: "severe" }).ratingRationale).toMatch(
      /^Your answer about relationships sets this level\./,
    );
    expect(
      ptsd({ q2: "intermittent", q3: "moderate" }).ratingRationale,
    ).toMatch(/^Your answers about work and relationships set this level\./);
    expect(ptsd({ medication: "continuous" }).ratingRationale).toMatch(
      /^Your answer about continuous medication sets this level\./,
    );
  });
});

describe("fix round F-4: disc episodes need the disc diagnosis", () => {
  it("asks about the diagnosis before the episodes, with the regulation's wording", () => {
    const ids = dbqLogicMap.back_pain.tipping_points.map((q) => q.id);
    expect(ids.indexOf("ivds")).toBeGreaterThan(-1);
    expect(ids.indexOf("ivds")).toBeLessThan(ids.indexOf("q2"));
    expect(question("back_pain", "ivds").options.map((o) => o.value)).toEqual([
      "yes",
      "no",
      "not_sure",
    ]);
    expect(question("back_pain", "ivds").definition).toContain(IVDS_ASSIGNMENT);
  });
  it("with the diagnosis the higher method applies, quoted in full", () => {
    const higher = back({
      ivds: "yes",
      q2: "yes_frequent_episodes",
      spasm: "spasm_only",
    });
    expect(higher.predictedRating).toBe(60);
    expect(higher.codeLevels).toHaveLength(1);
    expect(higher.codeLevels[0].diagnosticCode).toBe("5243");
    expect(higher.warnings.join("\n")).toContain(IVDS_EITHER_FORMULA);
    const formula = back({
      ivds: "yes",
      q2: "episodes_1_to_2",
      combined_lumbar: "120_or_less",
    });
    expect(formula.predictedRating).toBe(20);
    expect(formula.codeLevels[0].diagnosticCode).toBe("5237");
  });
  it("not sure with a higher episodes level shows both formulas' levels, not the lower one", () => {
    const result = back({
      ivds: "not_sure",
      q2: "yes_frequent_episodes",
      spasm: "spasm_only",
    });
    expect(result.predictedRating).toBeNull();
    expect(result.levels.map((g) => g.diagnosticCode)).toEqual([
      "5237",
      "5243",
    ]);
    expect(result.ratingRationale).toContain(IVDS_ASSIGNMENT);
    expect(handOffBlockedReason(result)).toMatch(/do not settle one level/);
  });
  it("an unknown combined motion that the episodes level covers settles at the episodes level", () => {
    const result = back({
      ivds: "yes",
      q2: "yes_some_episodes",
      combined_lumbar: "unknown",
    });
    expect(result.predictedRating).toBe(20);
    expect(result.codeLevels[0].diagnosticCode).toBe("5243");
  });
});

describe("fix round F-4, corrected: no disc diagnosis leaves the formula level", () => {
  it("no diagnosis: DC 5243 does not apply, so the General Rating Formula level stands, with a note naming the episodes formula", () => {
    const result = back({
      ivds: "no",
      q2: "yes_frequent_episodes",
      spasm: "spasm_only",
    });
    expect(result.predictedRating).toBe(10);
    expect(result.levels).toBeUndefined();
    expect(result.codeLevels.map((l) => [l.diagnosticCode, l.percent])).toEqual(
      [["5237", 10]],
    );
    expect(handOffBlockedReason(result)).toBeNull();
    const note = result.warnings.join("\n");
    expect(note).toMatch(/DC 5243 does not apply/);
    expect(note).toContain(
      "Formula for Rating Intervertebral Disc Syndrome Based on Incapacitating Episodes",
    );
    expect(note).toMatch(
      /If a doctor diagnoses intervertebral disc syndrome, the episodes formula could give a higher level than the 10%/,
    );
    expect(textOf(result)).not.toMatch(/aligns|episodes formula gives 60/);
  });
  it("no diagnosis with episodes that do not beat the formula keeps the formula level", () => {
    const result = back({
      ivds: "no",
      q2: "episodes_1_to_2",
      combined_lumbar: "120_or_less",
    });
    expect(result.predictedRating).toBe(20);
    expect(textOf(result)).toMatch(/DC 5243 does not apply/);
    expect(result.warnings.join("\n")).toMatch(/higher method would apply/);
  });
});

describe("fix round F-5 and F-6: the neck and Note 6", () => {
  it("asks about the legs only for the low back and about the arm only for the neck", () => {
    expect(question("back_pain", "q3").showIf).toEqual({ segment: "lumbar" });
    expect(question("back_pain", "q3_arm").showIf).toEqual({ segment: "neck" });
    expect(
      isQuestionShown(question("back_pain", "q3"), { segment: "neck" }),
    ).toBe(false);
    expect(
      isQuestionShown(question("back_pain", "q3_arm"), { segment: "lumbar" }),
    ).toBe(false);
  });
  it("neck arm symptoms list the radicular-group levels instead of guessing a code", () => {
    const result = neck({ q3_arm: "yes", neck_flexion: "15_to_30" });
    expect(result.predictedRating).toBeNull();
    expect(result.levels.map((g) => g.diagnosticCode)).toEqual([
      "8510",
      "8511",
      "8512",
      "8513",
    ]);
    expect(result.codeLevels.map((l) => [l.diagnosticCode, l.percent])).toEqual(
      [["5237", 20]],
    );
    const text = textOf(result);
    expect(text).toMatch(/major \(dominant\) or minor arm/);
    expect(text).not.toMatch(/sciatic|8520|legs?\b/i);
    expect(textOf(neck({ q3_arm: "no" }))).not.toMatch(/8510|radicular/);
  });
  it("the low back never states an arm code", () => {
    expect(textOf(back({ q3: "yes_moderate" }))).not.toMatch(
      /8510|radicular|arm\b/,
    );
  });
  it("Note 6 carries its exception, and entire-spine ankylosis is not told to run twice", () => {
    expect(textOf(back())).toContain(NOTE_6);
    expect(textOf(back())).toMatch(/once for each part/);
    const whole = back({ ankylosis_lumbar: "entire_spine" });
    expect(textOf(whole)).toContain(NOTE_6);
    expect(textOf(whole)).not.toMatch(/once for each part/);
    expect(textOf(neck({ ankylosis_neck: "entire_spine" }))).not.toMatch(
      /once for each part/,
    );
    expect(question("back_pain", "segment").definition).toContain(NOTE_6);
  });
});

describe("fix round F-7, F-8 and F-11: notes and assumptions", () => {
  it("a knee at 0% from motion quotes 4.59 and Burton, and leaves the level alone", () => {
    const result = knee({ q1: "46_to_60" });
    expect(result.predictedRating).toBe(0);
    const note = result.warnings.join("\n");
    expect(note).toContain(PAINFUL_MOTION);
    expect(note).toContain(BURTON);
    expect(note).toContain(SOUTHALL_NORMAN);
    expect(note).toContain(
      "§ 4.59 is applicable to the evaluation of musculoskeletal disabilities, whether or not the diagnostic code is based on range-of-motion measurements",
    );
    expect(note).not.toMatch(/must consider|required to consider/);
    expect(note).toMatch(/not limited to arthritis/);
    expect(note).toMatch(/for the rater/);
    expect(note).toMatch(/does not raise it/);
    expect(textOf(knee())).not.toContain(BURTON);
  });
  it("the nerve degrees are stated as the simulator's reading", () => {
    const text = textOf(back({ q3: "yes_severe" }));
    expect(text).toMatch(
      /does not define mild, moderate, moderately severe or severe/,
    );
    expect(text).toMatch(/moderately severe, which is an assumption/);
    expect(question("back_pain", "q3").intent).toMatch(/assumption/);
  });
  it("objective tinnitus is sent to the levels list, quoting Note 3", () => {
    expect(question("tinnitus", "q1").options.map((o) => o.value)).toContain(
      "objective",
    );
    const result = calculateTinnitusRating({ q1: "objective" });
    expect(result.predictedRating).toBeNull();
    expect(result.levels[0].diagnosticCode).toBe("6260");
    expect(result.ratingRationale).toContain(OBJECTIVE_TINNITUS);
  });
  it("a lay report of tinnitus is competent evidence, not sufficient evidence", () => {
    const text = textOf(calculateTinnitusRating({ q1: "yes_constant" }));
    expect(text).toContain(CHARLES);
    expect(text).toMatch(/competent evidence/);
    expect(text).not.toMatch(/sufficient/);
    expect(mapText("tinnitus")).toContain(CHARLES);
    expect(mapText("tinnitus")).not.toMatch(/objective evidence|sufficient/);
  });
});

const lineList = (result) =>
  result.codeLevels.map((l) => [l.diagnosticCode, l.percent]);

function kneePathProblems(answers) {
  const where = Object.values(answers).join("/");
  const result = knee(answers);
  const lines = result.codeLevels;
  const problems = [];
  const zero = lines.filter((l) => l.percent === 0);
  if (zero.length && lines.length !== 1)
    problems.push(`${where}: a 0% line beside another line`);
  if (zero.length && zero[0].diagnosticCode !== "5260")
    problems.push(`${where}: 0% line is DC ${zero[0].diagnosticCode}`);
  const settled = lines.length === 1 && !result.levels?.length;
  if (settled && result.predictedRating !== lines[0].percent)
    problems.push(`${where}: headline differs from its one line`);
  if (settled && handOffBlockedReason(result))
    problems.push(`${where}: one line but no hand-off`);
  return problems;
}

describe("round 2, R-1 and R-4: a level is never shown under a code that did not produce it", () => {
  it("a 0% spine beside a leg nerve level is two lines, with no headline and no hand-off", () => {
    const result = back({ q3: "yes_moderate" });
    expect(lineList(result)).toEqual([
      ["5237", 0],
      ["8520", 20],
    ]);
    expect(result.predictedRating).toBeNull();
    expect(handOffBlockedReason(result)).toMatch(/more than one/);
  });
  it.each(["yes_mild", "yes_moderate", "yes_severe", "yes_severe_atrophy"])(
    "a separately rated nerve level (%s) is never the headline of a spine run",
    (q3) => {
      expect(back({ q3 }).predictedRating).toBeNull();
      expect(back({ q3, q1: "30_to_60" }).predictedRating).toBeNull();
      expect(neck({ q3_arm: "yes" }).predictedRating).toBeNull();
    },
  );
  it("a spine at 0% with nothing else has one code and offers the hand-off like migraine and PTSD", () => {
    for (const result of [back(), neck()]) {
      expect(lineList(result)).toEqual([["5237", 0]]);
      expect(result.predictedRating).toBe(0);
      expect(result.codeLevels[0].text).toMatch(/38 CFR § 4\.31/);
      expect(handOffBlockedReason(result)).toBeNull();
    }
    expect(
      handOffBlockedReason(calculateMigraineRating({ q1: "no" })),
    ).toBeNull();
    expect(handOffBlockedReason(ptsd())).toBeNull();
  });
  it("a knee at 0% with nothing else has one code and offers the hand-off", () => {
    for (const [over, code] of [
      [{}, "5260"],
      [{ q1: "46_to_60" }, "5260"],
    ]) {
      const result = knee(over);
      expect(lineList(result)).toEqual([[code, 0]]);
      expect(result.predictedRating).toBe(0);
      expect(handOffBlockedReason(result)).toBeNull();
    }
    expect(knee().ratingRationale).toMatch(/38 CFR § 4\.31/);
  });
});

describe("round 3: the knee 0% line stands alone and carries the right code", () => {
  it("a knee whose only level is DC 5257 or 5258 is one line with the hand-off", () => {
    const repro = knee({
      q1: "46_to_60",
      q_extension: "under_10",
      q2: "both_prescribed",
      q_cause: "ligament_repaired",
      q3: "some",
    });
    expect(lineList(repro)).toEqual([["5257", 20]]);
    expect(repro.predictedRating).toBe(20);
    expect(handOffBlockedReason(repro)).toBeNull();
    const locking = knee({ q3: "frequent_locking_pain_effusion" });
    expect(lineList(locking)).toEqual([["5258", 20]]);
    expect(locking.predictedRating).toBe(20);
    expect(handOffBlockedReason(locking)).toBeNull();
  });
  it("a motion level beside instability still gives two lines and no headline", () => {
    const result = knee({ q_extension: "30_to_44", q2: "none_prescribed" });
    expect(lineList(result)).toEqual([
      ["5261", 40],
      ["5257", 10],
    ]);
    expect(result.predictedRating).toBeNull();
  });
  it("the 0% line is always DC 5260 and names no limitation the answers do not show", () => {
    const name = getConditionByCode("5260").conditionName;
    for (const over of [
      { q1: "normal", q_extension: "under_10" },
      { q1: "46_to_60", q_extension: "under_10" },
      { q1: "normal", q_extension: undefined },
    ]) {
      const result = knee(over);
      expect(lineList(result)).toEqual([["5260", 0]]);
      expect(result.codeLevels[0].name).toBe(name);
    }
    const allNormal = knee({ q1: "normal", q_extension: "under_10" });
    expect(allNormal.codeLevels[0].text).toMatch(
      /^Neither your flexion answer nor your extension answer reaches a level above 0%\. No level is reached/,
    );
    expect(allNormal.codeLevels[0].text).not.toMatch(/limited to|DC 5261/);
    expect(knee({ q1: "46_to_60" }).codeLevels[0].text).toMatch(
      /^Flexion limited to 60 degrees\./,
    );
  });
  it("over every knee path, a 0% line never sits beside another line", () => {
    const values = (id) =>
      question("knee_pain", id).options.map((o) => o.value);
    const paths = [];
    for (const q1 of values("q1"))
      for (const q_extension of values("q_extension"))
        for (const q2 of values("q2"))
          for (const q_cause of values("q_cause"))
            for (const q3 of values("q3"))
              paths.push({ q1, q_extension, q2, q_cause, q3 });
    expect(paths).toHaveLength(1800);
    const problems = paths.flatMap((answers) => kneePathProblems(answers));
    expect(problems).toEqual([]);
  });
  it("a motion level keeps the 5261 line alone, without a 0% 5260 line beside it", () => {
    expect(lineList(knee({ q_extension: "30_to_44" }))).toEqual([["5261", 40]]);
  });
});

describe("round 2, R-2: with a disc diagnosis and a nerve level, no method is called higher", () => {
  const repro = {
    q1: "30_to_60",
    ivds: "yes",
    q2: "episodes_4_to_6",
    q3: "yes_severe",
  };
  it("shows both methods and the nerve line, and says the rater compares them under 4.25", () => {
    const result = back(repro);
    expect(lineList(result)).toEqual([
      ["5237", 20],
      ["5243", 40],
      ["8520", 40],
    ]);
    expect(result.predictedRating).toBeNull();
    expect(result.ratingRationale).toMatch(/does not say which method applies/);
    expect(result.ratingRationale).toContain(
      '"when all disabilities are combined under § 4.25"',
    );
    expect(result.ratingRationale).toMatch(/the rater's/);
    expect(result.ratingRationale).not.toMatch(
      /higher one applies|which is higher/,
    );
    expect(handOffBlockedReason(result)).toMatch(/more than one/);
  });
  it("the same answers without a nerve level still say the higher method applies", () => {
    const result = back({ ...repro, q3: "no" });
    expect(lineList(result)).toEqual([["5243", 40]]);
    expect(result.ratingRationale).toMatch(/the higher one applies/);
  });
  it("a neck with arm symptoms and a disc diagnosis does not call a method higher either", () => {
    const result = neck({
      ivds: "yes",
      q2: "episodes_4_to_6",
      neck_flexion: "15_to_30",
      q3_arm: "yes",
    });
    expect(result.predictedRating).toBeNull();
    expect(result.ratingRationale).not.toMatch(/higher one applies/);
    expect(lineList(result)).toEqual([
      ["5237", 20],
      ["5243", 40],
    ]);
  });
  it("an unknown combined motion with a nerve level lists the formula's levels beside the episodes line", () => {
    const result = back({ ...repro, q1: "normal", combined_lumbar: "unknown" });
    expect(result.levels.map((g) => g.diagnosticCode)).toEqual(["5237"]);
    expect(lineList(result)).toEqual([
      ["5243", 40],
      ["8520", 40],
    ]);
    expect(result.predictedRating).toBeNull();
  });
});

describe("round 2, R-6: the knee wording matches what is shown", () => {
  it("an unsettled instability answer alone shows the 0% motion line and the DC 5257 levels, and says so", () => {
    const result = knee({ q2: "one_prescribed", q_cause: "not_sure" });
    expect(lineList(result)).toEqual([["5260", 0]]);
    expect(result.levels.map((g) => g.diagnosticCode)).toEqual(["5257"]);
    expect(result.ratingRationale).not.toMatch(/listed by diagnostic code/);
    expect(result.ratingRationale).toMatch(
      /Another code could not be settled[^.]*its levels are listed below/,
    );
    expect(result.ratingRationale).toMatch(/0% under DC 5260/);
  });
  it("two or more lines are described as listed by code", () => {
    expect(
      knee({ q1: "16_to_30", q_extension: "30_to_44" }).ratingRationale,
    ).toMatch(/listed by diagnostic code below/);
  });
});
