const spaced = (text) =>
  ` ${text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;

// The code for a condition name. One name counts as inside another only on
// whole words ("cystitis, chronic" is not inside "cholecystitis, chronic"),
// two-letter aliases such as "RA" only count when the whole name matches, and
// of several names inside the one given, the longest wins.
export function findDCCode(conditionName, conditionToDCCode) {
  const lowerName = conditionName.toLowerCase();
  const exactMatch = conditionToDCCode[lowerName];
  if (exactMatch) return exactMatch;

  const name = spaced(conditionName);
  let best = null;
  for (const [key, code] of Object.entries(conditionToDCCode)) {
    const inKey = spaced(key);
    const matches =
      (key.length > 5 && name.includes(inKey)) ||
      (lowerName.length > 5 && inKey.includes(name));
    if (matches && (!best || key.length > best.key.length))
      best = { key, code };
  }
  return best ? best.code : null;
}
