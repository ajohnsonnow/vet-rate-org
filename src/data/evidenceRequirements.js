/**
 * Evidence Requirements Schema
 * "The Missing Link" - what evidence a rating level needs.
 *
 * Which levels a condition has, and the regulation's words for each level,
 * are read from disabilityData.json (38 CFR Part 4), the same data the
 * condition page shows, so they cannot drift from it. The advice on what to
 * gather comes from evidenceAdvice.js, and only for levels a person checked
 * against those words; any other level gets the plain checklist built here.
 */

import disabilityData from "./disabilityData.json";
import { EVIDENCE_ADVICE } from "./evidenceAdvice";

const ENTRY_BY_CODE = new Map(
  disabilityData.disabilities.map((entry) => [entry.diagnosticCode, entry]),
);

const NEXUS = {
  id: "nexus",
  label: "Service Connection/Nexus",
  type: "required",
  description: "Nexus letter or opinion linking to service",
};

const entryFor = (code) => {
  const entry = ENTRY_BY_CODE.get(code);
  if (!entry?.ratingCriteria)
    throw new Error(
      `evidenceAdvice.js names code ${code}, which is not in disabilityData.json`,
    );
  return entry;
};

const levelsOf = (codes) =>
  [
    ...new Set(
      codes.flatMap((code) =>
        Object.keys(entryFor(code).ratingCriteria.ratings ?? {}),
      ),
    ),
  ].sort((a, b) => a - b);

// What the regulation says for this level. With more than one code, each
// code's words are labelled with its code.
const criteriaAt = (codes, level) => {
  const parts = codes
    .map((code) => [code, entryFor(code).ratingCriteria.ratings?.[level]])
    .filter(([, text]) => text);
  return parts.length === 1 && codes.length === 1
    ? parts[0][1]
    : parts.map(([code, text]) => `DC ${code}: ${text}`).join(" / ");
};

const plainChecklist = (name, level, criteria) => [
  {
    id: "diagnosis",
    label: "Diagnosis in Your Medical Records",
    type: "required",
    description: `A provider's records that diagnose ${name}`,
  },
  {
    id: "criteria",
    label: `Records That Show the ${level}% Criteria`,
    type: "required",
    description: `Treatment notes, test results or exam findings that show: ${criteria}`,
  },
  NEXUS,
];

function buildCondition(advice) {
  const { ratingCodes, tiers, formulaLabels, ...shown } = advice;
  const levels = formulaLabels
    ? Object.keys(formulaLabels)
    : levelsOf(ratingCodes);
  const ratings = {};
  for (const level of levels) {
    const criteria = formulaLabels?.[level] ?? criteriaAt(ratingCodes, level);
    ratings[level] = {
      label: `${level}% - ${criteria}`,
      requirements:
        tiers[level] ?? plainChecklist(advice.name, level, criteria),
    };
  }
  const first = entryFor(ratingCodes[0]);
  return {
    ...shown,
    cfr: `${first.ratingSchedule}, DC ${advice.diagnosticCode}`,
    ratings,
  };
}

export const EVIDENCE_REQUIREMENTS = Object.fromEntries(
  Object.entries(EVIDENCE_ADVICE).map(([id, advice]) => [
    id,
    buildCondition(advice),
  ]),
);

/**
 * Get all available conditions with their basic info
 */
export const getAvailableConditions = () => {
  return Object.entries(EVIDENCE_REQUIREMENTS).map(([key, data]) => ({
    id: key,
    name: data.name,
    diagnosticCode: data.diagnosticCode,
    category: data.category,
    cfr: data.cfr,
    availableRatings: Object.keys(data.ratings).map((r) => Number.parseInt(r)),
  }));
};

/**
 * Get requirements for a specific condition and rating
 */
export const getRequirements = (conditionId, targetRating) => {
  const condition = EVIDENCE_REQUIREMENTS[conditionId];
  if (!condition) return null;

  const rating = condition.ratings[targetRating];
  if (!rating) return null;

  return {
    condition: condition.name,
    diagnosticCode: condition.diagnosticCode,
    cfr: condition.cfr,
    targetRating,
    ratingLabel: rating.label,
    requirements: rating.requirements,
    tips: condition.tips,
  };
};

/**
 * Analyze evidence against requirements
 * @param {string} conditionId - The condition ID
 * @param {number} targetRating - Target rating percentage
 * @param {Array} userEvidence - Array of evidence IDs the user has
 * @returns {Object} - Analysis result with gaps and completeness
 */
export const analyzeEvidenceGaps = (
  conditionId,
  targetRating,
  userEvidence = [],
) => {
  const requirements = getRequirements(conditionId, targetRating);
  if (!requirements) return null;

  const evidenceSet = new Set(userEvidence);

  const analysis = requirements.requirements.map((req) => ({
    ...req,
    status: evidenceSet.has(req.id) ? "found" : "missing",
    isCritical: req.type === "required" && !evidenceSet.has(req.id),
  }));

  const requiredCount = requirements.requirements.filter(
    (r) => r.type === "required",
  ).length;
  const requiredFoundCount = analysis.filter(
    (a) => a.type === "required" && a.status === "found",
  ).length;
  const completenessPercent =
    requiredCount > 0
      ? Math.round((requiredFoundCount / requiredCount) * 100)
      : 0;

  const criticalGaps = analysis.filter((a) => a.isCritical);
  const recommendations = analysis.filter(
    (a) => a.type === "recommended" && a.status === "missing",
  );

  return {
    ...requirements,
    analysis,
    completenessPercent,
    criticalGaps,
    recommendations,
    isClaimReady: criticalGaps.length === 0,
  };
};

/**
 * Get conditions by category
 */
export const getConditionsByCategory = () => {
  const categories = {};

  Object.entries(EVIDENCE_REQUIREMENTS).forEach(([key, data]) => {
    if (!categories[data.category]) {
      categories[data.category] = [];
    }
    categories[data.category].push({
      id: key,
      name: data.name,
      diagnosticCode: data.diagnosticCode,
    });
  });

  return categories;
};

export default EVIDENCE_REQUIREMENTS;
