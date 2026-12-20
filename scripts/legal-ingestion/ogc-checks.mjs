/**
 * ogc-checks.mjs - the checks ogc-ingest.mjs runs on every opinion it reads:
 * does the document's own citation match VA's index, what date does it print,
 * are there numbers to mask or names to list, is the text layer readable, and
 * does every word of the status table appear in VA's pages and documents.
 *
 * Everything here works on text already in memory. The input is VA's own
 * published text, cut to a short head before any pattern is run on it.
 */

import { collapse, comparable } from "./ogc-text.mjs";

export const keyOf = (number, year) => `${number}-${year}`;
export const citationOf = (number, year) => `VAOPGCPREC ${number}-${year}`;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const MONTHS = MONTH_NAMES.join("|");
const MONTH_ABBREVIATIONS = MONTH_NAMES.map((m) =>
  m.slice(0, 3).toUpperCase(),
).join("|");

export function yearOf(raw) {
  const n = Number(raw);
  if (n >= 100) return n;
  return n >= 50 ? 1900 + n : 2000 + n;
}

// ---------------------------------------------------------------- own citation

const HEAD_CHARS = 1200;
const CITATION_WORD =
  "(?:VAOPGCPREC|VAOGCPREC|\\w?RECEDENT(?: Opinion)?|PREC|PRC|Op\\.? ?G\\.? ?C\\.?|O ?\\.? ?G ?\\.? ?C\\.? ?Prec\\.?|Prec\\.?)";
const SEPARATOR = "[\\s_.:\\u2013\\u2212\\u00b7\\u2022-]{0,6}";
const DASH = "[-\\u2013\\u2212\\u00b7.\\u2022_]";
const FULL_CITATION = new RegExp(
  `${CITATION_WORD}${SEPARATOR}0*(\\d{1,3}) ?${DASH} ?0*(\\d{2,4})\\b`,
  "gi",
);
const SPLIT_CITATION = new RegExp(
  `${CITATION_WORD}${SEPARATOR}0*(\\d{1,3}) ?${DASH}(?! ?\\d)`,
  "i",
);
const GAPPED_CITATION = new RegExp(
  `RECEDENT[^\\d]{0,60}?(\\d{1,3}) ?${DASH} ?(\\d{2,4})\\b`,
  "i",
);
const NAMED_DATE = new RegExp(`(?:${MONTHS}) \\d{1,2} ?, ?(\\d{4})`, "i");
const NUMERIC_DATE = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/;

function headYear(head) {
  const named = NAMED_DATE.exec(head);
  if (named) return Number(named[1]);
  const numeric = NUMERIC_DATE.exec(head);
  return numeric ? yearOf(numeric[3]) : null;
}

const plain = (s) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function printedKey(match) {
  return keyOf(Number(match[1]), yearOf(match[2]));
}

/**
 * Compare the citation a document prints near its top with the row's number
 * and year.
 *  - verified: the first citation in the head is the row's;
 *  - verified, year split off: layout moved the year away from "VAOPGCPREC 3-"
 *    and the date line shows the row's year;
 *  - verified, words between: "Precedent <subject words> 52-91";
 *  - verified by subject: the head prints no citation, its Subj line equals
 *    the row's official title and its date line shows the row's year;
 *  - mismatch: the head names another opinion;
 *  - none: nothing to check.
 */
export function checkOwnCitation(text, row) {
  const head = String(text).slice(0, HEAD_CHARS).replace(/\s+/g, " ");
  const key = keyOf(row.number, row.year);
  const found = [...head.matchAll(FULL_CITATION)].map(printedKey);
  if (found.length > 0) {
    const status = found[0] === key ? "verified" : "mismatch";
    return { status, via: "citation line", printed: found };
  }
  const split = SPLIT_CITATION.exec(head);
  if (split) {
    const same = Number(split[1]) === row.number && headYear(head) === row.year;
    return {
      status: same ? "verified" : "mismatch",
      via: "citation number; year split off by layout, date line agrees",
      printed: [split[0].trim()],
    };
  }
  const gap = GAPPED_CITATION.exec(head);
  if (gap) {
    return {
      status: printedKey(gap) === key ? "verified" : "mismatch",
      via: "citation split from its number by layout",
      printed: [printedKey(gap)],
    };
  }
  const subject =
    /\bSubj(?:ect)?[:.] (.+?) (?:To|From|QUESTIONS?|Question)\b/.exec(
      head,
    )?.[1];
  if (
    subject &&
    plain(subject) === plain(row.title) &&
    headYear(head) === row.year
  ) {
    return {
      status: "verified",
      via: "no citation printed; subject line equals the index title and date line agrees",
      printed: [],
    };
  }
  return { status: "none", via: "no citation found", printed: [] };
}

// ----------------------------------------------------------------------- dates

function iso(year, month, day) {
  const fine =
    year >= 1980 &&
    year <= 2030 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= 31;
  return fine
    ? `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
    : null;
}

const DATE_FORMS = [
  [
    new RegExp(`^(${MONTHS})\\.? ?(\\d{1,2}) ?,? ?(\\d{4})`, "i"),
    (m) =>
      iso(
        Number(m[3]),
        MONTH_NAMES.findIndex((n) => n.toLowerCase() === m[1].toLowerCase()) +
          1,
        Number(m[2]),
      ),
  ],
  [
    new RegExp(
      `^(${MONTH_ABBREVIATIONS})[A-Z]*\\.? ?-? ?(\\d) ?(\\d)? ?,? ?(\\d{4})`,
      "i",
    ),
    (m) =>
      iso(
        Number(m[4]),
        MONTH_NAMES.findIndex(
          (n) => n.slice(0, 3).toLowerCase() === m[1].toLowerCase(),
        ) + 1,
        Number(`${m[2]}${m[3] ?? ""}`),
      ),
  ],
  [
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/,
    (m) => iso(yearOf(m[3]), Number(m[1]), Number(m[2])),
  ],
];

function parseDateText(s) {
  for (const [re, build] of DATE_FORMS) {
    const m = re.exec(s);
    if (m) return build(m);
  }
  return null;
}

const EDIT_MONTH = 1;

function withinOneEdit(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > EDIT_MONTH) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  const rest = (x, y) => x.slice(i + 1) === y.slice(i + 1);
  return (
    rest(a, b) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1)
  );
}

/**
 * Read a printed date whose scan has an "l" for a "1" in the year or one wrong
 * character in the month ("M:irch"). The month must be a month name within one
 * edit and the year must be the year VA's index files the opinion under.
 */
function scannedDate(s, row) {
  const m = /^([A-Za-z:.]{3,10}) ?(\d{1,2}) ?, ?([l1I]\d{3})\b/.exec(s);
  if (!m) return null;
  const word = m[1].replace(/[:.]/g, "").toLowerCase();
  const month = MONTH_NAMES.findIndex((n) =>
    withinOneEdit(word, n.toLowerCase()),
  );
  const year = Number(m[3].replace(/^[lI]/, "1"));
  if (month < 0 || year !== Number(row.year)) return null;
  return iso(year, month + 1, Number(m[2]));
}

const LINE_START_DATE = new RegExp(
  `^((?:${MONTHS}) \\d{1,2} ?, ?\\d{4})\\s+(?:VAOPGCPREC|O\\.G\\.C\\.)`,
  "i",
);
const SPLIT_DAY_YEAR = /^(\d{1,2}) ?, ?(\d{4})$/;
const DATE_WORD = new RegExp(`^Date ?:? ?(${MONTHS})$`, "i");

function headLines(text) {
  return String(text)
    .slice(0, HEAD_CHARS)
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 8);
}

/** A date at the start of a top line that the citation follows, or a Date line with the day and year on the line beside it. */
function layoutDate(text) {
  const lines = headLines(text);
  for (const [i, line] of lines.entries()) {
    const top = LINE_START_DATE.exec(line);
    if (top) return parseDateText(top[1]);
    const word = DATE_WORD.exec(line);
    const beside = [lines[i - 1], lines[i + 1]]
      .map((l) => SPLIT_DAY_YEAR.exec(l ?? ""))
      .find(Boolean);
    if (word && beside) {
      return parseDateText(`${word[1]} ${beside[1]}, ${beside[2]}`);
    }
  }
  return null;
}

/**
 * The date printed after the document's own "Date" label, else the first full
 * date at its top when the document has no label, else a date the scan or
 * layout garbled but still prints for this opinion's year, else the date VA's
 * index page gives; null when none can be read (never guessed). A reissued
 * opinion that only names the date of the original it replaces has no date of
 * its own here.
 */
export function opinionDate(text, row) {
  const head = String(text).slice(0, HEAD_CHARS).replace(/\s+/g, " ");
  const label = /\bDate ?[:,.]? ?/i.exec(head);
  if (label) {
    const at = label.index + label[0].length;
    const printed = parseDateText(head.slice(at, at + 40));
    if (printed) return { date: printed, from: "document" };
    const scanned = scannedDate(head.slice(at, at + 40), row);
    if (scanned) return { date: scanned, from: "document" };
  } else {
    const top = new RegExp(`(?:${MONTHS}) \\d{1,2} ?, ?\\d{4}`, "i").exec(
      head.slice(0, 400),
    );
    const near = top ? parseDateText(top[0]) : null;
    if (near) return { date: near, from: "document" };
  }
  const laid = layoutDate(text);
  if (laid && Number(laid.slice(0, 4)) === Number(row.year)) {
    return { date: laid, from: "document" };
  }
  const fromIndex = parseDateText(String(row.index_date ?? ""));
  return fromIndex
    ? { date: fromIndex, from: "index page" }
    : { date: null, from: null };
}

const PRINTED_DATE = /^[A-Z][a-z]+\.? \d{1,2}, \d{4}$/;
const REISSUE_FROM = "previously issued as ";
const REISSUE_TO = " is reissued as a precedent opinion";
const REISSUE_MAX_CHARS = 220;
const REISSUE_DATED = " dated ";

/**
 * Whether the document says it is an older opinion reissued as a precedent
 * opinion ("This opinion, previously issued as General Counsel Opinion 1-82,
 * dated November 23, 1981, is reissued as a Precedent Opinion ..."). Returns
 * VA's own words for the earlier opinion and its date, or null when the
 * document says no such thing. The earlier date is kept only when it prints as
 * "Month day, year"; a damaged one is left out rather than repaired.
 */
export function reissuedFrom(text) {
  const flat = String(text)
    .replace(/\s+/g, " ")
    .replace(/\bi:s\b/g, "is");
  const lower = flat.toLowerCase();
  const start = lower.indexOf(REISSUE_FROM);
  const end = lower.indexOf(REISSUE_TO, start);
  if (start < 0 || end < 0 || end - start > REISSUE_MAX_CHARS) return null;
  if (!lower.slice(Math.max(0, start - 25), start).includes("this"))
    return null;
  const inner = flat.slice(start + REISSUE_FROM.length, end).replace(/,$/, "");
  const at = inner.toLowerCase().indexOf(REISSUE_DATED);
  if (at < 0) return null;
  const printed = inner.slice(at + REISSUE_DATED.length).trim();
  return {
    earlier: inner.slice(0, at).replace(/,$/, "").trim(),
    earlier_date: PRINTED_DATE.test(printed) ? printed : null,
  };
}

// ------------------------------------------------------- later opinions' words

const CITE_PREFIX = new RegExp(
  `(?:${[
    "VAOPGCPREC",
    "O\\.\\s?G\\.\\s?C\\.\\s?Prec(?:edent)?\\.?(?:\\s?Op(?:inion)?\\.?)?",
    "G\\.\\s?C\\.\\s?Prec(?:edent)?\\.?",
    "Prec(?:edent)?\\.?\\s?Op(?:inion)?\\.?",
    "Prec(?:edent)?\\.",
    "Precedent Opinions?",
    "Op(?:inion)?\\.?\\s?G\\.\\s?C\\.?(?:\\s?Prec\\.?)?",
  ].join("|")})\\s?`,
  "gi",
);
const CITE_NUMBER = /(\d{1,3})\s?-\s?(\d{2,4})/g;
const CITE_LIST_GAP = /^\s?(?:,|;|and|or|&)?\s?(?:and\s)?$/i;
const CITE_TAIL_CHARS = 90;
const NEGATIVE_WORDS =
  /overrul|overturn|reject|supersed|no longer (?:valid|apply|good|correct)|withdr[ae]w|rescind|invalidat|abrogat|cast doubt|clarif|modified|applicable only|disagree|obsolete|not follow/i;
const SENTENCE_BREAK =
  /(?<=[.?!])(?<!\b(?:[A-Z]|v|Prec|Op|No|Vet|App|Cir|Fed|Stat|Ct|Cl)\.)\s+(?=[A-Z(\u201c"])/;

function fullYear(y) {
  if (y.length !== 2) return Number(y);
  return (Number(y) >= 80 ? 1900 : 2000) + Number(y);
}

/** The opinion keys a sentence cites, in any of the citation styles VA uses. */
export function citedKeys(sentence) {
  const keys = new Set();
  for (const m of sentence.matchAll(CITE_PREFIX)) {
    const from = m.index + m[0].length;
    const tail = sentence.slice(from, from + CITE_TAIL_CHARS);
    let end = 0;
    for (const n of tail.matchAll(CITE_NUMBER)) {
      if (end > 0 && !CITE_LIST_GAP.test(tail.slice(end, n.index))) break;
      keys.add(keyOf(Number(n[1]), fullYear(n[2])));
      end = n.index + n[0].length;
    }
  }
  return keys;
}

const isEarlier = (a, b) =>
  a.year < b.year || (a.year === b.year && a.number < b.number);

/**
 * Sentences in which a later opinion cites an earlier one on VA's index in the
 * same sentence as a word like rejected, overruled, superseded, invalidated,
 * clarified or modified, or in the sentence after it. Returns { doc, ref, sentence } for each. It finds what
 * needs a human ruling; it does not decide anything.
 */
export function findNegativeCrossReferences(texts, rows) {
  const rowByKey = new Map(rows.map((r) => [r.key, r]));
  const found = [];
  for (const { key, text } of texts) {
    const row = rowByKey.get(key);
    if (row) found.push(...crossReferencesIn(text, row, rowByKey));
  }
  return found;
}

function crossReferencesIn(text, row, rowByKey) {
  const found = [];
  const sentences = text.replace(/\s+/g, " ").split(SENTENCE_BREAK);
  for (const [i, sentence] of sentences.entries()) {
    if (!NEGATIVE_WORDS.test(`${sentence} ${sentences[i + 1] ?? ""}`)) continue;
    for (const ref of citedKeys(sentence)) {
      const earlier = rowByKey.get(ref);
      if (earlier && ref !== row.key && isEarlier(earlier, row))
        found.push({ doc: row.key, ref, sentence });
    }
  }
  return found;
}

// ------------------------------------------- opinions built on what was changed

/**
 * The index rows as the shard sees them: an opinion not named on the allow
 * list (ogc-keep-list.json) counts as left out, whatever the index says.
 */
export const rowsForAllowList = (rows, keep) => {
  const allowed = new Set(keep);
  return rows.map((r) =>
    allowed.has(r.key) ? r : { ...r, treatment: "left_out" },
  );
};

const flatText = (t) => t.replace(/-\s+(?=[a-z])/g, "").replace(/\s+/g, " ");
const indexedOpinions = (texts, rows) => {
  const shown = new Set(
    rows.filter((r) => r.treatment !== "left_out").map((r) => r.key),
  );
  return texts.filter((t) => t.kind === "opinion" && shown.has(t.key));
};

/**
 * Opinions shown in the shard that cite, in any style, an opinion in `refKeys`
 * (the ones left out or given a status), as { doc, ref }. Finds what needs a
 * human ruling; it does not decide anything.
 */
export function findReliances(texts, rows, refKeys) {
  const wanted = new Set(refKeys);
  const found = [];
  for (const { key, text } of indexedOpinions(texts, rows)) {
    const cited = new Set();
    for (const sentence of flatText(text).split(SENTENCE_BREAK))
      for (const ref of citedKeys(sentence)) cited.add(ref);
    for (const ref of cited)
      if (wanted.has(ref) && ref !== key) found.push({ doc: key, ref });
  }
  return found;
}

const COURT_NEGATIVE = [
  "rev['\u2019]d",
  "[,)] ?vacated\\b",
  "vacated (?:and|on|in part|as)",
  "[,)] ?withdrawn\\b",
  "overrul",
  "overturn",
  "withdr[ae]w",
  "withdrawn",
  "supersed",
  "abrogat",
  "reversed (?:its|the (?:holding|precedent|rule)|that)",
  "revers(?:ing|al)\\b",
  "vacat(?:ed|ing) (?:its|the (?:court|panel|opinion|judgment)|that (?:opinion|judgment))",
  "no longer (?:good|valid|bind|follow|appl)",
  "disapprov",
  "abandon",
  "legislativ(?:e|ely) (?:overrul|overrid|chang)",
  "codif(?:y|ied|ies) (?:the|its)",
  "(?:amended|changed?) the (?:rule|law|result)",
  "Congress (?:amended|changed|overrode)",
  "in response to the (?:decision|holding|ruling)",
];
const COURT_NEGATIVE_RE = new RegExp(COURT_NEGATIVE.join("|"), "gi");
const CASE_FIRST_PARTY = /\b([A-Z][A-Za-z'\u2019-]{3,}),? v\. [A-Z]/g;
const NOT_A_FIRST_PARTY = new Set([
  "Congress",
  "Service",
  "State",
  "James",
  "Committee",
  "Treasury",
  "Corporation",
  "Commonwealth",
  "Programs",
  "Revenue",
  "Company",
  "Group",
  "Florida",
  "America",
  "Management",
  "West",
  "Commission",
  "Hospital",
  "Court",
  "Board",
  "Veterans",
  "Department",
  "College",
  "United",
  "States",
  "Secretary",
  "Brown",
  "Principi",
  "Derwinski",
  "Nicholson",
  "Peake",
  "Shinseki",
  "Gober",
]);
const COURT_REPORT_WINDOW = 300;

function firstPartyNames(docs) {
  const names = new Set();
  for (const { text } of docs)
    for (const m of flatText(text).matchAll(CASE_FIRST_PARTY))
      if (!NOT_A_FIRST_PARTY.has(m[1])) names.add(m[1]);
  return names;
}

/**
 * Court decisions that a later opinion mentions next to a word like overruled,
 * reversed, withdrawn, vacated or superseded, or next to a statement that a
 * law changed the rule, and the earlier opinions shown in the shard that cite
 * the same decision ("Name v."). Returns { case, later, docs }. The word may
 * belong to something else; each hit needs a human ruling.
 */
export function findCourtDecisionReports(texts, rows) {
  const shown = indexedOpinions(texts, rows);
  const names = [...firstPartyNames(texts.filter((t) => t.kind === "opinion"))];
  const mention = new RegExp(`\\b(${names.join("|")})\\b`, "g");
  const found = [];
  for (const { key: later, text } of texts.filter(
    (t) => t.kind === "opinion",
  )) {
    const flat = flatText(text);
    const negatives = [...flat.matchAll(COURT_NEGATIVE_RE)].map((m) => m.index);
    if (negatives.length === 0) continue;
    const cases = new Set();
    for (const m of flat.matchAll(mention))
      if (negatives.some((at) => Math.abs(at - m.index) <= COURT_REPORT_WINDOW))
        cases.add(m[1]);
    for (const name of cases) {
      const cite = new RegExp(`\\b${name},? v\\.`);
      const docs = shown
        .filter((d) => cite.test(flatText(d.text)) && earlierKey(d.key, later))
        .map((d) => d.key);
      if (docs.length > 0) found.push({ case: name, later, docs });
    }
  }
  return found.sort((a, b) =>
    `${a.case}@${a.later}`.localeCompare(`${b.case}@${b.later}`),
  );
}

function earlierKey(a, b) {
  const [na, ya] = a.split("-").map(Number);
  const [nb, yb] = b.split("-").map(Number);
  return isEarlier({ year: ya, number: na }, { year: yb, number: nb });
}

/**
 * Opinions shown in the shard, earlier than `later`, whose text matches
 * `phrase` (a case-insensitive regular expression source): the opinions on the
 * subject of a rule that `later` reports changed, whether or not they cite it.
 */
export function findPhraseDocs(texts, rows, phrase, later) {
  const re = new RegExp(phrase, "i");
  return indexedOpinions(texts, rows)
    .filter((d) => earlierKey(d.key, later) && re.test(flatText(d.text)))
    .map((d) => d.key);
}

// -------------------------------------------------------------------- privacy

// A number VA masks or the scan broke is still a number: separators may be
// spaces, dashes or dots, and a partial number (the first groups only) is
// masked as well.
const NUMBER_MASKS = [
  [/\b\d{3}[ .-]\d{2}[ .-]\d{4}\b/g, "[SSN removed]"],
  [
    /\b(?:SSN|SS#|social security (?:number|no\.?)) ?:? ?\d[\d .-]{7,}\d\b/gi,
    "[SSN removed]",
  ],
  [/\bX?C[ .-]?\d{1,3}(?:[ .-]\d{2,4}){1,3}\b/g, "[VA file number removed]"],
  [/\bX?C[ .-]?\d{6,9}\b/g, "[VA file number removed]"],
  [
    /\b(?:VA )?(?:file|claim) (?:number|no\.?|#) ?:? ?[A-Z]?[ .-]?\d[\d .-]{4,}\d\b/gi,
    "[VA file number removed]",
  ],
];
// The claimant line of a scanned document: surname remnants, given names, an
// initial and then the start of a number. The whole line goes, not only the
// digits, because what is left would still be the name.
const CLAIMANT_LINE = /\b[A-Z]\.,?\s(?:[A-Z]{1,2}\s)?\d{2} \d{3}\b/;

/**
 * Mask Social Security and VA file numbers and drop a claimant line. Returns
 * the text, how many numbers were masked and how many lines were dropped.
 */
export function maskNumbers(text) {
  let masked = 0;
  let dropped = 0;
  const kept = [];
  for (const line of String(text).split("\n")) {
    if (CLAIMANT_LINE.test(line)) {
      dropped++;
      continue;
    }
    let out = line;
    for (const [re, label] of NUMBER_MASKS) {
      out = out.replace(re, () => {
        masked++;
        return label;
      });
    }
    kept.push(out);
  }
  return { text: kept.join("\n"), masked, dropped };
}

const NAME_WORD = "[A-Z][a-z]{2,}(?:[-'\\u2019][A-Z][a-z]+)?";
const NOT_NAMES = new Set(
  "The|This|That|These|Those|Where|When|There|Their|With|Under|Federal|Veteran|Veterans|Department|Board|Court|Secretary|Congress|United|General|Public|Senate|House|Section|Title|Chapter|Act|Administration|Office|Counsel|Justice|Judge|Chief|Honorable|Rep|Sen|Committee|Subcommittee|Commission".split(
    "|",
  ),
);
const NOT_A_NAME = { test: (word) => NOT_NAMES.has(word) };
const HONORIFIC = new RegExp(
  `\\b(?:Mr|Mrs|Ms|Miss)\\.? (?:[A-Z]\\. ?)?(${NAME_WORD})`,
  "g",
);
const ROLE = new RegExp(
  `\\b(?:veteran|claimant|appellant|widow|widower|surviving spouse|beneficiary|insured|servicemember|serviceman|named) ?,? (?:named )?(${NAME_WORD}) (?:[A-Z]\\. )?(${NAME_WORD})`,
  "g",
);
const CAPTION = /\b[A-Z][A-Za-z.'\u2019-]+ v\. [A-Z]/;

/**
 * Names beside a title or a role ("Mr. X", "claimant named X"). A heuristic
 * to list names for a person to judge, not a redaction. Returns counts, never
 * the names themselves.
 */
export function scanNames(text) {
  const t = collapse(text);
  const honorific = [...t.matchAll(HONORIFIC)].filter(
    (m) => !NOT_A_NAME.test(m[1]),
  ).length;
  const role = [...t.matchAll(ROLE)].filter(
    (m) => !NOT_A_NAME.test(m[1]) && !NOT_A_NAME.test(m[2]),
  ).length;
  return { honorific, role, hasCourtCaption: CAPTION.test(t) };
}

// --------------------------------------------------------------------- garble

// Share of tokens that look like scanner noise, and of words found in no other
// opinion, above which a text layer is not worth searching.
export const GARBLE_LIMITS = Object.freeze({ weird: 0.04, singleton: 0.15 });
// From this share of noise tokens on, passages carry a note that the text layer
// was read by a machine and may misread characters.
export const MACHINE_READ_NOTE_FROM = 0.01;

const WEIRD =
  /[a-z][A-Z]|[A-Za-z]\d|\d[A-Za-z]{2}|[^\w\s.,;:()'\u2019\u201c\u201d"\u00a7\u2013\u2014/[\]&%$\u00b6*?!<>@#=+-]/;
const NOT_WEIRD = /^(?:\d+(?:st|nd|rd|th)|[A-Z][a-z]+[A-Z][a-z]+)$/;

/**
 * Two rates per document: tokens that look like scanner noise, and words of
 * three or more letters that no other opinion uses.
 * @param {{key:string, text:string}[]} docs
 */
export function garbleScores(docs) {
  const df = new Map();
  const tokens = docs.map(
    (d) => d.text.toLowerCase().match(/[a-z]{3,}/g) ?? [],
  );
  for (const list of tokens) {
    for (const w of new Set(list)) df.set(w, (df.get(w) ?? 0) + 1);
  }
  return docs.map((d, i) => {
    const raw = d.text.split(/\s+/).filter(Boolean);
    const weird = raw.filter((w) => WEIRD.test(w) && !NOT_WEIRD.test(w)).length;
    const alone = tokens[i].filter((w) => (df.get(w) ?? 0) < 2).length;
    return {
      key: d.key,
      words: raw.length,
      weird: Number((weird / Math.max(raw.length, 1)).toFixed(4)),
      singleton: Number((alone / Math.max(tokens[i].length, 1)).toFixed(4)),
    };
  });
}

export const isReadable = (s) =>
  s.weird < GARBLE_LIMITS.weird && s.singleton < GARBLE_LIMITS.singleton;

// --------------------------------------------------------------------- status

const EFFECTS = ["excluded", "partial", "amended"];

function checkQuote(entry, q, { rowByKey, textByFile }) {
  if (q.in === "index") {
    const notes = (rowByKey.get(q.row ?? entry.key)?.notes ?? []).map(collapse);
    if (!notes.includes(collapse(q.text))) {
      throw new Error(
        `status table: ${entry.key}: "${q.text}" is not a note on VA's index row ${q.row ?? entry.key}`,
      );
    }
    return;
  }
  if (q.in !== "document")
    throw new Error(
      `status table: ${entry.key}: quote must be in "index" or "document"`,
    );
  const text = textByFile.get(q.file);
  if (text === undefined)
    throw new Error(`status table: ${entry.key}: no text for ${q.file}`);
  if (!comparable(text).includes(comparable(q.text))) {
    throw new Error(
      `status table: ${entry.key}: "${q.text}" is not in ${q.file}`,
    );
  }
}

function requireNotesCovered(rows, byKey) {
  for (const row of rows) {
    const key = keyOf(row.number, row.year);
    const quotes = (byKey.get(key)?.quotes ?? [])
      .filter((q) => q.in === "index")
      .map((q) => collapse(q.text));
    for (const note of row.notes) {
      if (!quotes.includes(collapse(note))) {
        throw new Error(
          `status table: VA's index note on ${key} is not in the table: "${note}"`,
        );
      }
    }
  }
}

/**
 * Check every quote in the status table against the page or document it names
 * and return the table by opinion key. Throws on the first quote VA's text
 * does not contain, and on an index note the table does not cover.
 */
export function verifyStatusTable(table, { rows, textByFile }) {
  const byKey = new Map();
  const rowByKey = new Map(rows.map((r) => [keyOf(r.number, r.year), r]));
  for (const entry of table.rows) {
    if (!rowByKey.has(entry.key))
      throw new Error(`status table: ${entry.key} is not on VA's index`);
    if (byKey.has(entry.key))
      throw new Error(`status table: ${entry.key} listed twice`);
    if (!EFFECTS.includes(entry.effect))
      throw new Error(`status table: ${entry.key} has effect ${entry.effect}`);
    if (!entry.quotes?.length)
      throw new Error(`status table: ${entry.key} has no quote`);
    for (const q of entry.quotes)
      checkQuote(entry, q, { rowByKey, textByFile });
    byKey.set(entry.key, entry);
  }
  requireNotesCovered(rows, byKey);
  return byKey;
}
