/**
 * Where a decoded decision letter sends the veteran next. Each step names a
 * tool id from dispatchToolById's TOOL_EVENT_MAP, so the link opens the same
 * tool the rest of the app opens. Nothing here depends on the model's
 * wording beyond which decision type it reported.
 */

const APPEALS = {
  toolId: "appeals-advisor",
  label: "Appeals Lane Advisor",
  why: "See which review option fits the decision you disagree with.",
};
const CALCULATOR = {
  toolId: "tactical-calculator",
  label: "Tactical Calculator",
  why: "Check how your ratings combine.",
};
const CONDITIONS = {
  toolId: "web-of-conditions",
  label: "Web of Conditions",
  why: "See which other conditions are often linked to the ones VA granted.",
};
const EXAM = {
  toolId: "cap-simulator",
  label: "C&P Exam Simulator",
  why: "Get ready for the exam VA asks you to attend.",
};
const EVIDENCE = {
  toolId: "evidence-gap",
  label: "Evidence Gap Finder",
  why: "See which records are still missing from your claim.",
};

const STEPS_BY_TYPE = {
  "full denial": [APPEALS],
  "partial denial": [APPEALS],
  "mixed decision": [APPEALS, CALCULATOR],
  reduction: [APPEALS],
  "rating continued": [APPEALS],
  granted: [
    CALCULATOR,
    CONDITIONS,
    { ...APPEALS, why: "If a rating looks too low, see your review options." },
  ],
  deferred: [EXAM, EVIDENCE],
};

/**
 * @param {string | null | undefined} decisionType the decoder's decision_type
 * @returns {{ toolId: string, label: string, why: string }[]} never empty
 */
export function nextStepsForDecision(decisionType) {
  const key = String(decisionType ?? "")
    .trim()
    .toLowerCase();
  return Object.hasOwn(STEPS_BY_TYPE, key) ? STEPS_BY_TYPE[key] : [APPEALS];
}
