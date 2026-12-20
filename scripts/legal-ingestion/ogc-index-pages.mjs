/**
 * ogc-index-pages.mjs - read VA's yearly precedent-opinion index pages
 * (https://www.va.gov/OGC/opinions/<year>PrecedentOpinions.asp), already saved
 * to disk, and return one row per opinion plus every note VA wrote on the page.
 *
 * Pure parsing: no network, no file writes. The pages vary by era (the link
 * text is "VAOPGCPREC 3-2015", "PREC 3-93" or "PRC03-93", notes sit before or
 * after the title), so the parser cuts each paragraph at its citation, keeps
 * VA's words for every note in `notes`, and reports anything it could not place
 * in `unplaced` so a caller can refuse to go on.
 */

const ENTITIES = {
  nbsp: " ",
  amp: "&",
  sect: "\u00a7",
  ldquo: "\u201c",
  rdquo: "\u201d",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ndash: "\u2013",
  mdash: "\u2014",
  quot: '"',
  lt: "<",
  gt: ">",
  apos: "'",
};

export function decodeEntities(text) {
  return String(text)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCodePoint(parseInt(n, 16)),
    )
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m);
}

/** The "not found" page VA serves for a year it has no index for. */
export const NOT_FOUND_PAGE_BYTES = 86438;

// A link is held as \ue000<href>\ue001<text>\ue002 while a paragraph is parsed.
// eslint-disable-next-line sonarjs/super-linear-regex -- runs on one index row or page of VA text, never on user input
const LINK_RE = /\ue000([^\ue001]*)\ue001([^\ue002]*)\ue002/g;
const OPEN = "\\ue000[^\\ue001]*\\ue001";
const KEY_PATTERN =
  "\\.?\\b(?:VAOPGCPREC|VAOGCPREC|P?REC|PRC)\\s*0*(\\d{1,3})\\s*-\\s*(\\d{2,4})";
const KEY_RE = new RegExp(KEY_PATTERN, "i");
const CITATION_TAIL_RE =
  /Citation\s*:.*?VAOPGCPREC\s*\d{1,3}\s*-\s*\d{2,4}\s*(?:,\s*\d{4})?\.?/i;
const DATE = "\\d{1,2}\\/\\d{1,2}\\/\\d{2,4}";

function fullYear(raw) {
  const n = Number(raw);
  if (n >= 1000) return n;
  return n >= 50 ? 1900 + n : 2000 + n;
}

const clean = (s) =>
  decodeEntities(s)
    .replace(/[\u00a0\s]+/g, " ")
    .trim();

const stripLinks = (s) => s.replace(LINK_RE, "$2");

// Keeps what follows the end of each tag, so no "<" is left, not even from a
// tag that is never closed.
function stripTags(html) {
  const [first, ...rest] = html.split("<");
  const afterTag = (part) =>
    part.includes(">") ? part.slice(part.indexOf(">") + 1) : "";
  return first + rest.map(afterTag).join("");
}

/** The page's content region as paragraphs of plain text with marked links. */
function paragraphs(html) {
  const start = html.search(/class="page-title"/i);
  if (start < 0) return [];
  const rest = html.slice(start);
  const end = rest.search(/BACK TO PRECEDENT OPINIONS/i);
  const region = end < 0 ? rest : rest.slice(0, end);
  return region
    .split(/<p[\s>]/i)
    .slice(1)
    .map((p) =>
      clean(
        stripTags(
          p
            .replace(/<a\s[^>]*?href="([^"]*)"[^>]*>/gi, "\ue000$1\ue001")
            .replace(/<\/a>/gi, "\ue002")
            .replace(/<br\s*\/?>/gi, " "),
        )
          .replace(/^[^>]*>/, "")
          .replace(/P(\ue000[^\ue001]*\ue001)REC\b/g, "$1PREC"),
      ),
    )
    .filter(Boolean);
}

function isDocHref(href) {
  return /\/docs\//i.test(href) && /\.(?:pdf|doc)$/i.test(href);
}

function absolute(href) {
  if (/^https?:\/\//i.test(href)) return href.replace(/^http:/i, "https:");
  return `https://www.va.gov${href.startsWith("/") ? "" : "/"}${href}`;
}

/** Split a paragraph into one segment per opinion row. */
function splitRows(par) {
  const starts = [];
  const re = new RegExp(`(${OPEN})?${KEY_PATTERN}`, "gi");
  for (const m of par.matchAll(re)) {
    const before = par.slice(0, m.index);
    if (/\bBY\s*$/i.test(before)) continue;
    if (/(?:Citation\s*:\s*|Couns\.\s*)$/i.test(before)) continue;
    if (starts.length > 0 && !m[1]) continue;
    starts.push(m.index);
  }
  return starts.map((s, i) => par.slice(s, starts[i + 1] ?? par.length));
}

// Words VA wrote about an opinion's standing. Each match is cut out of the
// title and kept, as VA wrote it, in `notes`.
const NOTE_PATTERNS = [
  /THIS OPINION WAS SUPERSEDED BY[^(]*\([^)]*\)\.?/i,
  /SUPERSEDED IN PART BY\s*\ue000[^\ue001]*\ue001[^\ue002]*\ue002/i,
  // eslint-disable-next-line sonarjs/super-linear-regex -- runs on one index row or page of VA text, never on user input
  /\[(?:overruled|overturned) by [^\]]*(?:\]|(?=\s*Citation|$))/i,
  /Overruled by\s+PREC\s*\d+-\d+/i,
  new RegExp(`\\(${DATE}\\)\\s*WITHDRAWN`, "i"),
  // eslint-disable-next-line sonarjs/super-linear-regex -- runs on one index row or page of VA text, never on user input
  /\ue000[^\ue001]*\ue001WITHDRAWN IN PART\ue002/,
  new RegExp(`\\ue000[^\\ue001]*\\ue001WITHDRAWN\\s*\\(${DATE}\\)\\ue002`),
  new RegExp(`WITHDRAWN\\s+(?:${DATE}|[A-Z][a-z]+ \\d{4})`),
  /OPINION WITHDRAWN/,
  /Opinion temporarily withdrawn from web publication\.?/i,
  /\bWITHDRAWN\b/,
  new RegExp(`AMENDED\\s*\\(${DATE}\\)`),
  new RegExp(`\\(${DATE}\\)\\s*REVISED(?:\\s*\\(${DATE}\\))?`),
  // eslint-disable-next-line sonarjs/super-linear-regex -- runs on one index row or page of VA text, never on user input
  /\ue000[^\ue001]*\ue001Link to Original\ue002/i,
  /CAUTION:.*$/,
];

/**
 * @param {string} html - one saved index page
 * @param {number} pageYear
 * @returns {{rows: Object[], unplaced: string[]}}
 */
export function parseIndexPage(html, pageYear) {
  const rows = [];
  const unplaced = [];
  for (const par of paragraphs(html)) {
    const segments = splitRows(par);
    if (segments.length === 0) {
      // eslint-disable-next-line sonarjs/super-linear-regex -- runs on one index row or page of VA text, never on user input
      if (/\ue000[^\ue001]*\/docs\//i.test(par)) unplaced.push(stripMarks(par));
      continue;
    }
    for (const segment of segments) {
      const row = parseSegment(segment, pageYear);
      if (row) rows.push(row);
      else unplaced.push(stripMarks(segment));
    }
  }
  return { rows, unplaced };
}

const stripMarks = (s) => s.replace(LINK_RE, "[$2]($1)");

function parseSegment(segment, pageYear) {
  const links = [...segment.matchAll(LINK_RE)].map((m) => ({
    href: m[1],
    text: m[2].trim(),
  }));
  const keyMatch = KEY_RE.exec(stripLinks(segment));
  if (!keyMatch) return null;
  const number = Number(keyMatch[1]);
  const year = fullYear(keyMatch[2]);

  let rest = segment.replace(CITATION_TAIL_RE, " ");
  const notes = [];
  const noteLinks = [];
  for (const re of NOTE_PATTERNS) {
    const m = re.exec(rest);
    if (!m) continue;
    rest = rest.replace(m[0], " ");
    if (/Link to Original/i.test(m[0])) continue;
    notes.push(stripLinks(m[0]).replace(/\s+/g, " ").trim());
    for (const l of m[0].matchAll(LINK_RE)) noteLinks.push(l[1]);
  }

  const author = /\bAuthor\s*:.*$/i.exec(rest);
  if (author) rest = rest.slice(0, author.index);

  const docLinks = links.filter((l) => isDocHref(l.href));
  const original =
    docLinks.find((l) => /^link to original$/i.test(l.text)) ?? null;
  const primary =
    docLinks.find((l) => !noteLinks.includes(l.href) && l !== original) ?? null;

  const plain = stripLinks(rest);
  const dateMatch = new RegExp(`\\((${DATE})\\)`).exec(plain);
  const title = plain
    .replace(new RegExp(`^\\s*${KEY_PATTERN}`, "i"), "")
    .replace(new RegExp(`^\\s*\\(${DATE}\\)`), "")
    .replace(new RegExp(`\\(${DATE}\\)\\s*$`), "")
    .replace(/^[\s\-:\u2013\u2014]+/, "")
    // eslint-disable-next-line sonarjs/super-linear-regex -- runs on one index row or page of VA text, never on user input
    .replace(/[\s;]+$/, "")
    .replace(/\s+/g, " ")
    .trim();

  return {
    number,
    year,
    page_year: pageYear,
    title,
    index_date: dateMatch ? dateMatch[1] : null,
    url: primary ? absolute(primary.href) : null,
    original_url: original ? absolute(original.href) : null,
    note_links: [...new Set(noteLinks)].map(absolute),
    notes,
  };
}

/** Every link to a document (pdf or doc under /docs/) in the content region. */
export function documentLinks(html) {
  const out = [];
  for (const par of paragraphs(html)) {
    for (const m of par.matchAll(LINK_RE)) {
      if (isDocHref(m[1]))
        out.push({ href: absolute(m[1]), text: m[2].trim() });
    }
  }
  return out;
}
