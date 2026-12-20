/**
 * Scans the app's own src .js, .jsx and .json files and the knowledge file for
 * "Name v. Name" forms. A reporter citation is checked only when it follows the
 * name within 60 characters. Not scanned: docs/ and short-form references
 * ("Layno", "the Sharp decision").
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

export const COURTS = ["CAVC", "Federal Circuit", "U.S. Supreme Court"];

// "Name v. Name" is found by its " v. ", then the capitalised words on each
// side are read as a name. A name may sit behind a sentence-opening word
// ("Under Sharp v. Shulkin"), so every run of those words, from the nearest
// one outward, is a candidate. Lookups succeed on any candidate in the list.
const MAX_WORDS = 4;
const WORD = /^\p{Lu}[\p{L}\p{N}'’-]*$/u;
const LEADING_PUNCTUATION = /^[^\p{L}\p{N}]+/u;
const ALNUM = /[\p{L}\p{N}]/u;

function stripTrailing(token) {
  let end = token.length;
  while (end > 0 && !ALNUM.test(token[end - 1])) end--;
  return token.slice(0, end);
}
const hasTrailing = (token) => stripTrailing(token) !== token;
const REPORTER =
  /^,?\s*(\d{1,4})\s+(Vet\.\s?App\.|F\.[234]d|F\.4th|U\.S\.)\s+(\d{1,5})/;

export const normalizeName = (name) =>
  String(name ?? "")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim();

export const compactCitation = (citation) =>
  String(citation ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

function wordsBefore(text, end) {
  const tokens = text
    .slice(Math.max(0, end - 160), end)
    .split(/\s+/)
    .filter(Boolean);
  const words = [];
  for (let i = tokens.length - 1; i >= 0 && words.length < MAX_WORDS; i--) {
    const word = tokens[i].replace(LEADING_PUNCTUATION, "");
    const endsSentence = i < tokens.length - 1 && hasTrailing(tokens[i]);
    if (!WORD.test(word) || endsSentence) break;
    words.unshift(word);
  }
  return words;
}

function readWord(raw) {
  const bare = stripTrailing(raw);
  const possessive = /['’]s$/u.test(bare);
  return {
    bare,
    word: possessive ? bare.slice(0, -2) : bare,
    ends: bare !== raw || possessive,
  };
}

function nextIsWord(text, from) {
  const next = /^\s+(\S+)/u.exec(text.slice(from));
  return next !== null && WORD.test(stripTrailing(next[1]));
}

function wordsAfter(text, start) {
  const words = [];
  let position = start;
  const tokens = /\S+/gu;
  tokens.lastIndex = start;
  let token = tokens.exec(text);
  while (token && words.length < MAX_WORDS) {
    const { bare, word, ends } = readWord(token[0]);
    const end = token.index + token[0].length;
    if (WORD.test(word)) {
      words.push(word);
      position = end;
      if (ends) break;
    } else if (bare === "of" && !ends && nextIsWord(text, end)) {
      words.push(bare);
      position = end;
    } else break;
    token = tokens.exec(text);
  }
  while (words.at(-1) === "of") words.pop();
  return { words, position: words.length ? position : start };
}

/**
 * @returns {Array<{text: string, candidates: string[], citation: string|null}>}
 * One per "Name v. Name" in the text. candidates are the normalised names the
 * words around " v. " can be read as; citation is the compact reporter
 * citation that directly follows, when there is one.
 */
export function findCaseMentions(text) {
  const mentions = [];
  let from = 0;
  for (;;) {
    const at = text.indexOf(" v. ", from);
    if (at < 0) return mentions;
    from = at + 4;
    const left = wordsBefore(text, at);
    const { words: right, position } = wordsAfter(text, at + 4);
    if (left.length === 0 || right.length === 0) continue;
    const candidates = [];
    for (let l = 0; l < left.length; l++) {
      for (let r = right.length; r >= 1; r--) {
        candidates.push(
          normalizeName(
            `${left.slice(l).join(" ")} v. ${right.slice(0, r).join(" ")}`,
          ),
        );
      }
    }
    const reporter = REPORTER.exec(text.slice(position, position + 60));
    mentions.push({
      text: `${left.join(" ")} v. ${right.join(" ")}`,
      candidates,
      citation: reporter ? compactCitation(reporter.slice(1).join(" ")) : null,
    });
  }
}

/** Problems with one block of text, checked against a case list. */
export function textProblems(label, text, caseList) {
  const byName = new Map();
  for (const c of caseList.cases) {
    const key = normalizeName(c.name);
    byName.set(key, [...(byName.get(key) ?? []), c]);
  }
  const problems = [];
  for (const mention of findCaseMentions(text)) {
    const listed = mention.candidates.flatMap((n) => byName.get(n) ?? []);
    if (listed.length === 0) {
      problems.push(`${label}: "${mention.text}" is not in the case list`);
    } else if (
      mention.citation &&
      !listed.some((c) => compactCitation(c.citation) === mention.citation)
    ) {
      problems.push(
        `${label}: "${mention.text}" is cited as ${mention.citation}, the list has ${listed
          .map((c) => c.citation)
          .join(" / ")}`,
      );
    }
  }
  return problems;
}

/** Problems with the list itself. */
export function listProblems(caseList) {
  const problems = [];
  for (const c of caseList.cases) {
    const label = `${c.name} (${c.citation})`;
    if (!String(c.holding ?? "").trim()) problems.push(`${label}: no holding`);
    if (!COURTS.includes(c.court))
      problems.push(`${label}: court "${c.court}"`);
    if (!/^https:\/\/\S+$/.test(String(c.source_url ?? ""))) {
      problems.push(`${label}: source_url is not https`);
    }
  }
  return problems;
}

// The files appCitations.test.js reads as the app's own text, minus the case
// list itself, whose holdings may name other decisions.
const NOT_APP_TEXT = new Set([
  "services/vet_rate_knowledge.json",
  "data/verifiedCaseLaw.json",
]);

const isAppSource = (path) =>
  /\.(?:js|jsx|json)$/.test(path) &&
  !/(?:^|\/)(?:__tests__|fixtures|generated)\//.test(path) &&
  !/\.test\.jsx?$/.test(path) &&
  !NOT_APP_TEXT.has(path);

export function appSourceFiles(dir = SRC) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return appSourceFiles(full);
    const path = relative(SRC, full).split(sep).join("/");
    return isAppSource(path) ? [{ path, full }] : [];
  });
}

export const readAppSource = (file) => readFileSync(file.full, "utf8");
