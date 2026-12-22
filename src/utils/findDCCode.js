// The code for a condition name. Two-letter aliases such as "RA" sit inside many
// words, so a side of 5 characters or fewer only counts when the whole name matches.
export function findDCCode(conditionName, conditionToDCCode) {
  const lowerName = conditionName.toLowerCase();
  const exactMatch = conditionToDCCode[lowerName];
  if (exactMatch) return exactMatch;

  for (const [key, code] of Object.entries(conditionToDCCode)) {
    if (
      (key.length > 5 && lowerName.includes(key)) ||
      (lowerName.length > 5 && key.includes(lowerName))
    ) {
      return code;
    }
  }
  return null;
}
