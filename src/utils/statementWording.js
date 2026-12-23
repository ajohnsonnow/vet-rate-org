/**
 * What the Consistency Engine takes a statement's words to claim. Both readings
 * are deliberately narrow: missing a case costs less than telling a veteran
 * their honest statement contradicts itself.
 */

const BODY_PARTS = new Set(
  "knee ankle foot heel hip leg shoulder elbow wrist hand thumb arm ear eye".split(
    " ",
  ),
);
const MODIFIERS = new Set(
  "upper lower inner outer injured bad good".split(" "),
);
const FILLERS = new Set(["of", "my", "the"]);
const JOINERS = new Set(["and", "or", "/", "&"]);
const SIDES = new Map([
  ["left", "left"],
  ["lt", "left"],
  ["l", "left"],
  ["right", "right"],
  ["rt", "right"],
  ["r", "right"],
]);
// Hyphenated words stay whole, so "right-handed" is not "right", and each
// punctuation mark stands alone, so a side never reaches across one.
const WORDS = /[a-z]+(?:[-'][a-z]+)*|[^\sa-z]/g;

function bodyPart(word = "") {
  const singular =
    word === "feet" ? "foot" : word.replace(/'s$/, "").replace(/s$/, "");
  return BODY_PARTS.has(singular) ? singular : null;
}

// "right-knee" reads as two words.
function splitSide(word) {
  const [side, part, ...rest] = word.split("-");
  return SIDES.has(side) && rest.length === 0 && bodyPart(part)
    ? [side, part]
    : [word];
}

const wordsOf = (text) =>
  (
    String(text ?? "")
      .toLowerCase()
      .match(WORDS) ?? []
  ).flatMap(splitSide);

function skip(words, from, ...sets) {
  let next = from;
  while (sets.some((set) => set.has(words[next]))) next += 1;
  return next;
}

// The sides named from `start` and where they end: "left and right" is both.
function joinedSides(words, start) {
  const sides = [SIDES.get(words[start])];
  let end = start + 1;
  while (JOINERS.has(words[end])) {
    const other = skip(words, end + 1, FILLERS);
    if (!SIDES.has(words[other])) break;
    sides.push(SIDES.get(words[other]));
    end = other + 1;
  }
  return { sides, end };
}

const ONE_OF_A_PAIR = new Set(["bilateral", "each", "either"]);

// A plural with no side ("my knees", "both ankles"), "each" or "bilateral"
// means both.
function partsOnBothSides(words) {
  const both = new Set();
  words.forEach((word, i) => {
    if (ONE_OF_A_PAIR.has(word)) {
      const part = bodyPart(words[skip(words, i + 1, FILLERS, MODIFIERS)]);
      if (part) both.add(part);
      return;
    }
    const isPlural =
      word === "feet" || (word.endsWith("s") && !word.includes("'"));
    if (!isPlural || !bodyPart(word)) return;
    let before = i - 1;
    while (MODIFIERS.has(words[before])) before -= 1;
    if (!SIDES.has(words[before])) both.add(bodyPart(word));
  });
  return both;
}

/**
 * Which sides each body part is named with. A side counts only beside a body
 * part, so "left the Army" and "right up to today" name none. A part said to be
 * affected on both sides is left out.
 * @returns {Map<string, Set<"left"|"right">>}
 */
export function sidesByPart(text) {
  const words = wordsOf(text);
  const parts = new Map();
  let i = 0;
  while (i < words.length) {
    if (!SIDES.has(words[i])) {
      i += 1;
      continue;
    }
    const { sides, end } = joinedSides(words, i);
    // A chain such as "left and right" is read once, from its first side.
    i = end;
    const next = skip(words, end, MODIFIERS);
    const part = bodyPart(words[next]);
    const after = words[next + 1];
    if (!part || after === "side" || after === "dominant") continue;
    const named = parts.get(part) ?? new Set();
    sides.forEach((side) => named.add(side));
    parts.set(part, named);
  }
  for (const part of partsOnBothSides(words)) parts.delete(part);
  return parts;
}

// Words that point at the other side, or at both, without naming it.
const POINTS_ELSEWHERE = new Set(["other", "opposite", "both", "sides"]);

// Whether the text gives any hint of this side at all: the side's word anywhere
// ("now my right does too", "right-sided pain") or a word for the other or both
// sides. Read far more widely than sidesByPart, because any hint of it should
// stop the alarm.
function refersToSide(words, side) {
  return words.some((word) => {
    if (POINTS_ELSEWHERE.has(word)) return true;
    const base = word.replace(/'s$/, "").split("-")[0];
    return base.length > 1 && SIDES.get(base) === side;
  });
}

/**
 * The first body part `reference` (a condition or form name) gives one side and
 * `statement` speaks of only on the other side.
 */
export function findOppositeSides(reference, statement) {
  const words = wordsOf(statement);
  const inStatement = sidesByPart(statement);
  for (const [part, sides] of sidesByPart(reference)) {
    if (sides.size !== 1) continue;
    const [named] = sides;
    const mentioned = named === "left" ? "right" : "left";
    const said = inStatement.get(part);
    const onlyOther = said?.size === 1 && said.has(mentioned);
    if (onlyOther && !refersToSide(words, named)) {
      return { part, named, mentioned };
    }
  }
  return null;
}

const CANNOT = [
  "i cannot",
  "i can't",
  "i can not",
  "i am unable to",
  "i am not able to",
];
const JOBS = [
  "work",
  "hold a job",
  "hold down a job",
  "keep a job",
  "keep down a job",
];
const WHOLE_CLAIMS = new Set(
  CANNOT.flatMap((cannot) => JOBS.map((job) => `${cannot} ${job}`)),
);
const TRAILERS = [" anymore", " any more", " at all"];
const SENTENCE_END = /[.!?;]|\n\s*\n/;
const CONDITIONAL = /\b(?:if|when|whenever|sometimes|some days|bad days)\b/i;

function plainSentence(sentence) {
  // A label such as "Effect on my work:" is not part of the claim, but a
  // condition before the colon ("Some days:") limits it.
  const claimStart = sentence.lastIndexOf(":") + 1;
  if (CONDITIONAL.test(sentence.slice(0, claimStart))) return "";
  let plain = sentence
    .slice(claimStart)
    .toLowerCase()
    .replaceAll("\u2019", "'")
    .replace(/\s+/g, " ")
    .trim()
    .replace("i'm ", "i am ")
    .replace(/ (?:completely|totally) unable /, " unable ");
  for (const trailer of TRAILERS) {
    if (plain.endsWith(trailer)) plain = plain.slice(0, -trailer.length);
  }
  return plain;
}

/**
 * True only when a whole sentence says the veteran cannot work at all, so
 * "cannot work overhead" and "on bad days I cannot work" do not count.
 */
export function claimsTotalInability(text) {
  return String(text ?? "")
    .replace(/:[ \t\r]*\n\s*/g, ": ")
    .split(SENTENCE_END)
    .some((sentence) => WHOLE_CLAIMS.has(plainSentence(sentence)));
}
