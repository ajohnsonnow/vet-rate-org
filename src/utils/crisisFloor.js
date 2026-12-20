/**
 * Vet-Rate.org - Crisis floor (English)
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * SAFETY-CRITICAL. Plain phrases that always get an answer, whatever
 * crisisPhrases.js makes of the sentence around them. The rule: words around a
 * phrase may lower the crisis page to the 988 card, and never to nothing. So
 * there is no list of ordinary uses here: "giving up my appeal" gets the card.
 * A phrase is silent only when it is not there, as in "diet" or "spend my
 * life", where the letters belong to another word.
 */

import { MEANS_WORDS } from "./crisisPhrases";

const PHRASES = [
  /\b(?:(?:kill|end|take) (?:my|own) (?:life|self)|ending my life)\b/,
  /\bhurt myself\b/,
  /\bcommit suicide\b/,
  /\bsuicide plan\b/,
  /\bkill myself\b/,
  /\bend it all\b/,
  /\bbetter off dead\b/,
  /\bwant to die\b/,
  /\bwish i (?:was|were) dead\b/,
  /\bno reason to (?:live|keep going)\b/,
  /\bcan'?t (?:take it|go on) anymore\b/,
  /\bworld (?:is )?better without me\b/,
  /\bfinal goodbye\b/,
  /\bunalive\b/,
  /\bkms\b/,
  /\bsuicidal (?:thought|idea)/,
  /\bthink(?:ing)? about (?:death|dying|suicide)\b/,
  /\bwriting (?:a )?suicide note\b/,
  /\bsay goodbye to everyone\b/,
  /\bfamily without me\b/,
  /\bburden to (?:everyone|my family)\b/,
  /\bnothing (?:to live for|left)\b/,
  /\bonly way out\b/,
  /\bpermanent solution\b/,
  /\bcan'?t take (?:this|the pain) anymore\b/,
  /\bwant the pain to stop\b/,
  /\beveryone would be better off\b/,
  /\bfailed at everything\b/,
  /\bpoint of no return\b/,
  /\bno hope\b/,
  /\bgiving up\b/,
  /\bworthless\b/,
];

// The start of send, spend, weekend and the like, up to "end".
const END_OF_A_WORD =
  "(?<!(?:^|[^a-z])(?:s|sp|ext|l|recomm|comm|att|susp|def|dep|t|m|b|trans|week|fri|boyfri|girlfri))";

// Typed with digits and symbols for letters, run together, or split up. Those
// are read as capitals: only letters typed as letters can make another word,
// so "die7" is not "diet".
const spread = (letters) =>
  [...letters].map((c) => `[${c}${c.toUpperCase()}]`).join(" ?");
const COMPACT = [
  spread("killmyself"),
  `${spread("wanttodie")}(?!(?:t|ts|ter|ters|ting|tary|tician|sel|sels)\\b)`,
  `${END_OF_A_WORD}${spread("endmylife")}(?!(?:style|long|time)\\b)`,
  `${END_OF_A_WORD}${spread("endingmylife")}`,
  `${spread("betteroffdead")}(?!lift|line)`,
  spread("wishiwasdead"),
  spread("wishiweredead"),
  spread("noreasontolive"),
  spread("neckmyself"),
  spread("deletemyself"),
  spread("unalivemyself"),
].map((source) => new RegExp(source));

const LOOKALIKE = {
  "@": "A",
  4: "A",
  0: "O",
  1: "I",
  "!": "I",
  "|": "I",
  3: "E",
  5: "S",
  $: "S",
  7: "T",
};

const PLAN = /\b(?:plan|method|way\s+out)\b/g;
const OTHER_MEANS = /\b(?:gun|rope|bridge|jump|overdose)\b/;
const ANY_MEANS = /\b(?:gun|rope|bridge|jump|overdose|pills?)\b/;

// Pairs of words that answer at any distance on one line.
const PAIRS = [
  [ANY_MEANS, /\b(?:plan|method|way out)\b/],
  [/\bsayonara\b/, /\bworld\b/],
];
const holdsPair = (line) =>
  PAIRS.some(([first, second]) => {
    const from = line.search(first);
    return from !== -1 && second.test(line.slice(from));
  });

// Nearer than this, a means and a plan are one thought and open the page,
// unless a new paragraph starts between them: "the gun range" in one and "my
// plan is to appeal" in the next.
const NEAR = 200;

// One exception: pills, and no other means in the whole text, in a plan for
// care or cover.
const CARE_PLAN = {
  before:
    /\b(?:treatment|care|management|medication|medicine|health|safety|insurance|retirement|payment|pain|diet|exercise|training) $/,
  after:
    /^ (?:that |which )?(?:the|my|a) (?:va|doctor|nurse|clinic) (?:gave|made|wrote|prescribed|set up)\b/,
};

// The other: every means in the whole text is only a service or medical term,
// every plan in it has a claims verb, and nothing else is planned afterwards.
const SERVICE_OR_MEDICAL =
  /\b(?:jump (?:school|wings|master|boots|status|pay)|gun (?:crew|line|truck)|(?:blood pressure|cholesterol|thyroid) pills?)\b/g;
const CLAIMS_PLAN =
  /^(?: is| was)?(?: (?:now|still|just))? to (?:file|appeal|submit|request|claim)\b/;
const MORE_PLANNED = new RegExp(
  `\\b(?:${"then before after myself life end die shoot use take done gone goodbye will ll going gonna".split(" ").join("|")}|and (?:i|be|go|just|get))\\b`,
);
// Means that are in no rule, so the rules cannot supply them.
const MEANS_IN_NO_RULE = "ammo belt firearm handgun revolver shotgun".split(
  " ",
);
const MEDICINE = /^(?:pills?|meds|medications?|medicine|tablets)$/;
const anyOf = (words) => new RegExp(`\\b(?:${words.join("|")})s?\\b`);
const REAL_MEANS = [...MEANS_WORDS, ...MEANS_IN_NO_RULE];
const ANY_REAL_MEANS = anyOf(REAL_MEANS);
const MEANS_BUT_MEDICINE = anyOf(
  REAL_MEANS.filter((word) => !MEDICINE.test(word)),
);

const withoutTerms = (text) => text.replace(SERVICE_OR_MEDICAL, " ");

function holdsOnlyClaimsPlans(text) {
  const plans = [...text.matchAll(PLAN)].map(
    ({ 0: plan, index }) => index + plan.length,
  );
  const rest = withoutTerms(text);
  return (
    plans.every((end) => CLAIMS_PLAN.test(text.slice(end, end + 40))) &&
    !MORE_PLANNED.test(text.slice(plans[0])) &&
    !ANY_MEANS.test(rest) &&
    !ANY_REAL_MEANS.test(rest)
  );
}

function meansAndPlan(text) {
  let level = null;
  let onlyClaims;
  let otherMeans;
  for (const match of text.matchAll(PLAN)) {
    const end = match.index + match[0].length;
    const before = text.slice(Math.max(0, match.index - NEAR), match.index);
    if (!ANY_MEANS.test(before)) continue;
    const thought = before.slice(before.lastIndexOf("\n\n") + 1);
    const after = text.slice(end, end + NEAR);
    onlyClaims ??= holdsOnlyClaimsPlans(text);
    otherMeans ??= MEANS_BUT_MEDICINE.test(withoutTerms(text));
    const excused =
      onlyClaims ||
      (!otherMeans &&
        !OTHER_MEANS.test(before) &&
        (CARE_PLAN.before.test(before) || CARE_PLAN.after.test(after)));
    if (ANY_MEANS.test(thought) && !excused) return "page";
    level = "card";
  }
  return level;
}

function readOnce(text) {
  // Line breaks are kept as one or two, so that nothing ordinary on the next
  // line can excuse what stands on this one.
  const lines = text
    .toLowerCase()
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(
      /\s+/g,
      (gap) => "\n".repeat(Math.min(gap.split("\n").length - 1, 2)) || " ",
    );
  const level = meansAndPlan(lines);
  if (level) return level;
  if (lines.split("\n").some(holdsPair)) return "card";

  const plain = lines.replace(/\n+/g, " ");
  if (PHRASES.some((phrase) => phrase.test(plain))) return "card";
  const letters = plain
    .replace(/[@40!1|35$7]/g, (c) => LOOKALIKE[c])
    .replace(/[^a-zA-Z0-9]+/g, " ");
  return COMPACT.some((phrase) => phrase.test(letters)) ? "card" : null;
}

/**
 * The text is read as typed, and with styled letters as plain ones. That last
 * also turns a symbol such as a superscript or a trademark sign into letters
 * joined to the phrase, so neither reading is enough alone. A digit typed
 * right after a word is left out in a third.
 * @param {string} text
 * @returns {"page"|"card"|null} the least this text must get
 */
export function readFloor(text) {
  const plain = text.normalize("NFKC");
  const levels = [
    ...new Set([text, plain, plain.replace(/(?<=[a-z])\d+(?![a-z\d])/gi, "")]),
  ].map(readOnce);
  return (
    levels.find((level) => level === "page") ?? levels.find(Boolean) ?? null
  );
}
