import fs from "node:fs";
import path from "node:path";

const SKIPPED_DIRS = new Set(["__tests__", "node_modules"]);
const SOURCE_FILE = /\.(jsx?|json)$/;
const REGEX_CAN_START_AFTER = "(,=:[!&|?{};";
const COMMENT_CAN_FOLLOW = ";,{}()[] \t";

const blank = (text) => text.replace(/[^\n]/g, " ");

function endOfQuoted(text, start, quote) {
  let i = start + 1;
  while (i < text.length && text[i] !== "\n") {
    if (text[i] === "\\") i += 2;
    else if (text[i] === quote) return i + 1;
    else i += 1;
  }
  return i;
}

function endOfRegex(text, start) {
  let i = start + 1;
  let inClass = false;
  while (i < text.length && text[i] !== "\n") {
    const ch = text[i];
    if (ch === "/" && !inClass) return i + 1;
    if (ch === "[") inClass = true;
    else if (ch === "]") inClass = false;
    i += ch === "\\" ? 2 : 1;
  }
  return start + 1;
}

function endOfTemplateText(text, start) {
  let i = start;
  while (i < text.length) {
    if (text[i] === "\\") i += 2;
    else if (text[i] === "`") return { end: i + 1, closed: true };
    else if (text[i] === "$" && text[i + 1] === "{")
      return { end: i + 2, closed: false };
    else i += 1;
  }
  return { end: i, closed: true };
}

function startsLineComment(text, i) {
  return (
    text[i] === "/" &&
    text[i + 1] === "/" &&
    (i === 0 ||
      COMMENT_CAN_FOLLOW.includes(text[i - 1]) ||
      text[i - 1] === "\n")
  );
}

function startsRegex(text, i, lastSignificant) {
  return (
    text[i] === "/" &&
    (lastSignificant === "" || REGEX_CAN_START_AFTER.includes(lastSignificant))
  );
}

const markOf = (ch) => (/\s/.test(ch) ? "" : ch);

function keep(st, end, mark) {
  st.out += st.text.slice(st.i, end);
  st.i = end;
  if (mark) st.last = mark;
}

function blankTo(st, end) {
  st.out += blank(st.text.slice(st.i, end));
  st.i = end;
}

function keepTemplate(st, from) {
  const { end, closed } = endOfTemplateText(st.text, from);
  if (!closed) st.braces.push(0);
  keep(st, end, "`");
}

const topOf = (st) => st.braces.length - 1;

const READERS = [
  (st) => {
    const ch = st.text[st.i];
    if (ch !== '"' && ch !== "'") return false;
    keep(st, endOfQuoted(st.text, st.i, ch), ch);
    return true;
  },
  (st) => {
    if (st.text[st.i] !== "`") return false;
    keepTemplate(st, st.i + 1);
    return true;
  },
  (st) => {
    const ch = st.text[st.i];
    const top = topOf(st);
    if (top < 0 || (ch !== "{" && ch !== "}")) return false;
    if (ch === "{") st.braces[top] += 1;
    else if (st.braces[top] > 0) st.braces[top] -= 1;
    else {
      st.braces.pop();
      keepTemplate(st, st.i + 1);
      return true;
    }
    keep(st, st.i + 1, ch);
    return true;
  },
  (st) => {
    if (st.text[st.i] !== "/" || st.text[st.i + 1] !== "*") return false;
    const close = st.text.indexOf("*/", st.i + 2);
    if (close === -1) keep(st, st.i + 2);
    else blankTo(st, close + 2);
    return true;
  },
  (st) => {
    if (!startsLineComment(st.text, st.i)) return false;
    const eol = st.text.indexOf("\n", st.i);
    blankTo(st, eol === -1 ? st.text.length : eol);
    return true;
  },
  (st) => {
    if (!startsRegex(st.text, st.i, st.last)) return false;
    keep(st, endOfRegex(st.text, st.i), "/");
    return true;
  },
];

/**
 * Removes comments from JavaScript or JSX source, keeping every string,
 * template literal and regular expression intact, so a "/*" inside
 * "image/*" or a markdown "**\/**" is not read as the start of a comment.
 * Comments become spaces and line breaks are kept, so line numbers hold.
 *
 * It is a scanner, not a parser. Text in JSX children is read as code: an
 * apostrophe there starts a "string" that ends at the line break, and a "//"
 * counts as a comment only after whitespace or punctuation, so a URL is never
 * cut. A block comment with no closing marker is left as text. Every one of
 * these slips errs toward keeping text, never toward hiding it.
 */
export function stripComments(text) {
  const st = { text, i: 0, out: "", last: "", braces: [] };
  while (st.i < text.length) {
    if (!READERS.some((read) => read(st)))
      keep(st, st.i + 1, markOf(text[st.i]));
  }
  return st.out;
}

/**
 * The user-facing text of every .js, .jsx and .json file under `root`, minus
 * tests and comments (see stripComments for what it keeps).
 */
export function walkSourceFiles(root) {
  const found = [];
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRS.has(entry.name)) visit(full);
      } else if (SOURCE_FILE.test(entry.name)) {
        let text = fs.readFileSync(full, "utf-8");
        if (!entry.name.endsWith(".json")) text = stripComments(text);
        found.push({ file: path.relative(root, full), text });
      }
    }
  };
  visit(root);
  return found;
}
