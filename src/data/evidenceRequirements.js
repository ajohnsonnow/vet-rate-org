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

// The regulation lists alternatives as clauses: "A, or; B", "A; or, B" or "A; or B".
const CLAUSE_SEPARATOR = /,\s*or;|;/;
const LEAD_IN = /^At least one of the following:/i;

// A ";" is an "or" boundary when "or" comes just before or after it. In other
// texts it joins parts of one description ("Complete; the hand inclined...").
const semicolonIsOr = (text, at) =>
  /,\s*or$/.test(text.slice(0, at)) || /^\s*or\b/i.test(text.slice(at + 1));

export const isAlternatives = (text) =>
  [...text.matchAll(/;/g)].every((match) => semicolonIsOr(text, match.index));

export const clausesOf = (text) => {
  if (!isAlternatives(text))
    throw new Error(`A ";" in this text is not an "or" boundary: ${text}`);
  return text
    .replace(LEAD_IN, "")
    .replace(/\.$/, "")
    .split(CLAUSE_SEPARATOR)
    .map((clause) => clause.trim().replace(/^or,?\s+/i, ""))
    .filter(Boolean);
};

const OTHER_SEGMENT = { cervical: "thoracolumbar", thoracolumbar: "cervical" };

// General Rating Formula for Diseases and Injuries of the Spine: one code, with
// clauses for the cervical spine, the thoracolumbar spine or the entire spine.
// A clause that names only the other segment does not apply.
const appliesToSegment = (clause, segment) =>
  !segment ||
  /entire spine/i.test(clause) ||
  !new RegExp(OTHER_SEGMENT[segment], "i").test(clause) ||
  new RegExp(segment, "i").test(clause);

const wordsAt = (code, level, segment) => {
  const text = entryFor(code).ratingCriteria.ratings?.[level];
  if (!text || !segment) return text;
  const kept = clausesOf(text).filter((c) => appliesToSegment(c, segment));
  if (!kept.length) return undefined;
  const joined = kept.join("; or, ");
  return joined[0].toUpperCase() + joined.slice(1);
};

const levelsOf = (codes, segment) =>
  [
    ...new Set(
      codes.flatMap((code) =>
        Object.keys(entryFor(code).ratingCriteria.ratings ?? {}).filter(
          (level) => wordsAt(code, level, segment),
        ),
      ),
    ),
  ].sort((a, b) => a - b);

// What the regulation says for this level. With more than one code, each
// code's words are labelled with its code.
const criteriaAt = (codes, level, segment) => {
  const parts = codes
    .map((code) => [code, wordsAt(code, level, segment)])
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

// An advice item written as { id, from } is filled in from the regulation's
// words for the level, so a tier never asks for more than the regulation does.
//  - "alternatives": the clauses are "or" alternatives, so any one is enough.
//  - "criteria": the level's words, quoted as the plain checklist does.
//  - "impairment": a mental-health level is the impairment it describes; the
//    symptoms after "due to such symptoms as" are examples, not requirements.
const fillFromRegulation = (item, criteria, level) => {
  if (item.from === "impairment") {
    const at = criteria.indexOf(" due to such symptoms as");
    if (at < 0)
      throw new Error(`No "due to such symptoms as" in level ${level}`);
    const impairment = criteria.slice(0, at).replace(/,$/, "");
    return {
      id: item.id,
      label: `Records Showing the ${level}% Level of Impairment`,
      type: "required",
      description: `Treatment notes and exam findings that show: ${impairment}`,
    };
  }
  if (item.from === "criteria")
    return {
      id: item.id,
      label: `Records That Show the ${level}% Criteria`,
      type: "required",
      description: `Treatment notes, test results or exam findings that show: ${criteria}`,
    };
  const clauses = clausesOf(criteria);
  return clauses.length > 1
    ? {
        id: item.id,
        label: "Records Showing Any One of These",
        type: "required",
        description: `Any one of these is enough: ${clauses.join("; ")}`,
      }
    : {
        id: item.id,
        label: `Records That Show the ${level}% Criteria`,
        type: "required",
        description: `Records showing: ${clauses[0]}`,
      };
};

const itemsFor = (advice, level, criteria) => {
  const hand = advice.tiers[level];
  if (!hand) return plainChecklist(advice.name, level, criteria);
  return hand.map((item) => {
    if (!item.from) return item;
    if (advice.ratingCodes.length > 1)
      throw new Error(`${advice.name}: ${item.from} needs a single code`);
    return fillFromRegulation(item, criteria, level);
  });
};

function buildCondition(advice) {
  const {
    ratingCodes,
    tiers: _tiers,
    formulaLabels,
    segment,
    ...shown
  } = advice;
  const levels = formulaLabels
    ? Object.keys(formulaLabels)
    : levelsOf(ratingCodes, segment);
  const ratings = {};
  for (const level of levels) {
    const criteria =
      formulaLabels?.[level] ?? criteriaAt(ratingCodes, level, segment);
    ratings[level] = {
      label: `${level}% - ${criteria}`,
      requirements: itemsFor(advice, level, criteria),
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
