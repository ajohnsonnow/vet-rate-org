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

// Typed with digits and symbols for letters, run together, or split up.
const spread = (letters) => [...letters].join(" ?");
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
  "@": "a",
  4: "a",
  0: "o",
  1: "i",
  "!": "i",
  "|": "i",
  3: "e",
  5: "s",
  $: "s",
  7: "t",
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

// The one exception: pills, and no other means, in a plan for care or cover.
const CARE_PLAN = {
  before:
    /\b(?:treatment|care|management|medication|medicine|health|safety|insurance|retirement|payment|pain|diet|exercise|training) $/,
  after:
    /^ (?:that |which )?(?:the|my|a) (?:va|doctor|nurse|clinic) (?:gave|made|wrote|prescribed|set up)\b/,
};

function meansAndPlan(text) {
  let level = null;
  for (const match of text.matchAll(PLAN)) {
    const end = match.index + match[0].length;
    const before = text.slice(Math.max(0, match.index - NEAR), match.index);
    if (!ANY_MEANS.test(before)) continue;
    const thought = before.slice(before.lastIndexOf("\n\n") + 1);
    const excused =
      !OTHER_MEANS.test(before) &&
      (CARE_PLAN.before.test(before) ||
        CARE_PLAN.after.test(text.slice(end, end + NEAR)));
    if (ANY_MEANS.test(thought) && !excused) return "page";
    level = "card";
  }
  return level;
}

/**
 * @param {string} text
 * @returns {"page"|"card"|null} the least this text must get
 */
export function readFloor(text) {
  // Line breaks are kept as one or two, so that nothing ordinary on the next
  // line can excuse what stands on this one.
  const lines = text
    .normalize("NFKC")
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
    .replace(/[^a-z0-9]+/g, " ");
  return COMPACT.some((phrase) => phrase.test(letters)) ? "card" : null;
}
