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
    "Your answers align with the 50% rating criteria: very frequent (2+ per month), completely prostrating, prolonged attacks that are productive of severe economic inadaptability (missing work/losing job opportunities).";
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
      '• The 50% rating requires attacks to be "prolonged" (lasting many hours or days).',
    );
    result.actionItems.push(
      "Track how long your prostrating attacks last - if they last 4+ hours, document this.",
    );
  }

  if (q2 !== "very_frequent") {
    result.gaps.push(
      '• The 50% rating requires "very frequent" attacks (typically interpreted as 2+ per month).',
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
    "• Would require very frequent attacks (2+ per month), economic inadaptability, and prolonged duration.",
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
function _ptsdSeverityScore(q1, q2, q3, q4) {
  const q1Weight =
    { near_continuous: 3, weekly: 2, occasional: 1, rarely: 0 }[q1] || 0;
  const q2Weight =
    { severe: 3, reduced_reliability: 2, intermittent: 1, occasional: 0.5 }[
      q2
    ] || 0;
  const q3Weight = { total: 3, severe: 2, moderate: 1, mild: 0.5 }[q3] || 0;
  const q4Weight =
    { yes_frequent: 3, yes_occasional: 2, past_not_current: 1, no: 0 }[q4] || 0;

  return q1Weight + q2Weight + q3Weight + q4Weight;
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

function _applyPtsd70Or100(result, q2, q3) {
  if (q2 === "severe" && q3 === "total") {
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

function _applyPtsdRatingTier(result, totalScore, answers) {
  const { q2, q3, q4, medication } = answers;
  if (
    totalScore >= 9 ||
    q2 === "severe" ||
    q3 === "total" ||
    q4 === "yes_frequent"
  ) {
    _applyPtsd70Or100(result, q2, q3);
  } else if (
    totalScore >= 6 ||
    q2 === "reduced_reliability" ||
    q3 === "severe"
  ) {
    _applyPtsd50(result);
  } else if (totalScore >= 3 || q2 === "intermittent" || q3 === "moderate") {
    _applyPtsd30(result);
  } else if (totalScore >= 1 || q2 === "occasional" || q3 === "mild") {
    _applyPtsd10(result, false);
  } else if (medication === "continuous") {
    _applyPtsd10(result, true);
  } else {
    _applyPtsd0(result);
  }
}

export function calculatePTSDRating(answers) {
  const result = newResult();

  const { q1, q2, q3, q4 } = answers; // frequency, work, social, suicidal thoughts

  const totalScore = _ptsdSeverityScore(q1, q2, q3, q4);

  _addSuicidalIdeationWarning(result, q4);
  _applyPtsdRatingTier(result, totalScore, answers);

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

function _spineEpisodesWarning(result, answers, spinePercent) {
  const episodes = EPISODE_PERCENT[answers.q2];
  if (!episodes) return;
  claim(result, "5243", episodes, EPISODE_QUOTE[episodes]);
  const formula =
    spinePercent === null
      ? "the General Rating Formula could not be settled from your answers"
      : `the General Rating Formula gives ${spinePercent}% on your other answers`;
  result.warnings.push(
    `⚠️ IMPORTANT: Incapacitating episodes are rated under DC 5243 (intervertebral disc syndrome), which is assigned only for disc herniation with compression and/or irritation of the adjacent nerve root. VA evaluates it either under the General Rating Formula or under the Formula for Rating Intervertebral Disc Syndrome Based on Incapacitating Episodes, whichever method results in the higher evaluation. Your episodes answer matches ${episodes}% under the episodes formula; ${formula}.`,
  );
  result.actionItems.push(
    "Bring documentation of incapacitating episodes: sick leave records, ER visits, bed rest periods.",
    "An incapacitating episode is a period of acute signs and symptoms that requires bed rest prescribed by a physician and treatment by a physician.",
  );
}

function _spineNerveWarning(result, q3) {
  const degree = NERVE_DEGREES[q3];
  if (!degree) return;
  const [name, percent] = degree;
  claim(
    result,
    "8520",
    percent,
    `Incomplete: ${name[0].toUpperCase()}${name.slice(1)}`,
  );
  result.warnings.push(
    `⚠️ IMPORTANT: Nerve symptoms in the leg are rated separately from the spine, under the nerve code. For the sciatic nerve (DC 8520), incomplete paralysis rated ${name} is ${percent}%. When the involvement is wholly sensory, the rating should be for the mild, or at most, the moderate degree.`,
  );
  result.actionItems.push(
    "Bring EMG/NCS (nerve conduction study) results if available.",
    "Describe the nerve symptoms: where the pain radiates, numbness, tingling, weakness.",
    "If you have weakness, muscle wasting or loss of reflexes, make sure the examiner tests this.",
  );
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

export function calculateBackPainRating(answers) {
  const result = newResult();
  const segment = answers.segment === "neck" ? "neck" : "lumbar";
  const part =
    segment === "neck"
      ? "neck (cervical spine)"
      : "low back (thoracolumbar spine)";

  const best = _spineLevel(segment, answers, 20);
  const worst = _spineLevel(segment, answers, 0);

  if (best.percent === worst.percent) {
    result.predictedRating = best.percent;
    for (const text of best.why) claim(result, "5237", best.percent, text);
    result.ratingRationale =
      best.percent === 0
        ? `Your answers for your ${part} do not meet any level of the ${SPINE_NAME} (38 CFR § 4.71a). The formula applies "with or without symptoms such as pain," and its lowest level, 10%, needs one of the findings listed under the gap below. A zero percent evaluation is assigned when the requirements for a compensable evaluation are not met (38 CFR § 4.31).`
        : `Your answers for your ${part} reach ${best.percent}% under the ${SPINE_NAME} (38 CFR § 4.71a): ${best.why.join("; or ")}.`;
    _spineGaps(result, segment, best.percent);
  } else {
    result.predictedRating = null;
    result.ratingRationale = `Your answers for your ${part} do not settle one level, because your combined range of motion could place you anywhere from ${worst.percent}% to ${best.percent}% under the ${SPINE_NAME} (38 CFR § 4.71a). The regulation's levels are listed below instead of a guess.`;
    addLevels(result, "5237");
    result.gaps.push(
      "• Ask the examiner for the measured combined range of motion (forward flexion, extension, left and right lateral flexion, and left and right rotation, added together) and rerun the simulator.",
    );
  }

  _spineEpisodesWarning(result, answers, result.predictedRating);
  _spineNerveWarning(result, answers.q3);
  _spineGaitCheck(result, answers.q4);

  result.warnings.push(
    "ℹ️ VA rates the neck and the thoracolumbar spine as separate disabilities (Note 6). Run the simulator once for each part that is service-connected.",
  );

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
 * recurrent, so "only occasionally" cannot be settled from the answers.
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
      "The VA does not require objective evidence of tinnitus - your report of the symptom is sufficient.",
      "Describe how tinnitus affects you: sleep problems, concentration difficulties, need for white noise.",
      "If you also have hearing loss, that is rated separately under DC 6100 (hearing impairment). A separate tinnitus evaluation may be combined with it, except when the tinnitus supports the hearing evaluation.",
    );

    result.warnings.push(
      "ℹ️ NOTE: Tinnitus has only one rating level (10%). You cannot get a higher rating for more severe tinnitus.",
      "ℹ️ However, if tinnitus is caused by or causes mental health issues (anxiety, depression, sleep disorders), those can be claimed separately.",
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
 * Calculate Knee rating based on 38 CFR § 4.71a. Flexion (DC 5260) and
 * extension (DC 5261) are read from the rating data; instability is DC 5257 and
 * locking with pain and effusion is DC 5258. The rating returned is the higher
 * of flexion and extension. The instability and locking levels are stated
 * beside it and are not added to it.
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
  if (degrees !== undefined)
    claim(
      result,
      code,
      percent,
      `${word[0].toUpperCase()}${word.slice(1)} limited to ${degrees}°`,
    );
  result.ratingRationale += ` ${word[0].toUpperCase()}${word.slice(1)} (DC ${code}): ${percent}%.`;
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
  if (!instability) return;
  if (instability.percent === null) {
    result.warnings.push(
      "⚠️ IMPORTANT: Instability (DC 5257): your answers do not settle one level, so none is guessed. DC 5257 lists 10%, 20% and 30%, by the type of injury and by the brace or assistive device a provider prescribes. The regulation's levels are listed below.",
    );
    addLevels(result, "5257");
    return;
  }
  claim(result, "5257", instability.percent, instability.quote);
  result.warnings.push(
    `⚠️ IMPORTANT: Instability (DC 5257) is rated under its own code, not under DC 5260. Your answers match ${instability.percent}%: ${instability.why}. This is stated beside the motion rating, not added to it; VA rates separate disabilities separately and combines them (38 CFR § 4.25), but avoids rating the same disability under different codes (§ 4.14).`,
  );
}

function _kneeLockingLines(result, q3) {
  if (q3 === "frequent_locking_pain_effusion") {
    claim(result, "5258", 20, "pain, and effusion into the joint");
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

export function calculateKneePainRating(answers) {
  const result = newResult();

  const flexion = _kneeMotion("5260", FLEXION_LIMIT, answers.q1, "flexion");
  const extension = _kneeMotion(
    "5261",
    EXTENSION_LIMIT,
    answers.q_extension,
    "extension",
  );

  result.predictedRating = Math.max(flexion.percent, extension.percent);
  result.ratingRationale = `Your answers reach ${result.predictedRating}% for knee motion under 38 CFR § 4.71a, the higher of flexion and extension.`;
  _kneeMotionLines(result, flexion);
  _kneeMotionLines(result, extension);
  result.ratingRationale +=
    " DC 5260 and DC 5261 are separate codes. This simulator shows the higher and does not add them; how VA combines them is the rater's decision (38 CFR §§ 4.14, 4.25).";

  _kneeInstabilityLines(result, _kneeInstability(answers.q2, answers.q_cause));
  _kneeLockingLines(result, answers.q3);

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
