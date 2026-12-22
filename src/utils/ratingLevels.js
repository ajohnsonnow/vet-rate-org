import disabilityData from "../data/disabilityData.json";

const ENTRY_BY_CODE = new Map(
  disabilityData.disabilities.map((entry) => [entry.diagnosticCode, entry]),
);

const HAND_MARK = /\((non-dominant|dominant\/non-dominant|dominant)\)\s*$/;

const appliesToHand = (segment, hand) => {
  const mark = HAND_MARK.exec(segment.trim())?.[1];
  if (!hand || !mark || mark === "dominant/non-dominant") return true;
  return hand === "minor" ? mark === "non-dominant" : mark === "dominant";
};

/**
 * The highest percentage the rating schedule gives a diagnostic code, read
 * from disabilityData.json. For a limb rated by hand, pass "major" (the
 * dominant hand) or "minor" to count only the levels that hand can reach.
 * Returns null for a code with no levels of its own.
 */
export function highestLevel(code, hand) {
  const ratings = ENTRY_BY_CODE.get(code)?.ratingCriteria?.ratings;
  if (!ratings) return null;
  const reached = Object.entries(ratings)
    .filter(([, text]) =>
      text.split(" / ").some((segment) => appliesToHand(segment, hand)),
    )
    .map(([level]) => Number(level));
  return reached.length ? Math.max(...reached) : null;
}
