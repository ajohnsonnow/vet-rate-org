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
// Hyphenated words stay whole, so "right-handed" is not "right", and each
// punctuation mark stands alone, so a side never reaches across one.
const WORDS = /[a-z]+(?:[-'][a-z]+)*|[^\sa-z]/g;

function bodyPart(word = "") {
  const singular = word === "feet" ? "foot" : word.replace(/s$/, "");
  return BODY_PARTS.has(singular) ? singular : null;
}

// Parts said to be affected on both sides: "both my knees", "bilateral knee".
function partsOnBothSides(words) {
  const both = new Set();
  words.forEach((word, i) => {
    if (word !== "both" && word !== "bilateral") return;
    let next = i + 1;
    while (FILLERS.has(words[next]) || MODIFIERS.has(words[next])) next += 1;
    // "both knee and hip" names two parts, so "both" needs a plural.
    const counts = (part = "") =>
      bodyPart(part) &&
      (word === "bilateral" || part === "feet" || part.endsWith("s"));
    while (counts(words[next])) {
      both.add(bodyPart(words[next]));
      if (words[next + 1] !== "and") break;
      next += 2;
    }
  });
  return both;
}

/**
 * Which sides each body part is named with. A side counts only beside a body
 * part, so "left the Army" and "right up to today" name none. A part said to be
 * affected on both sides is left out: naming each side is then no contradiction.
 * @returns {Map<string, Set<"left"|"right">>}
 */
export function sidesByPart(text) {
  const words =
    String(text ?? "")
      .toLowerCase()
      .match(WORDS) ?? [];
  const parts = new Map();
  words.forEach((side, i) => {
    if (side !== "left" && side !== "right") return;
    let next = i + 1;
    while (MODIFIERS.has(words[next])) next += 1;
    const part = bodyPart(words[next]);
    const after = words[next + 1];
    if (!part || after === "side" || after === "dominant") return;
    parts.set(part, (parts.get(part) ?? new Set()).add(side));
  });
  for (const part of partsOnBothSides(words)) parts.delete(part);
  return parts;
}

/**
 * The first body part `formText` names on one side only and `statement` names
 * on the other side only.
 */
export function findOppositeSides(formText, statement) {
  const inStatement = sidesByPart(statement);
  for (const [part, sides] of sidesByPart(formText)) {
    const other = inStatement.get(part);
    if (sides.size !== 1 || other?.size !== 1) continue;
    const [form] = sides;
    const [said] = other;
    if (form !== said) return { form, statement: said };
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

function plainSentence(sentence) {
  // A label such as "Effect on my work:" is not part of the claim.
  let plain = sentence
    .slice(sentence.lastIndexOf(":") + 1)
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
    .split(SENTENCE_END)
    .some((sentence) => WHOLE_CLAIMS.has(plainSentence(sentence)));
}
