/**
 * What counts as an undated, unsourced figure on a screen.
 *
 * A figure is a dollar amount, a percentage, a length of time (days, weeks,
 * months, years) or a large count (3M+, 283K, 467,000). A figure may appear
 * only (a) inside an element that carries both data-source and data-as-of,
 * (b) inside an element marked data-computed, a number the screen works out
 * from the veteran's own entries, or (c) as one of the legal windows a caller
 * lists in `allow`, each of which is law rather than a statistic and is cited
 * in the test that lists it.
 */

const FIGURE_PATTERNS = {
  dollar: /\$\s?\d[\d,]*(?:\.\d+)?/g,
  percent: /\d{1,9}\s?%/g,
  duration:
    /\b\d[\d.]*(?:\s?[-\u2013]\s?\d[\d.]*)?\+?\s?(?:day|week|month|year)s?\b/gi,
  count: /\b\d{1,3}(?:,\d{3})+\b|\b\d[\d.]*\s?[KM]\+/g,
};

const normalize = (text) => text.replace(/\s+/g, " ").trim();

const sentencesOf = (text) =>
  normalize(text)
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);

/** Figures found in a piece of text: [{ kind, text, sentence }]. */
export function figuresInText(text) {
  const found = [];
  for (const sentence of sentencesOf(text)) {
    for (const [kind, pattern] of Object.entries(FIGURE_PATTERNS)) {
      for (const match of sentence.matchAll(pattern)) {
        found.push({ kind, text: normalize(match[0]), sentence });
      }
    }
  }
  return found;
}

/** Text under a node with a space between text nodes, so sentences stay apart. */
export function domText(root) {
  const parts = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) parts.push(walker.currentNode.nodeValue);
  return parts.join(" ");
}

/**
 * Figures rendered under `root`, leaving out form controls (the rating
 * dropdown lists rating levels, not statistics) and anything inside an element
 * that carries both data-source and data-as-of, or data-computed.
 */
export function figuresInDom(root, { allow = [] } = {}) {
  const copy = root.cloneNode(true);
  copy.querySelectorAll("select").forEach((el) => el.remove());
  copy
    .querySelectorAll("[data-source][data-as-of], [data-computed]")
    .forEach((el) => el.remove());
  const allowed = new Set(allow.map((a) => a.toLowerCase()));
  return figuresInText(domText(copy)).filter(
    (f) => !allowed.has(f.text.toLowerCase()),
  );
}

const PERFORMANCE_WORDS =
  /\b(wait|waits|processing|timeline|average|averages|typically|success|backlog)\b/i;

const QUANTIFIER = /\b(most|many|often|typically|usually|commonly)\b/i;
const OUTCOME = /\b(cases|appeals|grants?|remands?)\b/i;

/**
 * Sentences that state how VA, the Board or the court performs: a figure next
 * to a wait, average or success word, or a "most/often ... cases/grant" claim
 * with no figure at all. Dollar amounts are checked separately.
 */
export function performanceClaims(text) {
  return sentencesOf(text).filter((sentence) => {
    const hasFigure = Object.entries(FIGURE_PATTERNS).some(
      ([kind, pattern]) =>
        kind !== "dollar" &&
        new RegExp(pattern.source, pattern.flags).test(sentence),
    );
    return (
      (hasFigure && PERFORMANCE_WORDS.test(sentence)) ||
      (QUANTIFIER.test(sentence) && OUTCOME.test(sentence))
    );
  });
}

/** Sentences with a dollar amount but no "effective <Month D, YYYY>" date. */
export function undatedDollarSentences(text) {
  return sentencesOf(text).filter(
    (sentence) =>
      new RegExp(FIGURE_PATTERNS.dollar.source).test(sentence) &&
      !/effective (January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}/.test(
        sentence,
      ),
  );
}

/** Quoted string literals in a source file, for figures that no screen path reaches. */
export function stringLiteralsIn(source) {
  return [...source.matchAll(/"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map(
    (m) => m[1] ?? m[2],
  );
}
