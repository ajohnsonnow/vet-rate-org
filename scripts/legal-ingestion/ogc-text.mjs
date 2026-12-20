/**
 * ogc-text.mjs - turn the text extracted from a VA General Counsel opinion into
 * paragraphs and chunks without changing VA's words.
 *
 * The only edits are to whitespace and to hyphens at the end of a line: lines
 * of one paragraph are joined with a space, and a word VA's typesetting broke
 * with a hyphen at a line end is joined again (the hyphen is dropped unless
 * the opinions themselves spell that word with a hyphen more often than
 * without). `comparable()` strips everything those edits can touch, so a test
 * can prove that a chunk's text is a run of the source text.
 *
 * Lines that are printing layout and not VA's words are dropped first (see
 * `withoutLayoutLines`): the letterhead, the routing lines at the top, page
 * markers and the running header some opinions repeat on each page.
 */

const SENTENCE_END = /[.:;?!)\u201d"'\u2019\]]$/;
const STARTS_PARAGRAPH = /^[A-Z0-9("\u201c\u2018[\u00a7\u2022*]/;
const NUMBERED =
  /^(?:\d{1,2}|[a-zA-Z]|[ivx]{1,4})[.)]\s|^\([a-zA-Z0-9]{1,4}\)\s/;
const HEADINGS = [
  /^(?:QUESTIONS? PRESENTED|COMMENTS?|HELD|DISCUSSION|ISSUES?|BACKGROUND|FACTS?)\b/,
  /^(?:Questions? Presented|Held|Discussion|Comments?)\b/,
  /^(?:Subj|Subject|From|To|Date|Citation|Text)\s*[:.]/,
];
const isHeading = (line) => HEADINGS.some((re) => re.test(line));
const HEADING_LINE = /^[A-Z0-9 .,'()/&-]+:?$/;

const PAGE_MARKER = /^<\s?page\s?\d{0,3}\s?>?\.?$|^page \d{1,3}\.?$/i;
const LETTERHEAD = /^department\s+of\s+memorandum$/i;
const LETTERHEAD_TAIL = /^veterans\s+affairs$/i;
const LETTERHEAD_FUSED = /^veterans\s+affairs\s+(?=VAOPGCPREC\b|O\.G\.C\.)/i;
const ROUTING = /^(?:from|to)\s*:|^fwm\s/i;
const TO_LINE = /^to\b\s*:?\s*/i;
// "To Director, Loan Guaranty Service (26)": the colon lost in the extraction.
// Only a To line that ends in an office code counts, so a sentence that starts
// with "To" is never taken for one.
const TO_WITHOUT_COLON = /^To\s+[A-Z].*\(\s?\d{1,3}[A-Z]?\s?\)$/;
const HEADER_LINES = 40;
const ROUTING_WRAP = 3;

const OFFICE_CODE = /\(\s?\d{1,3}[A-Z]?\s?\)$/;
const PAGE_NUMBER = /^\d{1,3}\.?$/;
const RECIPIENT_MAX = 100;
const RECIPIENT_MIN_CHARS = 12;
const HEADER_FOLLOWERS = 4;
// The printed form's footer (VA Form 2105, Mar 1989) as the extraction reads it.
const FORM_FOOTERS = [
  /^(?:itA|VA)\s?FORM$/,
  /^(?:itA|VA)\s?FORM\s+2105\b/,
  /^MAR\s+1989(?:\s|$)/,
  /^_J$/,
];
const isFormFooter = (text) => FORM_FOOTERS.some((re) => re.test(text));
const OFFICE_CODES = /\([^)]{1,8}\)/g;
const OFFICE_CODE_AT = /^\([^)]{1,8}\)/;
// Letters and digits only, so a printed apostrophe or a stray space in
// "Veterans' Appeals (0 1)" does not stop two printings of one recipient matching.
const recipientKey = (s) =>
  String(s)
    .replace(OFFICE_CODES, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const IN_KEY = /[A-Za-z0-9]/;

/**
 * The text with the layout lines taken out and nothing else changed. Dropped:
 * the "Department of Veterans Affairs Memorandum" letterhead (which the text
 * extraction scrambles into "Department of Memorandum / Veterans Affairs"),
 * the From and To routing lines in the first lines of the document with the
 * lines they wrap onto, page markers ("<Page 2>", "Page 2."), the printed
 * form's footer ("VA FORM 2105", "MAR 1989"), and the running header some
 * opinions repeat at the top of each page: the page number on a line of its
 * own followed by the To lines again, which the extraction sometimes runs into
 * the first words of the page (those words stay). Dates, subjects and every
 * line of the opinion itself stay.
 */
export function withoutLayoutLines(raw) {
  const lines = String(raw ?? "").split("\n");
  const norm = lines.map((l) => l.replace(/[\t\u00a0 ]+/g, " ").trim());
  const drop = new Set();
  const rewrite = new Map();
  const nextFilled = (from) => {
    let j = from;
    while (j < norm.length && !norm[j]) j += 1;
    return j;
  };
  const state = {
    filled: 0,
    target: "",
    wrap: 0,
    pageMarkerAt: -1,
    inTo: false,
    recipients: false,
    toBlock: [],
  };
  norm.forEach((text, i) => {
    if (!text) {
      state.wrap = 0;
      return;
    }
    state.filled += 1;
    const kind = layoutKind(text, state);
    noteRouting(kind, text, state, i);
    if (kind !== "body") {
      drop.add(i);
    } else {
      state.wrap = 0;
      state.recipients = false;
      state.inTo = false;
      if (isRepeatedTo(text, i, state, nextFilled)) drop.add(i);
      dropRunningHeader(text, i, { state, norm, drop, rewrite, nextFilled });
    }
    if (kind === "letterhead") {
      const j = nextFilled(i + 1);
      if (LETTERHEAD_TAIL.test(norm[j] ?? "")) drop.add(j);
    }
  });
  return lines
    .map((l, i) => (rewrite.has(i) ? rewrite.get(i) : l))
    .filter((_, i) => !drop.has(i))
    .join("\n");
}

function noteRouting(kind, text, state, i) {
  if (kind === "page") state.pageMarkerAt = i;
  if (kind === "routing") {
    state.wrap = ROUTING_WRAP;
    state.recipients = true;
    state.inTo = TO_LINE.test(text);
    if (state.inTo) {
      const first = text.replace(TO_LINE, "");
      if (!state.target) state.target = first;
      state.toBlock.push(recipientKey(first));
    }
  }
  if (kind === "wrapped") {
    state.wrap -= 1;
    if (state.inTo) state.toBlock.push(recipientKey(text));
  }
}

function isRepeatedTo(text, i, state, nextFilled) {
  return (
    Boolean(state.target) &&
    text === state.target &&
    nextFilled(state.pageMarkerAt + 1) === i
  );
}

/**
 * The line without a leading recipient (a To line printed again), or null when
 * it does not start with one. The recipient's office code and a full stop after
 * it go with it; whatever follows on the line is the opinion's own text.
 */
function withoutRecipient(line, toBlock) {
  const squashed = recipientKey(line);
  const key = toBlock.find(
    (r) => r.length >= RECIPIENT_MIN_CHARS && squashed.startsWith(r),
  );
  if (!key) return null;
  let seen = 0;
  let at = 0;
  while (at < line.length && seen < key.length) {
    const code = OFFICE_CODE_AT.exec(line.slice(at));
    if (code) {
      at += code[0].length;
    } else {
      if (IN_KEY.test(line[at])) seen += 1;
      at += 1;
    }
  }
  return line.slice(at).replace(/^\s*(?:\([^)]{1,8}\))?\s*\.?\s*/, "");
}

/**
 * A bare page number followed by the To lines again is a page header. Whole
 * recipient lines are dropped with the page number; a recipient the extraction
 * joined to the first words of the page is cut off those words.
 */
function dropRunningHeader(
  text,
  i,
  { state, norm, drop, rewrite, nextFilled },
) {
  if (!PAGE_NUMBER.test(text) || state.toBlock.length === 0) return;
  const found = [];
  let j = nextFilled(i + 1);
  while (found.length < HEADER_FOLLOWERS && j < norm.length) {
    const rest = withoutRecipient(norm[j], state.toBlock);
    if (rest === null) break;
    found.push([j, rest]);
    if (rest) break;
    j = nextFilled(j + 1);
  }
  if (found.length === 0) return;
  drop.add(i);
  for (const [at, rest] of found) {
    if (rest) rewrite.set(at, rest);
    else drop.add(at);
  }
}

function layoutKind(text, state) {
  if (PAGE_MARKER.test(text)) return "page";
  if (isFormFooter(text)) return "footer";
  if (LETTERHEAD.test(text)) return "letterhead";
  if (LETTERHEAD_FUSED.test(text)) return "fused";
  if (
    state.filled <= HEADER_LINES &&
    (ROUTING.test(text) || TO_WITHOUT_COLON.test(text))
  )
    return "routing";
  if (state.wrap > 0 && !isHeading(text)) return "wrapped";
  if (
    state.filled <= HEADER_LINES &&
    state.recipients &&
    text.length < RECIPIENT_MAX &&
    !isHeading(text) &&
    OFFICE_CODE.test(text)
  )
    return "wrapped";
  return "body";
}

/** Whitespace-collapsed text, the form status quotes are compared in. */
export const collapse = (s) =>
  String(s ?? "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * The text with every character a cleanup may touch removed: whitespace and
 * hyphens. A chunk belongs to its source when its comparable form is a run of
 * the source's comparable form.
 */
export const comparable = (s) =>
  String(s ?? "").replace(/[\s\u00ad\u2010\u2011\u2012\u2013\u2014-]+/g, "");

/** Count how the opinions write each word that may be broken across lines. */
export function hyphenVocabulary(texts) {
  const hyphenated = new Map();
  const joined = new Map();
  for (const text of texts) {
    for (const m of String(text).matchAll(
      /(?<![\w-])([A-Za-z]{2,})-([a-z]{2,})(?![\w-])/g,
    )) {
      const key = `${m[1]}${m[2]}`.toLowerCase();
      hyphenated.set(key, (hyphenated.get(key) ?? 0) + 1);
    }
    for (const m of String(text).matchAll(/(?<![\w-])[A-Za-z]{4,}(?![\w-])/g)) {
      const key = m[0].toLowerCase();
      joined.set(key, (joined.get(key) ?? 0) + 1);
    }
  }
  return { hyphenated, joined };
}

function joinAcrossHyphen(prev, next, vocabulary) {
  // eslint-disable-next-line sonarjs/super-linear-regex -- one line of one opinion
  const before = /([A-Za-z]+)-$/.exec(prev);
  const after = /^([a-z]+)/.exec(next);
  if (!before || !after) return null;
  const key = `${before[1]}${after[1]}`.toLowerCase();
  const withHyphen = vocabulary.hyphenated.get(key) ?? 0;
  const without = vocabulary.joined.get(key) ?? 0;
  const keep = withHyphen > without;
  return keep ? `${prev}${next}` : `${prev.slice(0, -1)}${next}`;
}

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

function startsParagraph(
  line,
  previous,
  { width, pendingBlank, blankAfterEveryLine },
) {
  const endsSentence =
    SENTENCE_END.test(previous) || HEADING_LINE.test(previous);
  if (!STARTS_PARAGRAPH.test(line) || !endsSentence) return false;
  return (
    NUMBERED.test(line) ||
    isHeading(line) ||
    previous.length < 0.7 * width ||
    (pendingBlank && !blankAfterEveryLine)
  );
}

/**
 * Paragraphs of one opinion. A paragraph ends at a line that ends a sentence
 * when the next line starts like one and either a blank line, a numbered
 * paragraph, a heading or a short line comes between them. Documents that
 * print a blank line after every line are not split on blank lines.
 */
export function toParagraphs(raw, vocabulary) {
  const lines = withoutLayoutLines(String(raw ?? "").replace(/\r/g, ""))
    .replace(/\f/g, "\n")
    .replace(/\u00ad/g, "")
    .split("\n")
    .map((l) => l.replace(/[\t\u00a0 ]+/g, " ").trim());
  const filled = lines.filter(Boolean);
  if (filled.length === 0) return [];
  const width = Math.max(
    percentile(
      filled.map((l) => l.length),
      0.9,
    ),
    40,
  );
  const blanks = lines.length - filled.length;
  const blankAfterEveryLine = blanks / lines.length > 0.45;

  const paragraphs = [];
  let current = "";
  let previous = "";
  let pendingBlank = false;
  for (const line of lines) {
    if (!line) {
      pendingBlank = true;
      continue;
    }
    if (!current) {
      current = line;
    } else {
      if (
        startsParagraph(line, previous, {
          width,
          pendingBlank,
          blankAfterEveryLine,
        })
      ) {
        paragraphs.push(current);
        current = line;
      } else {
        current =
          joinAcrossHyphen(current, line, vocabulary) ?? `${current} ${line}`;
      }
    }
    previous = line;
    pendingBlank = false;
  }
  if (current) paragraphs.push(current);
  return paragraphs;
}

const SENTENCE_SPLIT = /(?<=[.?!\u201d"])\s+(?=[A-Z\u201c("[])/;

/** Cut a sentence longer than `max` at spaces; returns what is left over. */
function cutLong(sentence, max, pieces) {
  let rest = sentence;
  while (rest.length > max) {
    const cut = rest.lastIndexOf(" ", max);
    const at = cut > max / 2 ? cut : max;
    pieces.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  return rest;
}

/** Split a paragraph longer than `max` at sentence ends, then at spaces. */
function splitLong(paragraph, max) {
  const pieces = [];
  let current = "";
  const push = () => {
    if (current) pieces.push(current);
    current = "";
  };
  for (const sentence of paragraph.split(SENTENCE_SPLIT)) {
    if (sentence.length > max) {
      push();
      current = cutLong(sentence, max, pieces);
    } else if (current && current.length + 1 + sentence.length > max) {
      push();
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  push();
  return pieces;
}

/**
 * Pack paragraphs into chunks of about `target` characters. A chunk ends only
 * between paragraphs, except that a paragraph longer than `max` is split at
 * its sentence ends first. A short last chunk joins the one before it, which may then pass `max` by up to its own length.
 */
export function chunkParagraphs(
  paragraphs,
  { target = 1400, max = 1900 } = {},
) {
  const units = paragraphs.flatMap((p) =>
    p.length > max ? splitLong(p, max) : [p],
  );
  const chunks = [];
  let current = [];
  let length = 0;
  for (const unit of units) {
    if (current.length > 0 && length + unit.length > max) {
      chunks.push(current.join("\n\n"));
      current = [];
      length = 0;
    }
    current.push(unit);
    length += unit.length + 2;
    if (length >= target) {
      chunks.push(current.join("\n\n"));
      current = [];
      length = 0;
    }
  }
  if (current.length > 0) chunks.push(current.join("\n\n"));
  return joinShortTail(chunks, max);
}

const SHORT_TAIL_CHARS = 200;

/** A last chunk of a few words (a signature) joins the chunk before it when it fits. */
function joinShortTail(chunks, max) {
  const n = chunks.length;
  if (n < 2 || chunks[n - 1].length >= SHORT_TAIL_CHARS) return chunks;
  const joined = `${chunks[n - 2]}\n\n${chunks[n - 1]}`;
  return joined.length <= max + SHORT_TAIL_CHARS
    ? [...chunks.slice(0, n - 2), joined]
    : chunks;
}
