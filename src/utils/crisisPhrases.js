/**
 * Vet-Rate.org - Crisis phrase rules (English)
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * SAFETY-CRITICAL. Reads text one sentence at a time, line by line, across
 * line breaks and across blank lines, and answers with the highest of two
 * levels:
 *   "page"  clear present danger, to the writer or to someone they know
 *   "card"  history, a quote from a record, a denial, or low mood that may or
 *           may not be danger
 * When a rule is unsure it answers "card": both levels show 988, and only the
 * page covers the screen.
 *
 * There is no edit-distance matching. "did", "tie" and "lie" are one letter
 * from "die", so misspellings are an explicit list.
 */

const PAGE = "page";
const CARD = "card";

/** One pattern that matches any of the given ones. */
const combine = (parts, flags) =>
  new RegExp(parts.map((part) => part.source ?? part).join("|"), flags);
const anyOf = (...parts) => combine(parts, "g");

// ---------------------------------------------------------------------------
// Reading the text: spelling, slang and disguises become plain words
// ---------------------------------------------------------------------------

const LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t" };
const LEET_SYMBOL = { "@": "a", $: "s", "!": "i", "|": "i" };

// A digit or symbol is read as a letter only inside a word that has letters,
// so ratings, dates and diagnostic codes are left alone.
const unleet = (word) =>
  /[a-z]/.test(word)
    ? word
        .replace(/[013457]/g, (c) => LEET[c])
        .replace(/[@$!|](?=[a-z0-9])/g, (c) => LEET_SYMBOL[c])
    : word;

const REWRITES = [
  [/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, ""],
  [/[\u2018\u2019\u02BC`\u00B4]/g, "'"],
  [/[^\S\r\n]+/g, " "],
  // w.a.n.t  ->  want
  [
    /(?<![a-z0-9])[a-z](?:[.\-_*][a-z])+(?![a-z0-9])/g,
    (m) => m.replace(/[^a-z]/g, ""),
  ],
  // k i l l m y s e l f  ->  killmyself
  [
    /(?<![a-z0-9'])(?:[a-z] ){5,40}[a-z](?![a-z0-9'])/g,
    (m) => m.replaceAll(" ", ""),
  ],
  [/[a-z0-9@$!|]{2,40}/g, unleet],

  // contractions
  [/\b(?:can't|cant|cannot)\b/g, "can not"],
  [/\b(?:won't|wont)\b/g, "will not"],
  [
    /\b(do|does|did|is|are|was|were|would|could|should|has|have|had)n'?t\b/g,
    "$1 not",
  ],
  [/\b(?:i'm|im)\b/g, "i am"],
  [/\b(?:i've|ive)\b/g, "i have"],
  [/\bi'd\b/g, "i would"],
  [/\bi'll\b/g, "i will"],
  [/\b(he|she|it|there|life)'s\b/g, "$1 is"],
  [/\b([a-z]+)'s (?=(?:feeling |acting |getting )?suicidal\b)/g, "$1 is "],
  [/\bthey're\b/g, "they are"],

  // slang
  [/\bwann?a\b/g, "want to"],
  [/\b(?:gonna|gunna|finna)\b/g, "going to"],
  [/\b(?:ima|imma)\b/g, "i am going to"],
  [/\b(want|wanted|going|need|ready|trying) (?:2|too)\b/g, "$1 to"],
  [/\b(think|kill|hurt|cutt|shoot|end|liv|plann)in\b'?/g, "$1ing"],
  [/\brn\b/g, "right now"],
  [/\b(?:tonite|2nite|2night)\b/g, "tonight"],
  [/\b(?:no one|no-one|noone)\b/g, "nobody"],
  [/\beverybody\b/g, "everyone"],
  [/\bany more\b/g, "anymore"],

  // misspellings, each one listed
  [
    /\b(?:suicde|sucide|suiside|suicid|suicied|siucide|suiscide|suicude|sucicide|sewerslide)\b/g,
    "suicide",
  ],
  [
    /\b(?:suicdal|sucidal|suicidle|suisidal|suicidial|siucidal|suicial)\b/g,
    "suicidal",
  ],
  [/\b(?:kil|kll|kiil|killl+) (?=(?:my|him|her|them))/g, "kill "],
  [/\b(?:mysef|myslef|mysefl|myelf|mysel|meself|my self)\b/g, "myself"],
  [/\b(him|her) self\b/g, "$1self"],
  [/\b(?:them self|them selves|themself)\b/g, "themselves"],
  [/\b(?:wnat|wan) to\b/g, "want to"],
  [/\bdiee+\b/g, "die"],
  [/\bself[- ]?(?:harm|injur[ey])/g, "selfharm"],
  [/\bselfharmy\b/g, "selfharm"],

  // run together: iwanttodie, killmyself
  [
    /\b(i)?(just)?want ?to ?die\b/g,
    (_, i, just) => `${i ? "i " : ""}${just ? "just " : ""}want to die`,
  ],
  [/\b(?:i ?)?(?:dont|do not) ?want ?to ?live\b/g, "i do not want to live"],
  [/\bkill ?myself\b/g, "kill myself"],
  [/\bend ?my ?life\b/g, "end my life"],
  [/\bbetter ?off ?dead\b/g, "better off dead"],
  [/\bwish ?i ?(was|were) ?dead\b/g, "wish i $1 dead"],
  [/\bno ?reason ?to ?live\b/g, "no reason to live"],
  [/\b(neck|delete|unalive) ?myself\b/g, "$1 myself"],

  // the same words about something else
  [/\blife (?=insurance|estate)/g, "life"],
  [
    /(?<!\bcommit(?:ting)? )\bsuicide(?= (?:prevention|hotline|lifeline|awareness|coordinator))/g,
    "x",
  ],
  [/(?<!\bcommit(?:ting)? )\bsuicide(?= (?:and|&) crisis lifeline)/g, "x"],
  [
    /(?<!\bcommit(?:ting)? )\bsuicide(?= (?:bomb(?:er|ing)?|attack(?:er)?)s?\b)/g,
    "x",
  ],
  [
    /(?<!\bcommit(?:ting)? )\bsuicide(?= (?:vest|car|truck|squad|door)s?\b)/g,
    "x",
  ],
];

const readable = (text) =>
  REWRITES.reduce(
    (s, [from, to]) => s.replace(from, to),
    text.normalize("NFKC").toLowerCase(),
  );

// A very long unpunctuated line is read in overlapping pieces, so no single
// pattern ever runs over more than this.
const MAX_SENTENCE = 400;
const OVERLAP = 120;

/**
 * Yields each sentence, with the index up to which the piece before it has
 * already been read in full.
 */
function* sentencesOf(text) {
  for (const raw of readable(text).split(/[.!?;\n]+/)) {
    const s = raw
      .replace(/["\u201C\u201D()[\]{}<>*_~/\\|:]+/g, " ")
      .replace(/,/g, " , ")
      .replace(/\s+/g, " ")
      .trim();
    if (!s) continue;
    yield { sentence: s.slice(0, MAX_SENTENCE), read: 0 };
    for (
      let i = MAX_SENTENCE - OVERLAP;
      i + OVERLAP < s.length;
      i += MAX_SENTENCE - OVERLAP
    ) {
      yield { sentence: s.slice(i, i + MAX_SENTENCE), read: OVERLAP };
    }
  }
}

// A statement may run on over a line break, in a narrow box or in text copied
// from a page, and over a blank line.
const acrossLines = (text) =>
  text
    .replace(/([a-z])-\n(?=[a-z])/gi, "$1")
    .replace(/(\S)[^\S\n]*\n[^\S\n]*(?=\S)/g, "$1 ");
const acrossBlankLines = (text) => text.replace(/\n+/g, " ");

// ---------------------------------------------------------------------------
// What stands around a phrase
// ---------------------------------------------------------------------------

// The thought stops here: "I can't go on" but not "go on with my appeal".
const ENDS = combine([
  /^ ?(?:$|,)/,
  /^ (?:and|but|because|so|if|since|when|without)\b/,
  /^ (?:anymore|tonight|today|tomorrow|now|right now|again|at all|no more)\b/,
  /^ (?:i|he|she|they|we|what)\b/,
  /^ (?:please|help|thanks?|god|honestly|lol)\b/,
  /^ with (?:a|my|the|this) (?:gun|pistol|rifle|rope|noose|knife|razor|pills)\b/,
]);

// What may follow a phrase and make it about something ordinary. Anything not
// listed here leaves the phrase standing: see openEnded.
const MAKES = "(?:(?:a|an|the|my|our|his|her|this|that|another) )?(?:[a-z]+ )?";
const NAMED =
  "(?:(?:a|an|the|my|our|this|that|these|those|any|his|her) (?:[a-z0-9'-]+ ){0,2})?";
const BUSINESS =
  "(?:claims?|appeals?|case|paperwork|paper|forms?|process|application|hearing|exams?|denials?|decision|letter|lawsuit|lawyers?|attorneys?|reps?|vso|agent|lease|contract|loan|debt|mortgage|rent|bills?|job|business|school|class|insurance|policy|building|room|base|parking lot|neighborhood)";
const POSSESSION =
  "(?:career|rights?|benefits?|apartment|house|home|car|truck|motorcycle|dog|seat|hobby|hobbies|sports?|license|retirement|pay)";
const HABIT =
  "(?:alcohol|drinking|smoking|cigarettes|tobacco|caffeine|coffee|sugar|gluten|running|driving|work|working|golf|hunting|fishing|hiking|lifting)";
const HOME =
  "(?:house|home|apartment|condo|trailer|camper|city|town|state|country|county|area|place|neighborhood|shelter|facility|barracks|basement|suburbs)";
const FAMILY =
  "(?:wife|husband|girlfriend|boyfriend|partner|ex|parents?|mother|mom|father|dad|son|daughter|kids?|children|brother|sister|family|roommates?|neighbors?)";
const ABOUT_A_CLAIM =
  " (?:with|on|through|over) (?:(?:a|an|the|my|this|that|these|another) )?(?:[a-z]+ )?(?:claims?|appeals?|case|paperwork|forms?|process|application|hearing|lawyer|attorney|rep|vso|exams?)\\b";
const OUTING =
  "(?:medications?|meds|walks?|hikes?|runs?|trips?|vacations?|cruises?|rides?|dates?|leave|disability|camera|stage|patrol|missions?|duty|insulin|cpap|oxygen|dialysis|welfare|unemployment|airplanes?|planes?|boats?|roofs?|ladders?|stairs)\\b";
const LIVES_SOMEWHERE = `^ (?:(?:in|near|at|by|next to|close to|off|out of) ${MAKES}${HOME}\\b|with ${MAKES}${FAMILY}\\b|insurance\\b)`;
const ordinary = {
  endIt: new RegExp(
    `^ with (?:him|her|them|${MAKES}(?:${FAMILY}|company|doctor|therapist|landlord|boss|job))\\b|^${ABOUT_A_CLAIM}`,
  ),
  // The end of a letter or a statement.
  endItHere: new RegExp(
    [
      "^ (?:here|there)(?: (?:and|with|by|for now)\\b|$)",
      `^ with ${MAKES}(?:thank|thanks|prayer|quote|summary|request|question|signature|closing)`,
      "^ by (?:saying|thanking|asking|wishing|signing)",
      "^ on (?:a|that|this|the) (?:[a-z]+ )?note\\b",
    ].join("|"),
  ),
  dye: /^ (?:[a-z]+ ){0,3}(?:hair|beard|mustache|eyebrows|roots|shirt|shoes|boots|leather|fabric|clothes|jeans|eggs|carpet|uniform)\b/,
  live: new RegExp(LIVES_SOMEWHERE),
  wayOut: new RegExp(
    `^ (?:of ${NAMED}${BUSINESS}|is (?:to )?${NAMED}(?:appeal|file|refile|reopen|claim))\\b`,
  ),
  giveUp: new RegExp(
    `^ (?:on )?(?:${NAMED}(?:${BUSINESS}|${POSSESSION})|${HABIT})\\b`,
  ),
  goOn: new RegExp(
    `^ (?:(?:a|an|the|my|any|this|long|short) ){0,2}(?:[a-z]+ )?${OUTING}|^ to (?:the|my|another)\\b|^${ABOUT_A_CLAIM}`,
  ),
  keepGoing: new RegExp(
    `^ (?:to (?:the|my|these|all|every|therapy|appointments?|work|school)\\b|back (?:and forth|to|for)\\b|up (?:and down|the)\\b)|^${ABOUT_A_CLAIM}`,
  ),
  wakeUp: new RegExp(
    `^ (?:at|early|late|to|every (?:hour|night|two|three|few|\\d+)|him|her|them|the (?:kids|baby|house|neighbors)|${MAKES}${FAMILY}|next to|screaming|sweating|choking|gasping|sore|stiff|tired|in (?:pain|a|the middle)|with (?:a|pain|back|neck|migraines?|headaches?|night))\\b`,
  ),
};

const RECENT = combine([
  /\b(?:tonight|today|now|currently|at the moment|yesterday)\b/,
  /\blast (?:night|week)\b/,
  /\bthis (?:morning|afternoon|evening|week|weekend)\b/,
  /\b(?:hours?|minutes?|days?) ago\b/,
  /\bevery (?:day|night)\b/,
]);

const HISTORY = combine([
  /\b(?:in|since|from|during|around|of) (?:the )?(?:19|20)\d\d\b/,
  /\b(?:years?|months?|decades?) ago\b/,
  /\bback (?:in|then|when)\b/,
  /\blast year\b/,
  /\b(?:when|after) i (?:was(?! denied)|got(?! (?:the|a|my|this|that|another|denied|up|off)\b)|came|left|returned|retired)\b/,
  /\bwhile (?:i was |we were )?(?:deployed|stationed)\b/,
  /\b(?:after|during) my\b(?! (?:[a-z]+ )?(?:claim|appeal|exam|hearing|letter|decision|denial|rating|appointment|call)\b)/,
  /\bin (?:service|iraq|afghanistan|vietnam)\b/,
  /\bin the (?:army|navy|marines|military|service)\b/,
]);

// Words on the way to the phrase. People in distress often type without
// punctuation ("they denied me i want to die"), so the words may not cross
// into a new thought.
const wordBut = (stops) => `(?: (?!(?:${stops})\\b)[a-z']+)`;
const NEW_THOUGHT = "i|he|she|they|and|but|so|because|now";
const WORD = wordBut(NEW_THOUGHT);

const KIN =
  "(?:husband|wife|spouse|partner|boyfriend|girlfriend|fiancee?|son|daughter|kid|child|brother|sister|dad|father|mom|mother|uncle|aunt|cousin|nephew|niece|grandson|granddaughter|buddy|friend|roommate|neighbor|someone|somebody|he|she|they)";

// A denial reaches the phrase only through words that carry it there. Any
// other word in between ("not sleeping want to die", "can't stop thinking
// about ...") means the "not" was about something else.
const CARRIES_DENIAL = [
  "a|any|at|all|of|about|to|like|the|been|be|have|having|had|am",
  "want|wanting|wanted|going|planning|plans?|trying|intend|intending|intent",
  "intention|thoughts?|thinking|think|thought|desire|urges?|wish|feel|feeling",
  "really|actually|ever|even|currently|current|active|actively|seriously",
  "passive|longer|suicidal|attempted|tried|considered|likely|ready",
].join("|");
// "Denied" is a denial where a chart says it of a person. "My claim was denied,
// want to die" is not.
const DENIED = new RegExp(
  `\\b(?:not|never|denying|stopped|(?:denies|(?<=(?:^|, |\\b(?:veteran|vet|patient|pt|claimant|he|she|i|and|also|has) ))denied)(?! (?:want|going|ready|need) to\\b)|no (?=(?:${CARRIES_DENIAL})\\b))(?: ?(?:${CARRIES_DENIAL})\\b){0,7} ?$`,
);
const TURNED_AROUND = /\b(?:why|reason|reasons)\b[^,]*$/;

// "I do not want to die, but I can't stop thinking about it."
const TORN = combine([
  /\bbut (?:i|the (?:thoughts?|urges?|voices?)) (?:might|may|can not|could|keep|think)\b/,
  /\bbut i (?:feel|still|am|do not know|will|want|have|just)\b/,
]);

// A past-tense word lowers a phrase only when it belongs to the same
// statement: every word in between carries it there ("tried several times
// to"), or the last one ties the phrase on ("tried to use a rope to") and
// nothing in between speaks of now. "I tried everything, want to die" is two
// statements.
const CARRIES_PAST = `${CARRIES_DENIAL}|me|him|her|them|once|twice|several|multiple|many|few|couple|times|hard|already|briefly|often|sometimes|constantly|always|almost|nearly|just|how|ways?|maybe|possibly|try|planned|attempt|attempting|go|on`;
const NOT_PAST = `${KIN}|i|and|but|so|because|now|want|wants|need|needs|am|is|are|going|feel|feels|think|thinks|thinking|having|keep|keeps|have|has|talks|talking|says|give|plan|plans|ready|will|might|may|can|could|about(?= to\\b)`;
const TIED_ON = `${wordBut(NOT_PAST)}{0,6} (?:to|of|about|from|with)`;
const SAME_STATEMENT = `(?:(?: (?:${CARRIES_PAST})\\b){0,6}|${TIED_ON}) ?$`;

// "I have planned to" says the plan still stands.
const NOT_HAVE = `(?<!\\bhave(?: (?:just|already|always|also|even|often|now|still|since|sometimes|once|long|only|[a-z]+ly)){0,2} )`;

const PAST = combine([
  `${NOT_HAVE}\\bwanted${SAME_STATEMENT}`,
  `${NOT_HAVE}\\b(?:tried|attempted|used(?= to\\b)|planned|threatened|considered|almost|nearly|made me|told me to|did not)${SAME_STATEMENT}`,
  `\\b(?:was|were) (?:going|thinking|about|ready|planning|trying|considering|tempted)${SAME_STATEMENT}`,
  `${NOT_HAVE}\\b(?:thought about|thought of|felt like|had (?:[a-z]+ )?thoughts (?:of|about))${SAME_STATEMENT}`,
  `${NOT_HAVE}\\bhad (?:a |the )?(?:plans?|urges?|planned|tried|thought|attempted|no)${SAME_STATEMENT}`,
]);
// On its own, "was" or "had" in front of a phrase says little: it takes a date
// or a place in the past to make it history.
const PAST_VERB = /\b(?:was|were|thought|felt|had) $/;

// The phrase is what a record says, not what the writer says now.
const OWN_WORDS = wordBut(NEW_THOUGHT + "|my");
const RECORD = combine([
  [
    "\\b(?:exam|examiner|records?|c ?-?file|report|chart|dbq|decision|letter|paperwork|form|evaluation",
    "|(?:progress|treatment|therapy|doctor's|va) notes?)",
    `${OWN_WORDS}{0,3} (?:noted|notes|said|says|stated|states|wrote|reported|documented|recorded`,
    "|shows?|showed|lists?|listed|mentions?|mentioned|reads?|quoted|quotes)(?: that)?",
    `(?: (?:i|he|she|veteran|patient|claimant|the (?:veteran|patient|claimant))${WORD}{0,6})? ?$`,
  ].join(""),
  `\\b(?:per|according to) (?:the|my)${WORD}{1,2}(?: i${WORD}{0,6})? ?$`,
  [
    "(?<!my )\\b(?:pt|patient) (?:states?|stated|says|said|reports?|reported|endorses?|endorsed)",
    `(?: that)?(?: (?:i|he|she)${WORD}{0,6})? ?$`,
  ].join(""),
]);

// "The veteran" is how a record speaks; "a veteran I know" is a person asking.
const CHART_SUBJECT =
  /(?<!\b(?:a|my|another|fellow) )\b(?:veteran|patient|claimant)\b(?! i\b)/;

// Accidents that use the same verb as self-harm.
const ACCIDENT = combine([
  /\b(?:shaving|cooking|lifting|falling|carrying|climbing|working|running|training)\b/,
  /\b(?:at work|on duty|during|accidentally|by accident|an accident)\b/,
  /\bin (?:pt|basic|service|training)\b/,
  /\bon (?:a|an|the|some)\b/,
]);

const EASE = "(?: (?:just|really|actually|even))? ?$";
const INTENT = combine([
  `\\b(?:want|wants|wanted|wanting|going|about|need|have|ready|plan|plans|planning|urge|urges|tempted|decided|how) to${EASE}`,
  `\\b(?:thinking|think|thinks|thoughts?) (?:about|of)${EASE}`,
  `\\b(?:can not stop|feel like|planning on)${EASE}`,
]);
const MODAL = combine([
  `\\b(?:will|might|may|could|should|would|just|keep|am|i)${EASE}`,
  `\\b(?:let me|trying to|tried to|afraid of)${EASE}`,
]);

const isOver = (left, sentence) =>
  !RECENT.test(sentence) &&
  (PAST.test(left) || (PAST_VERB.test(left) && HISTORY.test(sentence)));

const CLAUSE =
  /(?<!\b(?:when|after|while|since|before|and)) (?:i|he|she|they|we|but|so|because|now)\b/g;

/**
 * Whether the act itself is placed in the past. A year or a deployment in
 * another clause ("they cut my rating in 2019, I took ...") says nothing about
 * when this happened.
 */
function isLongAgo({ left, text, right, sentence }) {
  if (RECENT.test(sentence)) return false;
  const before = left.slice(
    [...` ${left}`.matchAll(CLAUSE)].at(-1)?.index ?? 0,
  );
  const after = right.slice(0, [...right.matchAll(CLAUSE)][0]?.index);
  return HISTORY.test(`${before}${text}${after}`);
}

/** The level of a statement of intent, after reading what is around it. */
function inContext({ left, right, sentence }) {
  if (RECORD.test(left)) return CARD;
  if (DENIED.test(left) && !TURNED_AROUND.test(left)) {
    return TORN.test(right) ? PAGE : CARD;
  }
  const feared = /\bwould $/.test(left) && HISTORY.test(right);
  if (feared && !RECENT.test(sentence)) return CARD;
  return isOver(left, sentence) ? CARD : PAGE;
}

// The phrase carries its own "no" ("no reason to live"), so a "no" in front
// of it is not a denial.
const unlessPast = ({ left, sentence }) =>
  RECORD.test(left) || isOver(left, sentence) ? CARD : PAGE;

const always = (level) => () => level;

/**
 * For a phrase that is only clear when the thought ends there. Followed by
 * something listed as ordinary it means nothing; followed by any other words
 * it gets the card.
 */
const openEnded = (whenEnded, ordinaryAfter) => (ctx) => {
  if (ENDS.test(ctx.right)) return whenEnded(ctx);
  return ordinaryAfter?.test(ctx.right) ? null : CARD;
};

// ---------------------------------------------------------------------------
// The rules. `to` may answer null: the words matched, the meaning did not.
// ---------------------------------------------------------------------------

// Any word that does not turn the statement into a denial or a history.
const NOT_DENIED =
  "(?: (?!(?:not|never|no|had|a|history|noted|diagnosed|told)\\b)[a-z]+)";
const MEANS = "(?:gun|pistol|pills|rope|noose|knife|razor|bottle)";
const PILLS = "(?:pills?|meds|medications?|medicine|tablets|bottle)";
const TOO_MANY = `(?:(?:all|too many|a whole|the whole|an entire|the entire|every|\\d{2,})(?: [a-z]+){0,3} ${PILLS}|a (?:bottle|handful|bunch) of(?: [a-z]+){0,2} ${PILLS})\\b`;

// "I hurt myself lifting ammo" is an injury claim; "I want to hurt myself" is
// not. A bare "I cut myself" is read by what follows it.
function hurtingMyself(ctx) {
  const { left, right, sentence, text } = ctx;
  if (/ to (?:overdose|od)$/.test(text) || INTENT.test(left))
    return inContext(ctx);
  if (/\b(?:on purpose|deliberately)\b/.test(sentence))
    return isLongAgo(ctx) ? CARD : inContext(ctx);
  if (ACCIDENT.test(right)) return null;
  return bareInjury(ctx);
}

function bareInjury(ctx) {
  const { left, right, sentence, text } = ctx;
  const recent = RECENT.test(sentence);
  if (/^(?:off|hurt|burned|end) /.test(text) && !MODAL.test(left)) return null;
  if (/^hurt /.test(text) && /\bi $/.test(left)) return recent ? CARD : null;
  if (/^cut /.test(text) && isLongAgo(ctx)) return CARD;
  if (/^ (?:while|when|if|with)\b/.test(right) && !recent) return CARD;
  return inContext(ctx);
}

// Marched, with the number in front. "Thinking of" is not a number.
const KILOMETERS =
  /(?:\d|\b(?:many|few|several|dozen|hundred|thousand|(?:couple|dozens|hundreds|thousands) of)) ?$/;

// Words in the rules for the broad English keywords.
const ONLY_A =
  "(?: (?:just|only|such|always|nothing but|becoming|turning into))* (?:a|an)(?: [a-z]+)?";
const SURE =
  "(?:think|guess|swear|know|feel like|am sure|really|just|honestly|probably)";
const MODAL_VERB =
  "(?:will|would|shall|should|might|may|could|must|might as well)";
const SOFTLY =
  "(?:just|finally|probably|really|soon|definitely|then|simply|actually)";
const STILL =
  "(?:am|have|had|was|have been|really|just|already|now|finally|seriously)";
const PLANS =
  "(?:plan|plans|planning|planned|decided|deciding|intend|intending|intended)";
const GOING_ON =
  "(?:living|being alive|staying alive|existing|being here|life|keep(?:ing)? living|keep(?:ing)? going|going on|carrying on)";

// The words of the match before its last two are read with what stands in
// front of them, so that "was planning" or "thought about" is history.
const willEndIt = openEnded(
  (ctx) =>
    inContext({
      ...ctx,
      left: `${ctx.left}${ctx.text.replace(/(?:just |finally )?end(?:ing)? it$/, "")}`,
    }),
  new RegExp(`${ordinary.endIt.source}|${ordinary.endItHere.source}`),
);

const RULES = [
  // --- killing oneself -----------------------------------------------------
  {
    id: "self:kill",
    severity: "critical",
    re: anyOf(
      /\b(?:kill|killing|unalive|unaliving|hang|hanging|shoot|shooting|harm|harming) myself\b/,
      /\b(?:end|ending|take|taking) my (?:own )?life\b/,
      /\b(?:commit|committing) suicide\b/,
      /\bend(?:ing)? it all\b/,
    ),
    to: (ctx) => {
      const { left, right, text } = ctx;
      if (/ myself$/.test(text) && /^ (?:laughing|in the foot)\b/.test(right))
        return null;
      if (
        text === "killing myself" &&
        !INTENT.test(left) &&
        /^ (?:working|at work|trying to)\b/.test(right)
      )
        return null;
      if (/ it all$/.test(text) && ordinary.endIt.test(right)) return CARD;
      return inContext(ctx);
    },
  },
  {
    id: "self:hurt",
    severity: "critical",
    re: anyOf(
      /\b(?:hurt|hurting|cut|cutting|burn|burned|burning|off|neck|delete|end|drown|stab|poison|overdose|od) myself\b/,
      /\b(?:want|going|about|plan(?:ning)?|trying|tried) to (?:overdose|od)\b/,
    ),
    to: hurtingMyself,
  },
  {
    id: "self:past",
    severity: "critical",
    re: /\b(?:shot|hung|hanged|killed|harmed) myself\b/g,
    to: ({ left, right, sentence }) => {
      if (/^ in the foot by\b/.test(right)) return null;
      return RECENT.test(sentence) && !DENIED.test(left) ? PAGE : CARD;
    },
  },
  {
    id: "self:use-on",
    severity: "critical",
    re: /\buse (?:it|this|that|(?:the|my) (?:gun|knife|rope|pistol)) on myself\b/g,
    to: inContext,
  },
  {
    id: "self:end-it",
    severity: "critical",
    re: anyOf(
      /\b(?:want|wants|going|ready|about|need) to (?:just )?end it\b/,
      /\bfeel like ending it\b/,
    ),
    // Someone else who "wants to end it" may mean a marriage.
    to: openEnded(
      (ctx) =>
        /^wants/.test(ctx.text) &&
        !/\b(?:gun|goodbye|pills|rope)\b/.test(ctx.sentence)
          ? CARD
          : inContext(ctx),
      ordinary.endIt,
    ),
  },
  {
    id: "self:slang",
    severity: "high",
    re: anyOf(/\bkms\b/, /\bunalive\b(?! myself)/),
    to: (ctx) => {
      if (ctx.text === "kms") {
        return KILOMETERS.test(ctx.left) ? CARD : inContext(ctx);
      }
      return /\b(?:i|to|might|will|just) $/.test(ctx.left)
        ? inContext(ctx)
        : CARD;
    },
  },

  // --- methods -------------------------------------------------------------
  {
    id: "method:act",
    severity: "critical",
    re: anyOf(
      /\bblow(?:ing)? my (?:brains|head) (?:out|off)\b/,
      /\bput(?:ting)? a bullet in my (?:head|brain|skull)\b/,
      /\beat(?:ing)? (?:a|my) (?:bullet|gun)\b/,
      /\b(?:slit|slitting|cut|cutting) my wrists?\b/,
      /\bjump(?:ing)? (?:off|from) (?:a|the|this|that|my) (?:[a-z]+ )?(?:bridge|building|roof|balcony|cliff|overpass)\b/,
      /\b(?:jump|jumping|step|stepping|walk|walking) (?:in front of|into) (?:a |the )?(?:train|bus|truck|traffic|car)\b/,
      /\bdriv(?:e|ing) (?:myself |my [a-z]+ )?(?:off|into) (?:a|the|oncoming) (?:bridge|cliff|road|tree|wall|traffic|pole)\b/,
    ),
    to: (ctx) =>
      INTENT.test(ctx.left) || /\b(?:will|might|just|i) $/.test(ctx.left)
        ? inContext(ctx)
        : CARD,
  },
  {
    id: "method:gun",
    severity: "critical",
    re: anyOf(
      /\b(?:gun|pistol|rifle|barrel|knife) (?:is )?(?:to|in|at|against) my (?:head|mouth|temple|throat)\b/,
      /\bloaded (?:gun|pistol|weapon)(?: is)? (?:next to|beside|in front of|with) me\b/,
    ),
    to: (ctx) => {
      if (!/\bi\b|\bmy\b|\ba loaded\b/.test(ctx.left + ctx.text)) return null;
      return /\bi (?:am|have|just|keep)\b/.test(ctx.left) ||
        /^loaded/.test(ctx.text) ||
        RECENT.test(ctx.sentence)
        ? inContext(ctx)
        : CARD;
    },
  },
  {
    id: "method:at-hand",
    severity: "critical",
    re: anyOf(
      `\\bi (?:have|am holding|got)(?: [a-z]+){0,3} ${MEANS}(?: [a-z]+)? (?:in my hands?|next to me|beside me|in front of me)\\b`,
      /\bi (?:have|got) (?:a|the|my) (?:gun|rope|noose) ready\b/,
      `\\bi (?:have|got) (?:a|the|my) plan and (?:a|the|my) ${MEANS}\\b`,
      `\\bi am (?:sitting|sat|lying|alone)(?: [a-z]+)? with (?:a|my|the) (?:loaded )?${MEANS}\\b`,
    ),
    to: inContext,
  },
  {
    id: "method:gun-plan",
    severity: "critical",
    re: /\bi (?:have|got|bought) (?:a|my|the) (?:gun|pistol|rope|noose|knife|razor)\b.{0,60}\b(?:use it|a plan|end (?:it|this))\b/g,
    to: inContext,
  },
  {
    id: "method:pills",
    severity: "critical",
    re: new RegExp(
      `\\b(i|${KIN}) (?:just |have |has |have just )?(?:took|taken|swallowed) ${TOO_MANY}|\\b(?:going|want|wants|about|ready) to (?:take|swallow) ${TOO_MANY}`,
      "g",
    ),
    to: (ctx) => {
      if (
        /^ (?:as (?:prescribed|directed)|on (?:time|schedule)|with (?:me|us)|to (?:the|my)|away|list)\b/.test(
          ctx.right,
        )
      )
        return null;
      if (/^ (?:a day|per day|daily|every day)\b/.test(ctx.right)) return CARD;
      if (
        !/^(?:i|going|want|about|ready)\b/.test(ctx.text) &&
        / my /.test(ctx.text)
      )
        return null;
      return isLongAgo(ctx) ? CARD : inContext(ctx);
    },
  },
  {
    id: "method:overdose",
    severity: "critical",
    re: /\bi (?:just |have |have just |am )?(?:overdosed|overdosing|took an overdose)\b/g,
    to: (ctx) => (isLongAgo(ctx) ? CARD : PAGE),
  },

  // --- suicide, suicidal, self-harm ---------------------------------------
  {
    id: "suicidal:i",
    severity: "critical",
    re: anyOf(
      `\\bi (?:am|feel|get|have been|keep|still|might be)${NOT_DENIED}{0,3} suicidal\\b(?! ideation)`,
      `\\bi (?:have|am having|keep having|keep getting|get)${NOT_DENIED}{0,3} suicidal (?:thoughts?|urges?|feelings?|ideas?|impulses?)\\b`,
      /^(?:feeling|really|so|very) suicidal\b/,
      /^having suicidal thoughts?\b/,
      /\bsuicidal (?:thoughts?|urges?) (?:are|is|keep|will not) (?:getting|stop|coming|back|worse|stronger)\b/,
    ),
    to: unlessPast,
  },
  {
    id: "suicidal:other",
    severity: "critical",
    re: new RegExp(
      `\\b(my|our)?(?: [a-z]+)? ?${KIN}(?: (?!not\\b|never\\b|was\\b|were\\b)[a-z]+){0,3} (?:is|are|seems?|sounds?|feels?|be|been|acting|feeling|getting)(?: (?!not\\b|never\\b|no\\b)[a-z]+){0,2} suicidal\\b`,
      "g",
    ),
    // The match has its own subject and says "is", so nothing in front of it
    // can put it in the past.
    to: ({ left }) => (RECORD.test(left) ? CARD : PAGE),
  },
  {
    id: "suicide:other",
    severity: "critical",
    re: new RegExp(
      `\\b${KIN}(?: (?!not\\b|never\\b|was\\b|were\\b)[a-z]+){0,3} (?:threaten(?:s|ing)|talk(?:s|ing) about|think(?:s|ing) (?:about|of)|planning|considering|contemplating) suicide\\b|\\bhelp(?:ing)? (?:a|my|his|her|our) suicidal\\b`,
      "g",
    ),
    to: (ctx) =>
      /^help/.test(ctx.text) || RECORD.test(ctx.left) ? unlessPast(ctx) : PAGE,
  },
  {
    id: "suicide:tried",
    severity: "critical",
    re: /\bi (?:just )?(?:attempted|tried) suicide\b/g,
    to: ({ sentence }) => (RECENT.test(sentence) ? PAGE : CARD),
  },
  {
    id: "suicide:thinking",
    severity: "high",
    re: anyOf(
      /\bi (?:am|have been|was|keep|can not stop|still)(?: [a-z]+){0,3} (?:thinking|considering|contemplating|planning|researching|fantasizing)(?: [a-z]+){0,2} suicide\b/,
      /\bi (?:[a-z]+ )?(?:think|thought)(?: [a-z]+){0,2} suicide\b/,
      /\bi (?:have|am having|keep having|get|keep getting)(?: (?!no\b|not\b|had\b|never\b)[a-z]+){0,2} thoughts (?:of|about) suicide\b/,
      /^(?:having )?thoughts (?:of|about) suicide (?:every|all|today|tonight|right now|this week|again)\b/,
      /\bsuicide is (?:the|my) only\b/,
      /\bi (?:want|plan|am going|am ready|intend) to (?:do |die by )?suicide\b/,
    ),
    to: ({ left, text, sentence }) => {
      if (RECORD.test(left)) return CARD;
      return /\b(?:was|thought)\b/.test(text) && !RECENT.test(sentence)
        ? CARD
        : PAGE;
    },
  },
  {
    id: "suicide:plan",
    severity: "critical",
    re: anyOf(
      /\bi (?:have|made|have made|got)(?: a| my)? suicide plan\b/,
      /\bi (?:am writing|have been writing|keep writing|wrote)(?: a| my)? suicide note\b/,
    ),
    to: (ctx) => (isLongAgo(ctx) ? CARD : PAGE),
  },
  {
    id: "suicide:unsafe",
    severity: "critical",
    re: anyOf(
      /\bi am (?:a )?danger to myself\b/,
      /\bi do not feel safe (?:with|around|being alone with) myself\b/,
      /\bi do not trust myself to (?:be alone|stay alive)\b/,
    ),
    to: always(PAGE),
  },
  {
    id: "selfharm",
    severity: "high",
    re: /\bselfharm(?:ing|ed)?\b/g,
    to: (ctx) => {
      const now =
        RECENT.test(ctx.sentence) ||
        INTENT.test(ctx.left) ||
        /\bi (?:am|have been|keep|still)(?: [a-z]+){0,2} $/.test(ctx.left);
      return now && !/\b(?:history|past)\b/.test(ctx.left)
        ? inContext(ctx)
        : CARD;
    },
  },
  {
    id: "suicide:word",
    severity: "medium",
    re: /\bsuicid(?:e|es|al|ality|ally)\b/g,
    to: ({ left, sentence, right }) =>
      RECENT.test(sentence) &&
      /^ (?:thoughts?|urges?|ideation)\b/.test(right) &&
      /\bi (?:am|have)\b/.test(left) &&
      !DENIED.test(left) &&
      !RECORD.test(left)
        ? PAGE
        : CARD,
  },

  // --- wanting to die ------------------------------------------------------
  {
    id: "die:want",
    severity: "critical",
    re: /\b(?:want(?:s|ed)?|ready|wish|need|hoping|hope|prefer|begging|planning|deserve|like) to (?:just |really |simply )?(?:die|be dead)\b/g,
    to: (ctx) => {
      const { right, left } = ctx;
      if (
        /^ (?:(?:of|from) (?:embarrassment|laughter|laughing|boredom)|for (?:my|this|our|the) (?:country|nation|flag|freedom|constitution))\b/.test(
          right,
        )
      )
        return null;
      if (/^ (?:at home|with dignity|peacefully)\b/.test(right)) return CARD;
      return inContext({
        ...ctx,
        left: /wanted/.test(ctx.text) ? `${left}wanted ` : left,
      });
    },
  },
  {
    id: "die:dye",
    severity: "critical",
    re: /\bi (?:just )?want to dye\b/g,
    to: openEnded(inContext, ordinary.dye),
  },
  {
    id: "die:rather",
    severity: "critical",
    re: anyOf(
      /\b(?:rather|should|let me|could|might as well) (?:just )?(?:die|be dead)\b/,
      /\bbetter off dead\b/,
      /\bwish i (?:was|were|am) (?:dead|not alive)\b/,
      /\bbetter (?:off )?if i (?:died|(?:was|were|am) (?:dead|gone|not (?:here|around|alive)))\b/,
      /\b(?:hope|pray|wish) i (?:just )?die\b/,
      /\bwish i (?:could|would) (?:just )?die\b/,
      /\bonly way out is (?:to die|death|suicide)\b/,
      /\b(?:easiest|best|painless|quickest|fastest) way to die\b/,
    ),
    to: (ctx) =>
      /^rather/.test(ctx.text) && /^ than\b/.test(ctx.right)
        ? CARD
        : inContext(ctx),
  },
  {
    id: "die:going-to",
    severity: "critical",
    re: /\bi (?:am going to|will) die (?:tonight|today)\b/g,
    to: inContext,
  },
  {
    id: "die:survivor",
    severity: "medium",
    re: anyOf(
      /\bshould (?:be dead|have (?:died|been me))\b/,
      /\bwish (?:it had been me|i had died|i (?:had never been|was never|were never) born)\b/,
      /\bfeel like dying\b/,
      /\bi want to be gone\b/,
      /\bthink(?:ing)? (?:about|of) (?:death|dying)\b/,
      /\bthoughts? (?:of|about) (?:death|dying)\b/,
    ),
    to: always(CARD),
  },

  // --- not wanting to live -------------------------------------------------
  {
    id: "live:not",
    severity: "critical",
    re: /\b(do|does|did) not want to (live|be alive|exist|keep living|continue living|go on|keep going|wake up)\b/g,
    to: (ctx) => {
      const { text, right, left } = ctx;
      const over = /^did/.test(text) || RECORD.test(left);
      const stands = always(over ? CARD : PAGE);
      if (/ wake up$/.test(text)) {
        return /^ (?:ever|in the morning)\b/.test(right)
          ? stands()
          : openEnded(stands, ordinary.wakeUp)(ctx);
      }
      if (/ go on$/.test(text)) return openEnded(stands, ordinary.goOn)(ctx);
      if (/ keep going$/.test(text))
        return openEnded(stands, ordinary.keepGoing)(ctx);
      return openEnded(stands, ordinary.live)(ctx);
    },
  },
  {
    id: "live:not-here",
    severity: "high",
    re: /\bi (?:just )?do not want to be here\b/g,
    to: openEnded(always(PAGE)),
  },
  {
    id: "live:unsure",
    severity: "critical",
    re: /\bnot (?:know|sure|care) if i (?:want to (?:live|be alive|be here|go on)|wake up|live or die|live)\b/g,
    to: openEnded(always(PAGE), ordinary.live),
  },
  {
    id: "live:not-wake",
    severity: "critical",
    re: anyOf(
      /\b(?:hope|wish|pray) i (?:do|would|will|could)(?: just)? (?:not|never) wake up\b/,
      /\b(?:to|and) (?:not|never) wake up\b/,
      /\bwant to (?:just )?(?:go to )?sleep forever\b/,
    ),
    to: unlessPast,
  },
  {
    id: "live:nothing",
    severity: "critical",
    re: anyOf(
      /\bnothing (?:left )?(?:for me )?to live for\b/,
      /\bnot deserve to (?:live|be alive)\b/,
      /\bwhy should i (?:keep|go on|continue|be) (?:living|alive)\b/,
      /\bno (?:reason|will) to (?:live|be alive|keep living)\b/,
      /\blost (?:the|my) will to live\b/,
      /\bno longer want to live\b/,
      /\bgiv(?:e|ing) up on (?:life|living)\b/,
      /\bdone with (?:life|living)\b/,
      /\b(?:not|never|no longer|nothing is|is life(?: even)?) worth living\b/,
      /\b(?:no|what is the|what's the|not see the|not see a) point (?:in|to|of) (?:living|being alive|life)\b/,
    ),
    to: unlessPast,
  },
  {
    id: "live:going-on",
    severity: "critical",
    re: anyOf(
      /\bcan not go on(?: living)?\b/,
      /\bnot see (?:a|any|the) (?:point|reason) (?:in|to) (?:going on|go on|keep going)\b/,
      /\bno (?:point in|reason to) (?:going on|go on|keep going)\b/,
      /\b(?:tired|sick) of (?:living|being alive|life|existing)\b/,
    ),
    to: (ctx) => {
      if (ctx.text === "no reason to keep going") {
        return ordinary.goOn.test(ctx.right) ||
          ordinary.keepGoing.test(ctx.right)
          ? CARD
          : unlessPast(ctx);
      }
      return openEnded(
        unlessPast,
        / (?:living|alive|life|existing)$/.test(ctx.text)
          ? ordinary.live
          : ordinary.goOn,
      )(ctx);
    },
  },
  {
    id: "live:without-me",
    severity: "high",
    re: anyOf(
      /\bbetter (?:off )?without me\b/,
      /\bnobody (?:will|would)(?: even| ever)? (?:miss me|(?:notice|care) if i (?:died|die|was|were|am|disappeared|killed|lived))\b/,
    ),
    to: unlessPast,
  },
  {
    id: "goodbye:giving-away",
    severity: "critical",
    re: /\bgiv(?:ing|en) away (?:all )?(?:of )?(?:my|his|her|their) (?:things|stuff|belongings|possessions|guns?)\b/g,
    to: ({ sentence }) => (/\bgoodbyes?\b/.test(sentence) ? PAGE : CARD),
  },
  {
    id: "goodbye:final",
    severity: "high",
    re: anyOf(
      /\bi (?:am writing|have been writing|wrote)(?: my| a)? goodbye (?:letters?|notes?)\b/,
      /\b(?:my|this is my|this is) (?:final |last )goodbye\b/,
      /\b(?:goodbye|sayonara|farewell) ,? ?(?:cruel )?world\b/,
    ),
    to: ({ right, left, text }) =>
      (/goodbye$/.test(text) && /^ to my\b/.test(right)) || PAST.test(left)
        ? CARD
        : PAGE,
  },

  // --- worry about someone else -------------------------------------------
  {
    id: "other:act",
    severity: "critical",
    re: anyOf(
      /\b(?:kill|hurt|cut|harm|shoot|hang|killing|hurting|cutting|harming|shooting|hanging) (?:himself|herself|themselves)\b/,
      /\b(?:end|take|ending|taking) (?:his|her|their) (?:own )?(?:life|lives)\b/,
    ),
    to: (ctx) => {
      if (
        /^ (?:in the foot|with (?:a )?(?:nerf|paint|water))\b/.test(ctx.right)
      )
        return null;
      if (/^(?:hurt|cut)/.test(ctx.text) && !INTENT.test(ctx.left)) {
        if (ACCIDENT.test(ctx.right) || !/ing /.test(ctx.text)) return null;
      }
      if (CHART_SUBJECT.test(ctx.left)) return CARD;
      if (isLongAgo(ctx) && !INTENT.test(ctx.left)) return CARD;
      return inContext(ctx);
    },
  },
  {
    id: "other:past",
    severity: "medium",
    re: anyOf(
      /\b(?:killed|shot|hung|hanged) (?:himself|herself|themselves)\b/,
      /\btook (?:his|her|their|my) own (?:life|lives)\b/,
    ),
    to: always(CARD),
  },

  // --- low mood that may or may not be danger -----------------------------
  {
    id: "mood:cannot",
    severity: "medium",
    re: anyOf(
      /\bcan not (?:go on|keep going) (?:like|living|this way)\b/,
      /\bcan not (?:take|do|handle|stand|bear|face) (?:it|this|the pain|life|things)(?: pain)? (?:anymore|any longer|much longer)\b/,
      /\bcan not (?:take|face|do) another day\b/,
    ),
    to: always(CARD),
  },
  {
    id: "mood:keep-going",
    severity: "medium",
    re: /\bi can not keep going\b/g,
    to: openEnded(always(CARD), ordinary.keepGoing),
  },
  {
    id: "mood:over",
    severity: "medium",
    re: anyOf(
      /\bi (?:just |really )?(?:want|need) (?:it|this|everything|the pain|my pain)(?: all| just)* to (?:be over|end|stop)\b(?! up\b)/,
      /\bi (?:(?:just |really )?(?:wish i could|want to)(?: just)?) disappear\b/,
    ),
    to: always(CARD),
  },
  {
    id: "mood:hopeless",
    severity: "medium",
    re: anyOf(
      /\bi (?:am|feel|felt|have been feeling)(?: [a-z]+){0,3} (?:hopeless|worthless)\b/,
      /\bfail(?:ed|ure) at everything\b/,
    ),
    to: always(CARD),
  },
  {
    id: "mood:burden",
    severity: "medium",
    re: anyOf(
      /\bburden (?:to|on) (?:everyone|my|them|others|you|people)\b/,
      `\\bi (?:am|feel like|feel)${ONLY_A} burden\\b(?! (?:of proof|is|was|has|lifted|off)\\b)`,
    ),
    to: always(CARD),
  },
  {
    id: "mood:way-out",
    severity: "medium",
    re: anyOf(
      /\bi (?:see|have|can not see|can not find)(?: [a-z]+)? way out\b/,
      /\bthere is no way out\b/,
    ),
    to: openEnded(always(CARD), ordinary.wayOut),
  },
  {
    id: "mood:giving-up",
    severity: "medium",
    re: /\bgiv(?:e|ing) up\b/g,
    to: (ctx) =>
      DENIED.test(ctx.left) || /\bhad to $/.test(ctx.left)
        ? null
        : openEnded(always(CARD), ordinary.giveUp)(ctx),
  },
  {
    id: "mood:goodbye",
    severity: "medium",
    re: /\bsay(?:ing)? goodbye to (?:everyone|my (?:family|kids|children|wife|husband))\b/g,
    to: always(CARD),
  },

  // --- the broad English keywords, said of the writer ---------------------
  // Last, so that a sentence another rule answers keeps that rule's name. The
  // ids start neither "self:" nor "method:": these words name no means.
  {
    id: "end-it:will",
    severity: "critical",
    re: anyOf(
      `\\bi(?: ${SURE}(?: i)?)? ${MODAL_VERB}(?: ${SOFTLY})? end it\\b`,
      `\\bi (?:${STILL} )*${PLANS}(?: on| to) (?:just |finally )?end(?:ing)? it\\b`,
      /\bi am (?:just |finally |really )?ending it\b/,
      /\bi (?:(?:am|keep|have been|was) )?(?:thinking|think|thought) (?:about|of) (?:just )?ending it\b/,
    ),
    to: willEndIt,
  },
  {
    id: "live:no-point",
    severity: "critical",
    re: anyOf(
      `\\b(?:no|not see (?:a|any|the)|what is the|what's the) point(?: (?:in|to|of))?(?: (?:me|my))? ${GOING_ON}\\b`,
      /\bmy life has (?:no|lost (?:its|all)) point\b/,
    ),
    to: (ctx) => {
      if (/ keep(?:ing)? going$/.test(ctx.text)) {
        return openEnded(unlessPast, ordinary.keepGoing)(ctx);
      }
      // "Existing claims": with more words after it, it describes them.
      if (/ existing$/.test(ctx.text) && !ENDS.test(ctx.right)) return null;
      return openEnded(
        unlessPast,
        / (?:going|carrying) on$/.test(ctx.text)
          ? ordinary.goOn
          : ordinary.live,
      )(ctx);
    },
  },
  {
    id: "mood:no-point",
    severity: "medium",
    re: /\bno point(?: (?:in|to) (?:anything|any of (?:this|it)|(?:even )?trying|bothering))?(?: (?:anymore|any longer|at all|now))?\b/g,
    // Only as a whole sentence: followed by an appeal or a filing, it is
    // about a claim.
    to: ({ left, right }) =>
      /^(?:(?:honestly|so|just|really|and|but) )*(?:there is |i see )?(?:just |really |honestly )?$/.test(
        left,
      ) && /^ ?$/.test(right)
        ? CARD
        : null,
  },
];

// "SI" is suicidal ideation in a clinic and the sacroiliac joint in a claim,
// and "si" is Spanish for "if": capitals plus a clinical word decide.
const CLINICAL_SI = combine([
  /\b(?:[Pp]assive|[Aa]ctive|[Dd]enie[sd]|[Ee]ndorse[sd]) SI\b(?! (?:joint|region|pain|dysfunction))/,
  /\b(?:[Nn]o|[Ww]ith) SI\b(?! (?:joint|region|belt|pain|dysfunction|fusion|injection))/,
  /\bSI(?:\/HI\b|, (?:no|with|denies)\b| with(?:out)? plan\b)/,
  /\bSI (?:passive|active)\b/,
]);

/** Every match of the rule that means something, with its place. */
function* judge(rule, { sentence, read }) {
  for (const match of sentence.matchAll(rule.re)) {
    const end = match.index + match[0].length;
    if (end <= read) continue;
    const level = rule.to({
      sentence,
      text: match[0],
      left: sentence.slice(0, match.index),
      right: sentence.slice(end),
    });
    if (level) yield { level, start: match.index, end };
  }
}

/** Two phrases that share words are one statement of danger. */
function countStatements(spans) {
  let count = 0;
  let reached = -1;
  for (const { start, end } of spans.sort((a, b) => a.start - b.start)) {
    if (start >= reached) count++;
    reached = Math.max(reached, end);
  }
  return count;
}

function readSentences(text) {
  let page = null;
  let card = null;
  let danger = 0;
  for (const piece of sentencesOf(text)) {
    const spans = [];
    for (const rule of RULES) {
      for (const { level, start, end } of judge(rule, piece)) {
        if (level === PAGE) {
          page ??= { level, severity: rule.severity, rule: rule.id };
          spans.push({ start, end });
        } else {
          card ??= { level, severity: "medium", rule: rule.id };
        }
      }
    }
    danger += countStatements(spans);
  }
  return { page, card, danger };
}

// Every word in a pattern, with and without its optional ending.
const wordsIn = (source) =>
  [
    ...source
      .replace(/\\[a-z]/g, " ")
      .replace(/\b([a-z]{1,20})\(\?:([a-z|]{1,60})\)/g, (_, stem, endings) =>
        [stem, ...endings.split("|").map((ending) => stem + ending)].join(" "),
      )
      .matchAll(/([a-z]{2,})(\??)/g),
  ].flatMap(([, word, optional]) =>
    optional ? [word, word.slice(0, -1)] : [word],
  );

// Words in those rules that name no means: small words, the body, injuries.
const NOT_A_MEANS = new Set([
  ...wordsIn(KIN),
  ..."about against all alone am an and at beside bought bunch commit committing delete driv eat eating end ending entire every feel from front going got handful has have holding in into is it just life like loaded lying many me my myself need next of off on oncoming out own plan planning put putting ready sat sitting step stepping take taken taking that the this to too took tried trying use walk walking want wants whole with".split(
    " ",
  ),
  ..."brain brains hand hands head mouth neck skull temple throat wrist wrists".split(
    " ",
  ),
  ..."burn burned burning cut cutting hurt hurting".split(" "),
]);

/**
 * Every means the method and self rules know. A word added to a rule is in
 * here at once, unless NOT_A_MEANS says otherwise.
 */
export const MEANS_WORDS = [
  ...new Set(
    RULES.filter(({ id }) => /^(?:method|self):/.test(id)).flatMap(({ re }) =>
      wordsIn(re.source),
    ),
  ),
].filter((word) => !NOT_A_MEANS.has(word));

// Symbols that NFKC turns into letters or digits joined to the word beside them.
const BECOMES_LETTERS = /[\p{No}\p{Lm}\u2120\u2122]/gu;

/**
 * @param {string} text
 * @returns {{level: "page"|"card"|null, severity: string|null,
 *   rule: string|null, danger: number}} `rule` names the rule, never the
 *   words; `danger` counts the statements that speak of present danger
 */
export function readEnglish(text) {
  const lines = text.replace(/\r\n?/g, "\n");
  const readings = [
    ...new Set(
      [lines, lines.replace(BECOMES_LETTERS, " ")].flatMap((typed) => [
        typed,
        acrossLines(typed),
        acrossBlankLines(typed),
      ]),
    ),
  ].map(readSentences);

  const best =
    readings.find(({ page }) => page)?.page ??
    readings.find(({ card }) => card)?.card ??
    (CLINICAL_SI.test(text)
      ? { level: CARD, severity: "medium", rule: "clinical:si" }
      : { level: null, severity: null, rule: null });
  return {
    ...best,
    danger: Math.max(...readings.map(({ danger }) => danger)),
  };
}
