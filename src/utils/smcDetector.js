/**
 * TDIU / SMC-S detection — advisory only, not the full SMC schedule.
 *
 * 38 CFR § 4.16(a): schedular TDIU when one disability is rated 60%+,
 * OR combined is 70%+ with at least one disability rated 40%+.
 * 38 U.S.C. § 1114(s): statutory housebound when a single disability is
 * rated 100% AND additional separate disabilities independently combine
 * to 60%+ (simplified check; real SMC-S has more pathways).
 */

import { calculateVARating, limbOfCondition } from "./vaCalculator";

/**
 * The percentage test of 38 CFR § 4.16(a) on the rating of the highest
 * disability and the combined rating. checkTDIUEligibility joins the limb
 * disabilities the regulation treats as one; other groupings (common
 * etiology, a single body system and so on) are not evaluated.
 */
export function evaluateTdiuThresholds(highest, combined) {
  if (highest >= 60) return { eligible: true, basis: "single60" };
  if (combined >= 70 && highest >= 40) {
    return { eligible: true, basis: "combined70" };
  }
  return { eligible: false, basis: null };
}

const toConditions = (conditions) => {
  if (!Array.isArray(conditions)) return [];
  return conditions
    .map((c) => (typeof c === "number" ? { rating: c } : c))
    .filter(
      (c) =>
        c !== null &&
        typeof c === "object" &&
        typeof c.rating === "number" &&
        c.rating >= 0 &&
        c.rating <= 100,
    );
};

/**
 * 38 CFR § 4.16(a): disabilities of one or both lower extremities, or of one
 * or both upper extremities, count as one disability. Arms and legs are never
 * joined to each other. An entry whose limb is not known stays on its own.
 * Returns the rating of each disability the 60% and 40% tests look at.
 */
function disabilityRatings(conditions) {
  const groups = { upper: [], lower: [] };
  const separate = [];
  for (const c of conditions) {
    const limb = limbOfCondition(c);
    if (limb === "upper" || limb === "lower") groups[limb].push(c);
    else separate.push(c.rating);
  }
  const grouped = Object.values(groups)
    .filter((group) => group.length > 0)
    .map((group) =>
      group.length === 1
        ? group[0].rating
        : calculateVARating(group).combinedRating,
    );
  return [...separate, ...grouped];
}

/**
 * The rating of the highest disability for the 60% and 40% tests: legs count
 * as one disability and arms count as one. 0 when nothing is rated.
 */
export function highestTdiuDisability(conditions) {
  const rated = toConditions(conditions);
  return rated.length === 0 ? 0 : Math.max(...disabilityRatings(rated));
}

export function checkTDIUEligibility(conditions) {
  const rated = toConditions(conditions);
  if (rated.length === 0) {
    return {
      eligible: false,
      basis: null,
      combined: 0,
      highest: 0,
      highestDisability: 0,
    };
  }

  const highest = Math.max(...rated.map((c) => c.rating));
  const highestDisability = Math.max(...disabilityRatings(rated));
  const combined = calculateVARating(rated).combinedRating;
  return {
    ...evaluateTdiuThresholds(highestDisability, combined),
    combined,
    highest,
    highestDisability,
  };
}

export function checkSMCSHousebound(conditions) {
  const rated = toConditions(conditions);
  const hundredIndex = rated.findIndex((c) => c.rating === 100);
  if (hundredIndex === -1) {
    return {
      potentiallyEligible: false,
      reason: "Requires a single disability rated 100%.",
    };
  }

  const remaining = rated.filter((_, i) => i !== hundredIndex);
  if (remaining.length === 0) {
    return {
      potentiallyEligible: false,
      reason: "No additional disabilities separate from the 100% rating.",
    };
  }

  const separateCombined = calculateVARating(remaining).combinedRating;
  if (separateCombined >= 60) {
    return {
      potentiallyEligible: true,
      reason: `Single 100% disability plus additional disabilities independently combinable to ${separateCombined}%.`,
    };
  }
  return {
    potentiallyEligible: false,
    reason: `Additional disabilities combine to ${separateCombined}%, below the 60% threshold.`,
  };
}
