/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Unauthorized copying, use, or distribution is strictly prohibited.
 * See src/COPYRIGHT.js for full license terms.
 *
 * C&P Simulator Rating Calculator
 *
 * Contains rating calculation logic for each condition based on 38 CFR Part 4.
 * These functions analyze user responses and predict ratings with gap analysis.
 *
 * Every level stated here is a level in the bundled 38 CFR Part 4. Degree
 * limits for the knee are read from the rating data at run time; the other
 * tables below are checked against the regulation text by
 * src/__tests__/utils/capSimulatorRules.test.js. When the answers cannot
 * settle a level, a calculator returns predictedRating null and `levels`, the
 * regulation's own list of levels for that code, instead of a guess.
 */

import { getConditionByCode } from "../services/knowledgeQuery";

/**
 * Whether a question is shown for the answers given so far. `showIf` maps an
 * earlier question id to the answer (or list of answers) that shows it.
 */
export function isQuestionShown(question, answers) {
  return Object.entries(question.showIf ?? {}).every(([id, wanted]) =>
    Array.isArray(wanted)
      ? wanted.includes(answers[id])
      : answers[id] === wanted,
  );
}

function newResult() {
  return {
    predictedRating: 0,
    ratingRationale: "",
    gaps: [],
    actionItems: [],
    warnings: [],
  };
}

/** The regulation's levels for a code, highest first, from the rating data. */
function levelsFor(code) {
  const entry = getConditionByCode(code);
  return {
    diagnosticCode: code,
    name: entry.conditionName,
    ratings: Object.entries(entry.ratingCriteria.ratings)
      .map(([percent, text]) => ({ percent: Number(percent), text }))
      .sort((a, b) => b.percent - a.percent),
  };
}

/**
 * Records a level the result states: the code, the percentage, and words copied
 * from that code's text in the regulation. Not shown to the veteran; the tests
 * check every claim against the bundled 38 CFR Part 4.
 */
function claim(result, diagnosticCode, percent, quote) {
  result.claims = [
    ...(result.claims ?? []),
    { diagnosticCode, percent, quote },
  ];
}

function addLevels(result, code) {
  result.levels = [...(result.levels ?? []), levelsFor(code)];
}

/**
 * One line of the result for one diagnostic code: its own name, level and the
 * words that matched. Quotes are recorded as claims for the tests to check.
 */
function addCodeLevel(result, diagnosticCode, percent, text, quotes) {
  result.codeLevels = [
    ...(result.codeLevels ?? []),
    {
      diagnosticCode,
      name: getConditionByCode(diagnosticCode).conditionName,
      percent,
      text,
    },
  ];
  for (const quote of [quotes].flat())
    claim(result, diagnosticCode, percent, quote);
}

/**
 * A single percentage is stated only when exactly one code produced a level and
 * no other code is left unsettled. Otherwise there is no headline number.
 */
const ZERO_LEVEL =
  "No level is reached. A zero percent evaluation is assigned when the requirements for a compensable evaluation are not met (38 CFR § 4.31).";

function setHeadline(result) {
  const lines = result.codeLevels ?? [];
  if (result.levels?.length) result.predictedRating = null;
  else if (lines.length === 0) result.predictedRating = 0;
  else result.predictedRating = lines.length === 1 ? lines[0].percent : null;
}

function codesTail(result, otherUnsettled) {
  const lines = result.codeLevels?.length ?? 0;
  if (lines > 1)
    return ` Your answers reach levels under more than one diagnostic code${otherUnsettled ? ", and leave another code unsettled" : ""}, so no single percentage is shown. Each code's level is listed by code. Whether and how separate ratings combine is the rater's decision (38 CFR §§ 4.14, 4.25).`;
  if (otherUnsettled)
    return " Another code could not be settled from your answers, so no single percentage is shown; its levels are listed below.";
  return "";
}

/** The 38 CFR § 4.71a rows of a degree-limit code: [{ percent, degrees }]. */
function degreeRows(code) {
  return levelsFor(code).ratings.map(({ percent, text }) => ({
    percent,
    degrees: Number(/\d{1,3}(?=°)/.exec(text)[0]),
  }));
}

function percentAtDegrees(code, degrees) {
  return degreeRows(code).find((row) => row.degrees === degrees).percent;
}

/**
 * Calculate Migraine rating based on 38 CFR § 4.124a
 *
 * Rating criteria:
 * - 50%: "With very frequent completely prostrating and prolonged attacks productive of severe economic inadaptability"
 * - 30%: "With characteristic prostrating attacks occurring on an average once a month over last several months"
 * - 10%: "With characteristic prostrating attacks averaging one in 2 months over last several months"
 * - 0%: "With less frequent attacks"
 */
function _migraineNotProstrating(result, q1) {
  if (q1 === "yes_always" || q1 === "yes_sometimes") return null;

  result.predictedRating = 0;
  claim(result, "8100", 0, "less frequent attacks");
  result.ratingRationale =
    'Your answers indicate attacks that do not require stopping activities and lying down. Every compensable migraine level (10%, 30% and 50%) requires "prostrating" attacks.';
  result.gaps.push(
    'Your migraines must be "prostrating" - meaning you must stop all activity and lie down, usually in a dark, quiet room.',
  );
  result.actionItems.push(
    "During the exam, clearly describe that when a migraine hits, you cannot continue working or functioning.",
    'Use the specific word "prostrating" when describing your attacks.',
  );
  return result;
}

function _migraine50Percent(result, q1, q2, q3, q4) {
  // Requires: very frequent + completely prostrating + prolonged + economic inadaptability
  if (!(
    q1 === "yes_always" &&
    q2 === "very_frequent" &&
    q3 === "yes_severe" &&
    (q4 === "days" || q4 === "many_hours")
  ))
    return null;

  result.predictedRating = 50;
  claim(
    result,
    "8100",
    50,
    "very frequent completely prostrating and prolonged attacks productive of severe economic inadaptability",
  );
  result.ratingRationale =
    'Your answers align with the 50% rating criteria: very frequent, completely prostrating, prolonged attacks that are productive of severe economic inadaptability (missing work/losing job opportunities). The regulation does not define "very frequent" or "prolonged"; this simulator reads very frequent as more than once a month and prolonged as lasting 4 hours or more. Those readings are assumptions, not regulation text.';
  result.actionItems.push(
    "Bring sick leave records showing missed work days due to migraines.",
    "Bring a letter from your employer documenting impact on work.",
    "Bring your headache diary showing frequency over the last 6-12 months.",
    "If you have lost jobs due to migraines, document this.",
  );
  return result;
}

function _migraine30Percent(result, q2, q3, q4) {
  // Requires: prostrating + averaging once a month
  if (!(q2 === "monthly" || q2 === "very_frequent")) return null;

  result.predictedRating = 30;
  claim(
    result,
    "8100",
    30,
    "characteristic prostrating attacks occurring on an average once a month over last several months",
  );
  result.ratingRationale =
    "Your answers align with the 30% rating criteria: characteristic prostrating attacks occurring on average once a month or more over the last several months.";

  // Analyze gap to 50%
  result.gaps.push("**Gap to 50% Rating:**");

  if (q3 !== "yes_severe") {
    result.gaps.push(
      '• The 50% rating requires evidence of "severe economic inadaptability" - meaning the attacks prevent you from maintaining employment or cause significant income loss.',
    );
    result.actionItems.push(
      "Document any missed work days, lost wages, or job losses due to migraines.",
      "Bring sick leave records to the exam.",
    );
  }

  if (q4 !== "days" && q4 !== "many_hours") {
    result.gaps.push(
      '• The 50% rating requires "prolonged" attacks. The regulation does not define the term; this simulator reads it as lasting 4 hours or more, which is an assumption.',
    );
    result.actionItems.push(
      "Track how long your prostrating attacks last and write it down.",
    );
  }

  if (q2 !== "very_frequent") {
    result.gaps.push(
      '• The 50% rating requires "very frequent" attacks. The regulation does not define the term; this simulator reads it as more than once a month, which is an assumption.',
    );
    result.actionItems.push(
      "Keep a detailed headache diary showing frequency.",
    );
  }

  result.actionItems.push(
    "Bring a headache diary covering the last 6-12 months.",
    "Mention all associated symptoms: nausea, vomiting, photophobia, phonophobia.",
  );

  return result;
}

function _migraine10Percent(result, q2) {
  // Requires: prostrating + averaging 1 in 2 months
  if (q2 !== "bi_monthly") return null;

  result.predictedRating = 10;
  claim(
    result,
    "8100",
    10,
    "characteristic prostrating attacks averaging one in 2 months over last several months",
  );
  result.ratingRationale =
    "Your answers align with the 10% rating criteria: characteristic prostrating attacks averaging one in 2 months over the last several months.";

  // Analyze gap to 30%
  result.gaps.push(
    "**Gap to 30% Rating:**",
    "• The 30% rating requires prostrating attacks to occur on average once a month (not every 2 months).",
  );
  result.actionItems.push(
    "Keep a detailed headache diary. If your frequency increases to monthly, this would support a 30% rating.",
    "During flare-ups or high-stress periods, document if frequency increases.",
  );

  // Analyze gap to 50%
  result.gaps.push(
    "**Gap to 50% Rating:**",
    "• Would require very frequent attacks (which this simulator reads as more than once a month), economic inadaptability, and prolonged duration (read as 4 hours or more). The regulation does not define those two terms.",
  );

  result.actionItems.push(
    "Bring your headache diary to the exam.",
    "Mention all associated symptoms and severity.",
  );

  return result;
}

function _migraine0PercentFallback(result) {
  result.predictedRating = 0;
  claim(result, "8100", 0, "less frequent attacks");
  result.ratingRationale =
    "Your answers indicate prostrating attacks less frequently than once every 2 months. The minimum compensable rating (10%) requires attacks averaging one in 2 months.";
  result.gaps.push(
    "To qualify for a 10% rating, you need prostrating attacks at least once every 2 months on average.",
  );
  result.actionItems.push(
    "Keep a detailed headache diary for the next 6-12 months to document frequency.",
    "If your condition worsens, file for an increase.",
  );

  return result;
}

export function calculateMigraineRating(answers) {
  const result = newResult();

  const q1 = answers.q1; // Prostrating nature
  const q2 = answers.q2; // Frequency
  const q3 = answers.q3; // Economic inadaptability
  const q4 = answers.q4; // Duration (prolonged)

  return (
    _migraineNotProstrating(result, q1) ||
    _migraine50Percent(result, q1, q2, q3, q4) ||
    _migraine30Percent(result, q2, q3, q4) ||
    _migraine10Percent(result, q2) ||
    _migraine0PercentFallback(result)
  );
}

/**
 * Calculate PTSD rating based on 38 CFR § 4.130 (General Rating Formula for
 * Mental Disorders), by the level of occupational and social impairment:
 * - 100%: Total occupational and social impairment
 * - 70%: Deficiencies in most areas
 * - 50%: Reduced reliability and productivity
 * - 30%: Occasional decrease in work efficiency and intermittent periods of
 *   inability to perform occupational tasks
 * - 10%: Mild or transient symptoms, or symptoms controlled by continuous
 *   medication
 * - 0%: Diagnosed, but no interference with functioning and no continuous
 *   medication
 */
// The levels of the General Rating Formula that each answer about occupational
// (q2) and social (q3) impairment quotes. The level comes from these answers
// alone; the symptom answers (q1, q4) can only show that those answers and the
// symptoms disagree, which leaves the level unsettled.
const PTSD_WORK_LEVEL = {
  severe: 70,
  reduced_reliability: 50,
  intermittent: 30,
  occasional: 10,
  none: 0,
};
const PTSD_SOCIAL_LEVEL = {
  total: 70,
  severe: 50,
  moderate: 30,
  mild: 10,
  none: 0,
};

const PTSD_STEPS = [0, 10, 30, 50, 70];

function _ptsdImpairment(answers) {
  const work = PTSD_WORK_LEVEL[answers.q2] ?? 0;
  const social = PTSD_SOCIAL_LEVEL[answers.q3] ?? 0;
  if (answers.q2 === "severe" && answers.q3 === "total")
    return { percent: 100, medicated: false, source: "work and relationships" };
  const percent = Math.max(work, social);
  if (Math.abs(PTSD_STEPS.indexOf(work) - PTSD_STEPS.indexOf(social)) > 1)
    return { percent, split: { work, social } };
  if (percent === 0 && answers.medication === "continuous")
    return { percent: 10, medicated: true, source: "continuous medication" };
  let source = "work and relationships";
  if (work > social) source = "work";
  else if (social > work) source = "relationships";
  return { percent, medicated: false, source };
}

const PTSD_SOURCE_NOTE = {
  work: "Your answer about work sets this level.",
  relationships: "Your answer about relationships sets this level.",
  "work and relationships":
    "Your answers about work and relationships set this level.",
  "continuous medication":
    "Your answer about continuous medication sets this level.",
};

/** The level the symptom answers are listed at, and which answers they are. */
function _ptsdSymptomFloor(answers) {
  const found = [];
  if (answers.q1 === "near_continuous")
    found.push([70, "near-continuous symptoms"]);
  if (answers.q1 === "weekly")
    found.push([50, "symptoms, such as panic attacks, more than once a week"]);
  if (answers.q4 === "yes_frequent" || answers.q4 === "yes_occasional")
    found.push([70, "suicidal ideation"]);
  const percent = Math.max(0, ...found.map(([p]) => p));
  return {
    percent,
    reasons: found.filter(([p]) => p === percent).map(([, why]) => why),
  };
}

function _addSuicidalIdeationWarning(result, q4) {
  if (q4 !== "yes_frequent" && q4 !== "yes_occasional") return;

  result.warnings.push(
    '⚠️ CRITICAL: You indicated suicidal thoughts. "Suicidal ideation" is listed among the symptoms of the 70% level; the 100% level lists "persistent danger of hurting self or others." The level VA assigns depends on your overall occupational and social impairment, not on one symptom. You MUST mention this to the examiner.',
  );
  result.actionItems.push(
    "Tell the examiner about suicidal thoughts - frequency, triggers, whether you have a plan.",
    "If you are in crisis, call 988 (Suicide & Crisis Lifeline) immediately.",
  );
}

function _applyPtsd70Or100(result, percent, answers) {
  const { q2, q3 } = answers;
  if (percent === 100) {
    result.predictedRating = 100;
    claim(result, "9411", 100, "Total occupational and social impairment");
    result.ratingRationale =
      "Your answers indicate total occupational and social impairment - inability to work and maintain any relationships. This aligns with a 100% rating.";
    result.actionItems.push(
      "Document inability to maintain employment.",
      "Bring statements from family/friends about social impairment.",
      "Mention any hospitalizations or crisis interventions.",
    );
    return;
  }

  result.predictedRating = 70;
  claim(result, "9411", 70, "deficiencies in most areas");
  result.ratingRationale =
    "Your answers indicate occupational and social impairment with deficiencies in most areas. This aligns with a 70% rating. Symptoms listed at this level include suicidal ideation, near-continuous panic or depression, neglect of personal appearance and hygiene, and inability to establish and maintain effective relationships.";

  result.gaps.push(
    "**Gap to 100% Rating:**",
    "• The 100% rating requires TOTAL occupational and social impairment - complete inability to work and maintain any relationships.",
    "• Symptoms listed at 100% include gross impairment in thought processes or communication, persistent delusions or hallucinations, grossly inappropriate behavior, and persistent danger of hurting self or others. Suicidal ideation by itself is a 70% symptom.",
  );
  if (q2 !== "severe") {
    result.gaps.push(
      "• You would need to demonstrate complete inability to maintain employment.",
    );
  }
  if (q3 !== "total") {
    result.gaps.push(
      "• You would need to demonstrate complete social isolation and inability to maintain any relationships.",
    );
  }
}

function _applyPtsd50(result) {
  result.predictedRating = 50;
  claim(result, "9411", 50, "reduced reliability and productivity");
  result.ratingRationale =
    "Your answers indicate occupational and social impairment with reduced reliability and productivity. This aligns with a 50% rating. This means you work but miss days, have poor performance, or struggle significantly with relationships.";

  result.gaps.push(
    "**Gap to 70% Rating:**",
    '• The 70% rating requires "deficiencies in most areas" - near-continuous symptoms affecting work, relationships, self-care, judgment, thinking, and mood.',
    "• Specific symptoms for 70% include: suicidal ideation, obsessional rituals interfering with routine, speech abnormalities, neglect of personal hygiene, inability to maintain relationships.",
  );

  result.actionItems.push(
    "Document missed work days, poor performance reviews, or disciplinary actions.",
    "Bring buddy statements from coworkers, family, or friends.",
    "Mention any ER visits, hospitalizations, or crisis hotline calls.",
  );
}

function _applyPtsd30(result) {
  result.predictedRating = 30;
  claim(
    result,
    "9411",
    30,
    "occasional decrease in work efficiency and intermittent periods of inability to perform occupational tasks",
  );
  result.ratingRationale =
    "Your answers indicate occupational and social impairment with occasional decrease in work efficiency and intermittent periods of inability to perform occupational tasks. This aligns with a 30% rating.";

  result.gaps.push(
    "**Gap to 50% Rating:**",
    '• The 50% rating requires "reduced reliability and productivity" - meaning you frequently miss work, have poor performance, or have difficulty maintaining employment.',
    "• Specific symptoms for 50% include: flattened affect, panic attacks more than once a week, difficulty understanding complex commands, impairment of short/long-term memory, impaired judgment, disturbances of motivation and mood. At 30%, panic attacks are weekly or less often.",
  );

  result.actionItems.push(
    "Keep a symptom diary documenting frequency and severity.",
    "If you miss work or have reduced productivity, document this.",
    "Mention all symptoms: nightmares, flashbacks, hypervigilance, avoidance, panic attacks.",
  );
}

function _applyPtsd10(result, medicated) {
  result.predictedRating = 10;
  claim(
    result,
    "9411",
    10,
    medicated
      ? "controlled by continuous medication"
      : "mild or transient symptoms",
  );
  result.ratingRationale = medicated
    ? "Your answers indicate symptoms controlled by continuous medication. This aligns with a 10% rating: occupational and social impairment due to mild or transient symptoms which decrease work efficiency only during periods of significant stress, or symptoms controlled by continuous medication."
    : "Your answers indicate occupational and social impairment due to mild or transient symptoms which decrease work efficiency and ability to perform occupational tasks only during periods of significant stress. This aligns with a 10% rating.";

  result.gaps.push(
    "**Gap to 30% Rating:**",
    '• The 30% rating requires "occasional decrease in work efficiency and intermittent periods of inability to perform occupational tasks."',
    "• This means symptoms decrease your work efficiency outside periods of significant stress, not only during them.",
  );

  result.actionItems.push(
    "Be completely honest about symptom severity - do not minimize.",
    "Describe your worst days, not your best days.",
    'Mention all PTSD symptoms, even if you think they are "normal."',
  );
}

function _applyPtsd0(result) {
  result.predictedRating = 0;
  claim(result, "9411", 0, "formally diagnosed");
  result.ratingRationale =
    "Your answers indicate a diagnosed condition whose symptoms do not interfere with occupational and social functioning and do not require continuous medication. This aligns with a 0% (non-compensable) rating.";
  result.gaps.push(
    "To qualify for a compensable rating (10% or higher), symptoms must cause occupational or social impairment, or be controlled by continuous medication.",
  );
  result.actionItems.push(
    "If your symptoms worsen, document this and file for an increase.",
  );
}

function _applyPtsdLevel(result, impairment, answers) {
  const { percent, medicated } = impairment;
  if (percent >= 70) _applyPtsd70Or100(result, percent, answers);
  else if (percent === 50) _applyPtsd50(result);
  else if (percent === 30) _applyPtsd30(result);
  else if (percent === 10) _applyPtsd10(result, medicated);
  else _applyPtsd0(result);
  result.ratingRationale = `${PTSD_SOURCE_NOTE[impairment.source]} ${result.ratingRationale}`;
}

function _applyPtsdSplit(result, { work, social }) {
  result.predictedRating = null;
  result.ratingRationale = `Your answers do not settle one level. Your answer about work describes the ${work}% level and your answer about relationships the ${social}% level of the General Rating Formula for Mental Disorders (38 CFR § 4.130). Those are more than one level apart, so your answers point to different levels, and the regulation's levels are listed below instead of a guess.`;
  addLevels(result, "9411");
  result.gaps.push(
    "• Describe to the examiner how your symptoms affect your work and your relationships on your worst days, so the two answers can be compared.",
  );
}

function _applyPtsdDisagreement(result, impairment, floor) {
  result.predictedRating = null;
  result.ratingRationale = `Your answers do not settle one level. Your symptom answers (${floor.reasons.join("; ")}) are listed at the ${floor.percent}% level of the General Rating Formula for Mental Disorders (38 CFR § 4.130), while your answers about work and relationships describe ${impairment.percent}%. VA assigns the level that best fits your overall occupational and social impairment, so the regulation's levels are listed below instead of a guess.`;
  addLevels(result, "9411");
  result.gaps.push(
    "• Describe to the examiner how your symptoms affect your work and your relationships on your worst days, so your answers about impairment and about symptoms can be compared.",
  );
}

export function calculatePTSDRating(answers) {
  const result = newResult();

  const impairment = _ptsdImpairment(answers);
  const floor = _ptsdSymptomFloor(answers);

  _addSuicidalIdeationWarning(result, answers.q4);
  if (impairment.split) _applyPtsdSplit(result, impairment.split);
  else if (floor.percent > impairment.percent)
    _applyPtsdDisagreement(result, impairment, floor);
  else _applyPtsdLevel(result, impairment, answers);

  // General action items for all PTSD claims
  result.actionItems.push(
    "Bring buddy statements from people who witness your symptoms.",
    "Bring treatment records showing frequency of therapy/psychiatry visits.",
    "Mention all medications and side effects.",
    "Describe how PTSD affects sleep, relationships, work, and daily life.",
  );

  return result;
}

/**
 * Calculate spine rating based on 38 CFR § 4.71a, the General Rating Formula
 * for Diseases and Injuries of the Spine (DC 5235 to 5243). The formula rates
 * the highest level any criterion reaches. The neck (cervical) and the
 * thoracolumbar spine are rated separately (Note 6), so one run covers one.
 *
 * Each criterion quotes the regulation; the test file checks every quote
 * against the bundled text. An answer of `unknown` for combined motion is
 * settled only when no value of it could change the level.
 */
export const SPINE_CRITERIA = {
  lumbar: {
    flexion: {
      "30_or_less": [
        40,
        "forward flexion of the thoracolumbar spine 30 degrees or less",
      ],
      "30_to_60": [
        20,
        "forward flexion of the thoracolumbar spine greater than 30 degrees but not greater than 60 degrees",
      ],
      "60_to_85": [
        10,
        "forward flexion of the thoracolumbar spine greater than 60 degrees but not greater than 85 degrees",
      ],
    },
    combined: {
      "120_or_less": [
        20,
        "the combined range of motion of the thoracolumbar spine not greater than 120 degrees",
      ],
      "121_to_235": [
        10,
        "combined range of motion of the thoracolumbar spine greater than 120 degrees but not greater than 235 degrees",
      ],
    },
    ankylosis: {
      favorable: [40, "favorable ankylosis of the entire thoracolumbar spine"],
      unfavorable: [
        50,
        "unfavorable ankylosis of the entire thoracolumbar spine",
      ],
      entire_spine: [100, "unfavorable ankylosis of the entire spine"],
    },
  },
  neck: {
    flexion: {
      "15_or_less": [
        30,
        "forward flexion of the cervical spine 15 degrees or less",
      ],
      "15_to_30": [
        20,
        "forward flexion of the cervical spine greater than 15 degrees but not greater than 30 degrees",
      ],
      "30_to_40": [
        10,
        "forward flexion of the cervical spine greater than 30 degrees but not greater than 40 degrees",
      ],
    },
    combined: {
      "170_or_less": [
        20,
        "the combined range of motion of the cervical spine not greater than 170 degrees",
      ],
      "171_to_335": [
        10,
        "combined range of motion of the cervical spine greater than 170 degrees but not greater than 335 degrees",
      ],
    },
    ankylosis: {
      favorable: [30, "favorable ankylosis of the entire cervical spine"],
      unfavorable: [40, "unfavorable ankylosis of the entire cervical spine"],
      entire_spine: [100, "unfavorable ankylosis of the entire spine"],
    },
  },
  spasm: {
    abnormal_gait_or_contour: [
      20,
      "muscle spasm or guarding severe enough to result in an abnormal gait or abnormal spinal contour",
    ],
    spasm_only: [
      10,
      "muscle spasm, guarding, or localized tenderness not resulting in abnormal gait or abnormal spinal contour",
    ],
  },
  fracture: [
    10,
    "vertebral body fracture with loss of 50 percent or more of the height",
  ],
};

const SPINE_NAME =
  "General Rating Formula for Diseases and Injuries of the Spine";

const EPISODE_PERCENT = {
  episodes_1_to_2: 10,
  yes_some_episodes: 20,
  episodes_4_to_6: 40,
  yes_frequent_episodes: 60,
};

// 38 CFR § 4.71a, the instruction under DC 5243 (XML line 3342).
const IVDS_EITHER_FORMULA =
  "Evaluate intervertebral disc syndrome (preoperatively or postoperatively) either under the General Rating Formula for Diseases and Injuries of the Spine or under the Formula for Rating Intervertebral Disc Syndrome Based on Incapacitating Episodes, whichever method results in the higher evaluation when all disabilities are combined under § 4.25.";
const IVDS_ASSIGNMENT =
  "Assign this diagnostic code only when there is disc herniation with compression and/or irritation of the adjacent nerve root";
// Note 6 (XML line 3300).
const NOTE_6 =
  "Separately evaluate disability of the thoracolumbar and cervical spine segments, except when there is unfavorable ankylosis of both segments, which will be rated as a single disability.";

// The regulation names the degrees of paralysis but does not define them, so
// each answer is the simulator's own reading of one.
const NERVE_DEGREES = {
  yes_mild: ["mild", 10],
  yes_moderate: ["moderate", 20],
  yes_severe: ["moderately severe", 40],
  yes_severe_atrophy: ["severe, with marked muscular atrophy", 60],
};

function _spineKeys(segment) {
  return segment === "neck"
    ? {
        flexion: "neck_flexion",
        combined: "combined_neck",
        ankylosis: "ankylosis_neck",
      }
    : {
        flexion: "q1",
        combined: "combined_lumbar",
        ankylosis: "ankylosis_lumbar",
      };
}

function _spineCriteriaReached(segment, answers) {
  const table = SPINE_CRITERIA[segment];
  const keys = _spineKeys(segment);
  return [
    table.flexion[answers[keys.flexion]],
    table.combined[answers[keys.combined]],
    table.ankylosis[answers[keys.ankylosis]],
    SPINE_CRITERIA.spasm[answers.spasm],
  ].filter(Boolean);
}

function _spineNextLevel(segment, current) {
  const table = SPINE_CRITERIA[segment];
  const all = [
    ...Object.values(table.flexion),
    ...Object.values(table.combined),
    ...Object.values(table.ankylosis),
    ...Object.values(SPINE_CRITERIA.spasm),
    SPINE_CRITERIA.fracture,
  ];
  const higher = all.filter(([percent]) => percent > current);
  if (!higher.length) return null;
  const next = Math.min(...higher.map(([percent]) => percent));
  return {
    percent: next,
    criteria: [
      ...new Set(
        all.filter(([percent]) => percent === next).map(([, text]) => text),
      ),
    ],
  };
}

function _spineGaps(result, segment, percent) {
  const next = _spineNextLevel(segment, percent);
  if (!next) return;
  result.gaps.push(
    `**Gap to ${next.percent}% Rating:**`,
    `• ${next.percent}% needs one of: ${next.criteria.join("; or ")}.`,
  );
  if (percent === 0) {
    result.gaps.push(
      `• Pain alone is not one of the formula's criteria: it applies "with or without symptoms such as pain." Painful motion is also addressed in 38 CFR § 4.59, so tell the examiner exactly where your motion becomes painful.`,
    );
  }
}

function _spineLevel(segment, answers, unknownCombinedAs) {
  const reached = _spineCriteriaReached(segment, answers);
  if (answers[_spineKeys(segment).combined] === "unknown")
    reached.push([unknownCombinedAs, ""]);
  const percent = Math.max(0, ...reached.map(([p]) => p));
  return {
    percent,
    why: reached.filter(([p, text]) => p === percent && text).map(([, t]) => t),
  };
}

const EPISODE_QUOTE = {
  10: "at least one week but less than 2 weeks",
  20: "at least 2 weeks but less than 4 weeks",
  40: "at least 4 weeks but less than 6 weeks",
  60: "at least 6 weeks",
};

const SPINE_CODES_NOTE =
  "The Formula for Rating Intervertebral Disc Syndrome Based on Incapacitating Episodes (DC 5243) and the General Rating Formula are two methods for the same disability.";

/** The spine formula settled at one level: states it, with a line by code. */
function _spineFormulaLine(result, part, best) {
  if (best.percent > 0) {
    addCodeLevel(
      result,
      "5237",
      best.percent,
      best.why.join("; or "),
      best.why,
    );
  } else {
    addCodeLevel(result, "5237", 0, ZERO_LEVEL, []);
  }
  return best.percent === 0
    ? `Your answers for your ${part} do not meet any level of the ${SPINE_NAME} (38 CFR § 4.71a). The formula applies "with or without symptoms such as pain," and its lowest level, 10%, needs one of the findings listed under the gap below. A zero percent evaluation is assigned when the requirements for a compensable evaluation are not met (38 CFR § 4.31).`
    : `Your answers for your ${part} reach ${best.percent}% under the ${SPINE_NAME} (38 CFR § 4.71a): ${best.why.join("; or ")}.`;
}

const SPINE_COMBINED_GAP =
  "• Ask the examiner for the measured combined range of motion (forward flexion, extension, left and right lateral flexion, and left and right rotation, added together) and rerun the simulator.";

function _spineUnsettled(result, part, low, high, withEpisodes) {
  addLevels(result, "5237");
  if (withEpisodes) addLevels(result, "5243");
  result.gaps.push(SPINE_COMBINED_GAP);
  return `Your answers for your ${part} do not settle one level, because your combined range of motion could place you anywhere from ${low}% to ${high}% under the ${SPINE_NAME} (38 CFR § 4.71a). The regulation's levels are listed below instead of a guess.`;
}

function _spineEpisodesNotDiagnosed(result, part, best, episodes) {
  addLevels(result, "5237");
  addLevels(result, "5243");
  result.gaps.push(
    "• Ask your doctor whether your records show disc herniation with compression and/or irritation of the adjacent nerve root. If they do, answer yes to the disc question and rerun the simulator.",
  );
  return `Your answers for your ${part} reach ${best.percent}% under the ${SPINE_NAME} (38 CFR § 4.71a), but your episodes answer matches ${episodes}% under the Formula for Rating Intervertebral Disc Syndrome Based on Incapacitating Episodes (DC 5243). DC 5243: "${IVDS_ASSIGNMENT}." You answered not sure to that diagnosis, so your answers do not settle one level. The regulation's levels for both are listed below instead of a guess.`;
}

function _spineBothMethods(result, part, best, worst, episodes) {
  const rationale = [];
  if (best.percent === worst.percent) {
    _spineFormulaLine(result, part, best);
    rationale.push(
      `the ${SPINE_NAME} gives ${best.percent}% on your answers for your ${part}`,
    );
  } else {
    result.levels = [...(result.levels ?? []), levelsFor("5237")];
    result.gaps.push(SPINE_COMBINED_GAP);
    rationale.push(
      `the ${SPINE_NAME} could give anywhere from ${worst.percent}% to ${best.percent}% on your answers for your ${part}`,
    );
  }
  addCodeLevel(
    result,
    "5243",
    episodes,
    `Incapacitating episodes totaling ${EPISODE_QUOTE[episodes]}`,
    EPISODE_QUOTE[episodes],
  );
  rationale.push(
    `the episodes formula (DC 5243) gives ${episodes}% on your episodes answer`,
  );
  return `Your disc diagnosis lets VA use either method: ${rationale.join(" and ")}. Which one results in the higher evaluation is decided "when all disabilities are combined under § 4.25", and your nerve symptoms are rated separately and are part of that combination, so this simulator does not say which method applies. That comparison is the rater's.`;
}

function _spineWithDiagnosis(result, part, best, worst, episodes) {
  const low = Math.max(worst.percent, episodes);
  const high = Math.max(best.percent, episodes);
  if (low !== high) return _spineUnsettled(result, part, low, high, true);
  if (
    episodes > best.percent ||
    (episodes === high && best.percent !== worst.percent)
  ) {
    addCodeLevel(
      result,
      "5243",
      episodes,
      `Incapacitating episodes totaling ${EPISODE_QUOTE[episodes]}`,
      EPISODE_QUOTE[episodes],
    );
    return `Your disc diagnosis lets VA use either method, and the higher one applies. Your episodes answer matches ${episodes}% under the Formula for Rating Intervertebral Disc Syndrome Based on Incapacitating Episodes (DC 5243), which is higher than the ${SPINE_NAME} gives on your answers for your ${part}. ${SPINE_CODES_NOTE}`;
  }
  return _spineFormulaLine(result, part, best);
}

function _spineSettle(result, part, segment, answers) {
  const best = _spineLevel(segment, answers, 20);
  const worst = _spineLevel(segment, answers, 0);
  const episodes = EPISODE_PERCENT[answers.q2] ?? 0;
  const nerve =
    segment === "neck"
      ? answers.q3_arm === "yes"
      : Boolean(NERVE_DEGREES[answers.q3]);
  if (answers.ivds === "yes" && episodes > 0 && nerve)
    return _spineBothMethods(result, part, best, worst, episodes);
  if (answers.ivds === "yes" && episodes > 0)
    return _spineWithDiagnosis(result, part, best, worst, episodes);
  if (episodes > best.percent && answers.ivds !== "no")
    return _spineEpisodesNotDiagnosed(result, part, best, episodes);
  if (best.percent !== worst.percent)
    return _spineUnsettled(result, part, worst.percent, best.percent, false);
  const rationale = _spineFormulaLine(result, part, best);
  _spineGaps(result, segment, best.percent);
  return rationale;
}

function _spineEpisodesWarning(result, answers, segment) {
  const episodes = EPISODE_PERCENT[answers.q2];
  if (answers.ivds === "yes") {
    const matched = episodes
      ? ` Your episodes answer matches ${episodes}% under the episodes formula.`
      : "";
    result.warnings.push(
      `⚠️ IMPORTANT: DC 5243 (intervertebral disc syndrome) instruction: "${IVDS_EITHER_FORMULA}"${matched}`,
    );
    return;
  }
  if (!episodes) return;
  if (answers.ivds === "no") {
    const formula = _spineLevel(segment, answers, 20).percent;
    const higher =
      episodes > formula
        ? `the episodes formula could give a higher level than the ${formula}% the General Rating Formula gives on your answers`
        : "the episodes formula would be compared with the General Rating Formula, and the higher method would apply";
    result.warnings.push(
      `ℹ️ Your episodes answer matches ${episodes}% under the Formula for Rating Intervertebral Disc Syndrome Based on Incapacitating Episodes (DC 5243), but you answered that you have no diagnosis of disc herniation with compression and/or irritation of the adjacent nerve root, so DC 5243 does not apply and your level is the General Rating Formula's. If a doctor diagnoses intervertebral disc syndrome, ${higher}.`,
    );
    return;
  }
  result.warnings.push(
    `⚠️ IMPORTANT: Your episodes answer matches ${episodes}% under the Formula for Rating Intervertebral Disc Syndrome Based on Incapacitating Episodes, but DC 5243 is assigned only when there is disc herniation with compression and/or irritation of the adjacent nerve root. You answered not sure to that diagnosis.`,
  );
}

function _spineNerveLine(result, q3) {
  const degree = NERVE_DEGREES[q3];
  if (!degree) return;
  const [name, percent] = degree;
  const level = `Incomplete: ${name[0].toUpperCase()}${name.slice(1)}`;
  addCodeLevel(result, "8520", percent, level, level);
  result.warnings.push(
    `⚠️ IMPORTANT: Nerve symptoms in the leg are rated separately from the spine, under the nerve code. For the sciatic nerve (DC 8520), incomplete paralysis rated ${name} is ${percent}%. The regulation does not define mild, moderate, moderately severe or severe; this simulator reads your answer as ${name}, which is an assumption, and the examiner and the rater decide the degree. When the involvement is wholly sensory, the rating should be for the mild, or at most, the moderate degree.`,
  );
  result.actionItems.push(
    "Bring EMG/NCS (nerve conduction study) results if available.",
    "Describe the nerve symptoms: where the pain radiates, numbness, tingling, weakness.",
    "If you have weakness, muscle wasting or loss of reflexes, make sure the examiner tests this.",
  );
}

// Radicular groups named for the cervical roots (XML lines 12504-12651).
const ARM_NERVE_CODES = ["8510", "8511", "8512", "8513"];

function _spineArmLevels(result, q3Arm) {
  if (q3Arm !== "yes") return false;
  for (const code of ARM_NERVE_CODES) addLevels(result, code);
  result.warnings.push(
    "⚠️ IMPORTANT: Nerve symptoms that spread from the neck into the arm are rated under the upper-extremity nerve codes of 38 CFR § 4.124a, separately from the spine: the radicular groups (DC 8510 to 8513, named for the cervical nerve roots) or a single peripheral nerve. Which code applies depends on which nerve group is affected and on whether it is your major (dominant) or minor arm, and your answers do not settle either, so the radicular-group levels are listed below instead of a guess. When the involvement is wholly sensory, the rating should be for the mild, or at most, the moderate degree.",
  );
  result.actionItems.push(
    "Bring EMG/NCS (nerve conduction study) results if available.",
    "Tell the examiner which arm is your dominant arm, and describe where the pain, numbness or weakness is: shoulder, upper arm, forearm, or hand.",
  );
  return true;
}

function _spineGaitCheck(result, q4) {
  if (q4 !== "wheelchair" && q4 !== "cane_walker") return;

  result.warnings.push(
    "⚠️ IMPORTANT: You use assistive devices. This indicates significant functional impairment that should be documented in the exam.",
  );
  result.actionItems.push(
    "Bring the assistive device to the exam.",
    "Explain why you need it (instability, pain, weakness).",
  );
}

function _spineSegmentNote(result, answers) {
  if (
    answers.ankylosis_lumbar === "entire_spine" ||
    answers.ankylosis_neck === "entire_spine"
  ) {
    result.warnings.push(
      `ℹ️ You answered that the entire spine is unfavorably fixed. Note 6: "${NOTE_6}" Unfavorable ankylosis of both segments is one disability, so do not run the simulator again for the other part.`,
    );
    return;
  }
  result.warnings.push(
    `ℹ️ Note 6: "${NOTE_6}" Run the simulator once for each part that is service-connected, unless both are unfavorably fixed.`,
  );
}

export function calculateBackPainRating(answers) {
  const result = newResult();
  result.codeLevels = [];
  const segment = answers.segment === "neck" ? "neck" : "lumbar";
  const part =
    segment === "neck"
      ? "neck (cervical spine)"
      : "low back (thoracolumbar spine)";

  const spine = _spineSettle(result, part, segment, answers);
  _spineEpisodesWarning(result, answers, segment);
  let armUnsettled = false;
  if (segment === "neck")
    armUnsettled = _spineArmLevels(result, answers.q3_arm);
  else _spineNerveLine(result, answers.q3);
  _spineGaitCheck(result, answers.q4);
  _spineSegmentNote(result, answers);

  setHeadline(result);
  result.ratingRationale = `${spine}${codesTail(result, armUnsettled)}`;

  // General action items
  result.actionItems.push(
    "Bring all imaging reports (MRI, CT, X-ray) to the exam.",
    "Bring a list of all treatments tried: physical therapy, injections, surgery, medications.",
    "The examiner rounds each range of motion measurement to the nearest five degrees (Note 4). Stop at the point where pain stops you; do not push through it.",
    "Describe morning stiffness - how long until you can move normally.",
    'If today is a "good day," tell the examiner this and describe your typical bad days.',
    "Mention any work modifications (unable to lift, stand, sit for long periods).",
  );

  return result;
}

/**
 * Calculate Tinnitus rating based on 38 CFR § 4.87 (DC 6260, "Tinnitus,
 * recurrent": 10%). The regulation sets no frequency that makes tinnitus
 * recurrent, so "only occasionally" cannot be settled from the answers, and
 * Note 3 keeps objective tinnitus out of this code.
 */
export function calculateTinnitusRating(answers) {
  const result = newResult();

  const q1 = answers.q1;

  if (
    q1 === "yes_constant" ||
    q1 === "yes_frequent" ||
    q1 === "yes_recurrent"
  ) {
    result.predictedRating = 10;
    claim(result, "6260", 10, "Tinnitus, recurrent");
    result.ratingRationale =
      "Recurrent tinnitus is rated at a flat 10% under 38 CFR § 4.87, Diagnostic Code 6260. It is the only level for tinnitus, and only a single evaluation is assigned whether the sound is perceived in one ear, both ears, or in the head.";

    result.actionItems.push(
      "Your own description of ringing in the ears is competent evidence (Charles v. Principi, 16 Vet. App. 370 (2002)).",
      "Describe how tinnitus affects you: sleep problems, concentration difficulties, need for white noise.",
      "If you also have hearing loss, that is rated separately under DC 6100 (hearing impairment). A separate tinnitus evaluation may be combined with it, except when the tinnitus supports the hearing evaluation.",
    );

    result.warnings.push(
      "ℹ️ NOTE: Tinnitus has only one rating level (10%). You cannot get a higher rating for more severe tinnitus.",
      "ℹ️ However, if tinnitus is caused by or causes mental health issues (anxiety, depression, sleep disorders), those can be claimed separately.",
    );
  } else if (q1 === "objective") {
    result.predictedRating = null;
    result.ratingRationale =
      'DC 6260 does not rate objective tinnitus. Note 3 says: "Do not evaluate objective tinnitus (in which the sound is audible to other people and has a definable cause that may or may not be pathologic) under this diagnostic code, but evaluate it as part of any underlying condition causing it." The only level DC 6260 lists is shown below for comparison.';
    addLevels(result, "6260");
    result.actionItems.push(
      "Ask the examiner or your doctor what is causing the sound, and have the cause written in your records.",
    );
  } else if (q1 === "occasional") {
    result.predictedRating = null;
    result.ratingRationale =
      'Your answers do not settle a level. DC 6260 lists one level, 10% for "Tinnitus, recurrent," and the regulation does not say how often tinnitus must occur to be recurrent. The regulation\'s level is listed below instead of a guess.';
    addLevels(result, "6260");
    result.actionItems.push(
      "Describe to the examiner how often your tinnitus occurs, how long each episode lasts, and whether it keeps coming back.",
      "Keep a short log of when it occurs, so the examiner can judge whether it is recurrent.",
    );
  } else {
    result.predictedRating = null;
    result.ratingRationale =
      'You answered that you do not have tinnitus, so DC 6260 has nothing to rate. Its only level is 10% for "Tinnitus, recurrent."';
    addLevels(result, "6260");
  }

  return result;
}

/**
 * Calculate Knee rating based on 38 CFR § 4.71a. Each code the answers reach is
 * its own line: flexion (DC 5260) and extension (DC 5261), which VAOPGCPREC
 * 9-2004 allows to be rated separately for the same joint, instability
 * (DC 5257) and locking with pain and effusion (DC 5258). Degree limits are
 * read from the rating data at run time. The calculator does not choose between
 * the lines or add them: how separate ratings combine is the rater's decision.
 */
const FLEXION_LIMIT = {
  "15_or_less": 15,
  "16_to_30": 30,
  "31_to_45": 45,
  "46_to_60": 60,
};
const EXTENSION_LIMIT = {
  "45_or_more": 45,
  "30_to_44": 30,
  "20_to_29": 20,
  "15_to_19": 15,
  "10_to_14": 10,
  under_10: 5,
};

const PRECEDENT_9_2004 =
  "VAOPGCPREC 9-2004 (69 Fed. Reg., Oct. 6, 2004, https://www.govinfo.gov/content/pkg/FR-2004-10-06/html/04-22436.htm)";

// 38 CFR § 4.59 (XML line 1305), as written.
const PAINFUL_MOTION_QUOTE =
  "The intent of the schedule is to recognize painful motion with joint or periarticular pathology as productive of disability. It is the intention to recognize actually painful, unstable, or malaligned joints, due to healed injury, as entitled to at least the minimum compensable rating for the joint.";

function _kneeMotion(code, limits, answer, word) {
  const degrees = limits[answer];
  const percent = degrees === undefined ? 0 : percentAtDegrees(code, degrees);
  const next = degreeRows(code)
    .filter((row) => row.percent > percent)
    .sort((a, b) => a.percent - b.percent)[0];
  return { percent, next, word, code, degrees };
}

function _kneeMotionLines(result, motion) {
  const { percent, next, word, code, degrees } = motion;
  const name = `${word[0].toUpperCase()}${word.slice(1)}`;
  if (degrees !== undefined && percent > 0)
    addCodeLevel(
      result,
      code,
      percent,
      `${name} limited to ${degrees} degrees`,
      `${name} limited to ${degrees}°`,
    );
  if (!next) return;
  result.gaps.push(
    `**Gap to ${next.percent}% Rating (${word}, DC ${code}):**`,
    `• ${next.percent}% needs ${word} limited to ${next.degrees} degrees.`,
  );
}

const NO_PRESCRIPTION =
  "without a prescription from a medical provider for an assistive device";
const LIGAMENT_BRACE_OR_DEVICE =
  "a medical provider prescribes a brace and/or assistive device";
const LIGAMENT_UNREPAIRED_ONE =
  "a medical provider prescribes either an assistive device";
const LIGAMENT_UNREPAIRED_BOTH =
  "a medical provider prescribes both an assistive device";
const PATELLAR_ONE =
  "recurrent instability after surgical repair that requires a prescription by a medical provider for one of the following: A brace, cane, or walker";
const PATELLAR_BOTH =
  "recurrent instability after surgical repair that requires a prescription by a medical provider for a brace and either a cane or a walker";

// DC 5257 level by prescription (q2) and cause (q_cause): [percent, why, quote].
const INSTABILITY_LEVELS = {
  one_prescribed: {
    ligament_repaired: [
      20,
      "a sprain, incomplete tear, or repaired complete tear, with a brace and/or assistive device prescribed",
      LIGAMENT_BRACE_OR_DEVICE,
    ],
    ligament_unrepaired: [
      20,
      "an unrepaired or failed-repair complete ligament tear, with an assistive device or bracing prescribed",
      LIGAMENT_UNREPAIRED_ONE,
    ],
    patellar_repaired: [
      20,
      "patellar instability after surgical repair, with a brace, cane, or walker prescribed",
      PATELLAR_ONE,
    ],
  },
  both_prescribed: {
    ligament_repaired: [
      20,
      "a sprain, incomplete tear, or repaired complete tear, with a brace and/or assistive device prescribed",
      LIGAMENT_BRACE_OR_DEVICE,
    ],
    ligament_unrepaired: [
      30,
      "an unrepaired or failed-repair complete ligament tear, with both an assistive device and bracing prescribed",
      LIGAMENT_UNREPAIRED_BOTH,
    ],
    patellar_repaired: [
      30,
      "patellar instability after surgical repair, with a brace and either a cane or a walker prescribed",
      PATELLAR_BOTH,
    ],
  },
};

/** The DC 5257 level the answers settle, `{ percent: null }` if none, or null. */
function _kneeInstability(q2, cause) {
  if (q2 === "none_prescribed")
    return {
      percent: 10,
      why: "persistent instability without a prescription from a medical provider for a brace or assistive device",
      quote: NO_PRESCRIPTION,
    };
  if (q2 !== "one_prescribed" && q2 !== "both_prescribed") return null;
  const level = INSTABILITY_LEVELS[q2][cause];
  if (!level) return { percent: null };
  const [percent, why, quote] = level;
  return { percent, why, quote };
}

function _kneeInstabilityLines(result, instability) {
  if (!instability) return false;
  if (instability.percent === null) {
    result.warnings.push(
      "⚠️ IMPORTANT: Instability (DC 5257): your answers do not settle one level, so none is guessed. DC 5257 lists 10%, 20% and 30%, by the type of injury and by the brace or assistive device a provider prescribes. The regulation's levels are listed below.",
    );
    addLevels(result, "5257");
    return true;
  }
  addCodeLevel(
    result,
    "5257",
    instability.percent,
    instability.why,
    instability.quote,
  );
  result.warnings.push(
    `⚠️ IMPORTANT: Instability (DC 5257) is rated under its own code, not under DC 5260. Your answers match ${instability.percent}%: ${instability.why}. VA combines separate ratings under 38 CFR § 4.25 and avoids evaluating the same disability under different diagnoses (§ 4.14); whether instability can be rated beside a limitation-of-motion rating is for the rater.`,
  );
  return false;
}

function _kneeLockingLines(result, q3) {
  if (q3 === "frequent_locking_pain_effusion") {
    addCodeLevel(
      result,
      "5258",
      20,
      "Frequent episodes of locking, pain, and effusion into the joint",
      "pain, and effusion into the joint",
    );
    result.warnings.push(
      "⚠️ IMPORTANT: DC 5258 (dislocated semilunar cartilage) is 20% for frequent episodes of locking, pain, and effusion into the joint. Whether it can be rated beside a limitation-of-motion rating is for the rater; 38 CFR § 4.14 avoids rating the same disability under different codes.",
    );
    result.actionItems.push(
      "Bring MRI or surgical records showing a torn or displaced meniscus, and describe each locking episode: when, how long, and what freed the knee.",
    );
  } else if (q3 === "some") {
    result.warnings.push(
      "ℹ️ Swelling or locking alone adds no percentage. DC 5258 (20%) needs frequent episodes of locking, pain, and effusion into the joint together.",
    );
  }
}

// The 0% line sits under the motion code the answers actually limit: DC 5261
// when only extension is limited, DC 5260 otherwise.
function _kneeZeroMotionLine(result, flexion, extension) {
  if (flexion.degrees === undefined && extension.degrees !== undefined)
    return addCodeLevel(
      result,
      "5261",
      0,
      `Your extension answer is below the ${extension.next.degrees} degrees DC 5261 lists for ${extension.next.percent}%. ${ZERO_LEVEL}`,
      [],
    );
  const limited = flexion.degrees !== undefined;
  addCodeLevel(
    result,
    "5260",
    0,
    limited
      ? `Flexion limited to ${flexion.degrees} degrees. ${ZERO_LEVEL}`
      : `Your flexion and extension answers do not reach a level above 0%. ${ZERO_LEVEL}`,
    limited ? `Flexion limited to ${flexion.degrees}°` : [],
  );
}

function _kneeRationale(result, otherUnsettled) {
  const lines = result.codeLevels ?? [];
  const codes = lines.map((line) => line.diagnosticCode);
  let rationale;
  if (lines.length === 1 && lines[0].percent === 0 && !otherUnsettled)
    rationale = `None of your knee answers reaches a level above 0%. ${ZERO_LEVEL}`;
  else if (lines.length === 1 && !otherUnsettled)
    rationale = `Your answers reach ${lines[0].percent}% under DC ${codes[0]}, and under no other knee code.`;
  else if (lines.length === 1)
    rationale = `Your answers reach ${lines[0].percent}% under DC ${codes[0]}.`;
  else
    rationale =
      "Your answers for your knee are listed by diagnostic code below.";
  if (codes.includes("5260") && codes.includes("5261"))
    rationale += ` Flexion (DC 5260) and extension (DC 5261) may be rated separately for the same knee (${PRECEDENT_9_2004}).`;
  return `${rationale}${codesTail(result, otherUnsettled)}`;
}

function _kneePainfulMotionNote(result, flexion) {
  if (flexion.degrees === undefined || flexion.percent !== 0) return;
  result.warnings.push(
    `ℹ️ Painful motion: 38 CFR § 4.59 says "${PAINFUL_MOTION_QUOTE}" Under Burton v. Shinseki, 25 Vet. App. 1, 5 (2011), § 4.59 is not limited to arthritis, so painful motion of a joint may support the minimum compensable rating for it (Southall-Norman v. McDonald, 28 Vet. App. 346 (2016): § 4.59 is applicable to the evaluation of musculoskeletal disabilities, whether or not the diagnostic code is based on range-of-motion measurements). Whether it applies to your knee is for the rater. This simulator keeps your DC 5260 result at the literal level for ${flexion.degrees} degrees and does not raise it.`,
  );
  result.actionItems.push(
    "Tell the examiner exactly where in the bend your knee starts to hurt, and ask that the point where pain begins be written in the report.",
  );
}

export function calculateKneePainRating(answers) {
  const result = newResult();
  result.codeLevels = [];

  const flexion = _kneeMotion("5260", FLEXION_LIMIT, answers.q1, "flexion");
  const extension = _kneeMotion(
    "5261",
    EXTENSION_LIMIT,
    answers.q_extension,
    "extension",
  );

  _kneeMotionLines(result, flexion);
  _kneeMotionLines(result, extension);
  const unsettled = _kneeInstabilityLines(
    result,
    _kneeInstability(answers.q2, answers.q_cause),
  );
  _kneeLockingLines(result, answers.q3);
  if (result.codeLevels.length === 0)
    _kneeZeroMotionLine(result, flexion, extension);
  _kneePainfulMotionNote(result, flexion);

  setHeadline(result);
  result.ratingRationale = _kneeRationale(result, unsettled);

  // General action items
  result.actionItems.push(
    "Bring imaging reports (MRI showing meniscus tears, cartilage damage, ligament tears).",
    "Bring documentation of any knee surgeries (meniscectomy, ACL repair, etc.).",
    "The examiner will use a goniometer to measure your knee flexion and extension - stop when it hurts, don't push through pain.",
    "Arthritis shown on X-ray is rated on limitation of motion (DC 5003), not as an extra rating. When knee motion is limited but not enough for a level under DC 5260 or 5261, DC 5003 gives 10% for each major joint affected, if the limitation is confirmed by findings such as swelling, muscle spasm, or painful motion. The 10% and 20% X-ray ratings under DC 5003 will not be combined with ratings based on limitation of motion.",
    "If you have the opposite knee also service-connected, mention bilateral factor (can increase rating).",
  );

  return result;
}

/**
 * Get calculator function by name
 */
export function getCalculatorFunction(calculatorName) {
  const calculators = {
    calculateMigraineRating,
    calculatePTSDRating,
    calculateBackPainRating,
    calculateTinnitusRating,
    calculateKneePainRating,
  };

  return calculators[calculatorName];
}
