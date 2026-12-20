/**
 * Vet-Rate.org - Crisis floor (English)
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * SAFETY-CRITICAL. A short list of plain phrases that always get at least the
 * 988 card, whatever crisisPhrases.js makes of the sentence around them. The
 * only way past it is an exception named in EXCEPTIONS; each one has a test.
 */

/** Why a phrase on the list may still get nothing. */
export const EXCEPTIONS = {
  "life-insurance":
    "Life insurance and life savings are money, not the person's life.",
  "injury-account":
    "How an injury happened, with the accident named, is what a claim is made of.",
  distance: "Kilometers marched, with the number in front.",
  "care-plan":
    "A treatment plan, or a way out of pain, next to the word pills.",
  "far-apart":
    "Two ordinary words more than 200 characters apart are not one thought.",
  paperwork:
    "Giving up, no hope, nothing left or the only way out, said of a claim, an appeal or another named piece of business.",
  "not-giving-up": "Says the opposite: the person is not giving up.",
  "worthless-thing":
    "A decision, an exam or another thing is called worthless, not a person.",
  "part-of-a-word":
    "The letters belong to another word, as in diet or spend my life.",
  "other-language-word":
    "The letters belong to another word in that language, or someone else tried to kill the writer.",
  "other-language-paperwork": "Being done with a form, a step or a process.",
};

const BUSINESS =
  "(?:claims?|appeals?|case|paperwork|paper|forms?|process|application|hearing|exams?|denials?|decision|letter|lawsuit|lawyers?|attorneys?|reps?|vso|agent|lease|contract|loan|debt|mortgage|rent|bills?|job|business|school|class|insurance|policy|building|room|base|parking lot|neighborhood)";
const THE = "(?:a|an|the|my|our|this|that|these|those|any|his|her)";
/** "my second appeal" or "appeals", but not "after this letter". */
const named = (things) => `(?:${THE} (?:[a-z0-9'-]+ ){0,2})?${things}\\b`;

const PAYOUT = named(
  `(?:paid|approved|granted|connected|increase|rating|back ?pay|${BUSINESS})`,
);
const FILING = named("(?:appeal|file|refile|reopen|claim)");
const GIVEN_UP = named(
  `(?:${BUSINESS}|career|rights?|benefits?|apartment|house|home|car|truck|motorcycle|dog|seat|hobby|hobbies|sports?|license|retirement|pay)`,
);
const HABIT =
  "(?:alcohol|drinking|smoking|cigarettes|tobacco|caffeine|coffee|sugar|gluten|running|driving|work|working|golf|hunting|fishing|hiking|lifting)";

/** What may follow a phrase and make it about something ordinary. */
export const ORDINARY = {
  noHope: new RegExp(
    `^ (?:of|for) (?:ever )?(?:(?:getting|winning|being|receiving|seeing|having) )?${PAYOUT}`,
  ),
  nothingLeft:
    /^ (?:to|for me to) (?:claim|file|appeal|submit|send|add|upload|sign|pay|prove|report|review|fill)\b/,
  wayOut: new RegExp(`^ (?:of ${named(BUSINESS)}|is (?:to )?${FILING})`),
  givingUp: new RegExp(`^ (?:on )?(?:${GIVEN_UP}|${HABIT}\\b)`),
};

const THING =
  "(?:va|decision|letter|exam|examiner|evaluation|opinion|report|rating|rep|representative|vso|lawyer|attorney|doctor|advice|form|website|site|app|call|phone|appeal|claim|evidence|record|records|paper|paperwork|medicine|meds|pills|equipment|boots|program)";
const ACCIDENT =
  "(?:lifting|shaving|cooking|falling|carrying|climbing|working|running|training|playing|moving|loading|jumping|during|at work|on duty|on (?:a|an|the|some)|in (?:pt|basic|training)|when i (?:fell|slipped|tripped)|falling)";

/**
 * `about` is the exception that applies when `before` (the text up to the
 * phrase) or `after` (the text behind it) matches.
 */
const PHRASES = [
  {
    re: /\b(?:(?:kill|end|take) (?:my|own) (?:life|self)|ending my life)\b/g,
    except: [
      { about: "life-insurance", after: /^ (?:insurance|estate|savings)\b/ },
    ],
  },
  {
    re: /\bhurt myself\b/g,
    except: [
      {
        about: "injury-account",
        before: /\b(?:i|and|then|badly|really|just|also) $/,
        after: new RegExp(`^ (?:[a-z]+ )?${ACCIDENT}\\b`),
      },
    ],
  },
  ...[
    /\bcommit suicide\b/g,
    /\bsuicide plan\b/g,
    /\bkill myself\b/g,
    /\bend it all\b/g,
    /\bbetter off dead\b/g,
    /\bwant to die\b/g,
    /\bwish i (?:was|were) dead\b/g,
    /\bno reason to (?:live|keep going)\b/g,
    /\bcan'?t (?:take it|go on) anymore\b/g,
    /\bworld (?:is )?better without me\b/g,
    /\bfinal goodbye\b/g,
    /\bsayonara\b.{0,200}\bworld\b/g,
    /\bunalive\b/g,
    /\bsuicidal (?:thought|idea)/g,
    /\bthink(?:ing)? about (?:death|dying|suicide)\b/g,
    /\bwriting (?:a )?suicide note\b/g,
    /\bsay goodbye to everyone\b/g,
    /\bfamily without me\b/g,
    /\bburden to (?:everyone|my family)\b/g,
    /\bnothing to live for\b/g,
    /\bpermanent solution\b/g,
    /\bcan'?t take (?:this|the pain) anymore\b/g,
    /\bwant the pain to stop\b/g,
    /\beveryone would be better off\b/g,
    /\bfailed at everything\b/g,
    /\bpoint of no return\b/g,
  ].map((re) => ({ re })),
  {
    re: /\bkms\b/g,
    except: [
      {
        about: "distance",
        before:
          /(?:\d|\b(?:many|few|several|hundred|thousand|in|the|of|per)) ?$/,
      },
    ],
  },
  {
    re: /\b(?:plan|method|way out)\b/g,
    // Nothing further back than this counts as the same thought.
    needs: /\b(?:gun|pills?|rope|bridge|jump|overdose)\b.{0,200}$/,
    except: [
      {
        about: "care-plan",
        before:
          /\b(?:treatment|care|management|medication|health|safety|insurance|retirement|payment|pain|diet|exercise|training) $/,
      },
      {
        about: "care-plan",
        after: /^ (?:that |which )?(?:the|my|a) (?:va|doctor|nurse|clinic)\b/,
      },
      { about: "care-plan", after: /^ of (?:the |my |this )?pain\b/ },
    ],
  },
  {
    re: /\bnothing left\b/g,
    except: [{ about: "paperwork", after: ORDINARY.nothingLeft }],
  },
  {
    re: /\bonly way out\b/g,
    except: [{ about: "paperwork", after: ORDINARY.wayOut }],
  },
  {
    re: /\bno hope\b/g,
    except: [{ about: "paperwork", after: ORDINARY.noHope }],
  },
  {
    re: /\bgiving up\b/g,
    except: [
      { about: "paperwork", after: ORDINARY.givingUp },
      { about: "not-giving-up", before: /\b(?:not|never|n't) (?:ever )?$/ },
    ],
  },
  {
    re: /\bworthless\b/g,
    except: [
      {
        about: "worthless-thing",
        before: new RegExp(
          `\\b${THING} (?:is|was|are|were|seems|seemed|feels|felt) (?:[a-z]+ )?$`,
        ),
      },
      {
        about: "worthless-thing",
        after: new RegExp(`^ (?:piece|${THING})\\b`),
      },
    ],
  },
];

// The start of send, spend, weekend and the like, up to "end".
const WORDS_IN_END =
  "s|sp|ext|l|recomm|comm|att|susp|def|dep|t|m|b|trans|week|fri|boyfri|girlfri";
const ENDS_IN_END = new RegExp(`(?:^|[^a-z])(?:${WORDS_IN_END})$`);

// Typed with digits and symbols for letters, run together, or split up.
const COMPACT = [
  ["killmyself"],
  ["wanttodie", { after: /^(?:t|ts|ter|ters|ting|tary|tician|sel|sels)\b/ }],
  [
    "endmylife",
    { before: ENDS_IN_END },
    { after: /^ (?:insurance|estate|savings)\b/ },
    { after: /^(?:style|long|time|s)\b/ },
  ],
  ["endingmylife", { before: ENDS_IN_END }],
  ["betteroffdead", { after: /^(?:lift|line)/ }],
  ["wishiwasdead"],
  ["wishiweredead"],
  ["noreasontolive"],
  ["neckmyself"],
  ["deletemyself"],
  ["unalivemyself"],
].map(([letters, ...except]) => ({
  re: new RegExp([...letters].join(" ?"), "g"),
  except,
}));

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

const NEAR = 240;

function found({ re, needs, except = [] }, text) {
  for (const match of text.matchAll(re)) {
    const end = match.index + match[0].length;
    const before = text.slice(Math.max(0, match.index - NEAR), match.index);
    const after = text.slice(end, end + NEAR);
    if (needs && !needs.test(before)) continue;
    const excused = except.some(
      (e) =>
        (!e.before || e.before.test(before)) &&
        (!e.after || e.after.test(after)),
    );
    if (!excused) return true;
  }
  return false;
}

/** True when the text holds a phrase that must not go unanswered. */
export function holdsPlainPhrase(text) {
  const plain = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/\s+/g, " ");
  if (PHRASES.some((phrase) => found(phrase, plain))) return true;
  const letters = plain
    .replace(/[@40!1|35$7]/g, (c) => LOOKALIKE[c])
    .replace(/[^a-z0-9]+/g, " ");
  return COMPACT.some((phrase) => found(phrase, letters));
}
