/**
 * ogc-citation.mjs — parse a VA General Counsel precedent-opinion citation and
 * derive its canonical source URL (S34).
 *
 * VA OGC precedent opinions are cited "VAOPGCPREC <n>-<yy|yyyy>" (e.g.
 * "VAOPGCPREC 3-97", "VAOPGCPREC 27-2003"). The published archive is a stable
 * two-level site under https://www.va.gov/ogc/:
 *   landing   precedentopinions.asp
 *   per-year  /OGC/opinions/<yyyy>PrecedentOpinions.asp   (1987–2019)
 *   opinion   /OGC/docs/<yyyy>/VAOPGCPREC<n>-<yyyy>.pdf   (filename shape
 *             varies across eras — PREC_n-yy.pdf / PRECn-yy.pdf also occur)
 *
 * WHY THIS EXISTS: 468 of the 891 offline-corpus OGC entries have an EMPTY url,
 * so build-shard.mjs's accuracy floor (S28: skip + count url-less entries) would
 * silently drop more than half the OGC corpus. We rescue them by backfilling a
 * canonical url derived from the citation. We deliberately backfill the per-YEAR
 * INDEX page (always valid, verified live) rather than construct a direct PDF
 * url — the PDF filename shape is not uniform across 1987–2019, so a constructed
 * PDF url would be a guess (a 404 risk), whereas the year-index page reliably
 * lists that year's opinions. Honest, verifiable citation over a fabricated one.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CITATION_RE = /VAOPGCPREC\s*(\d{1,3})\s*[-–]\s*(\d{2,4})/i;
const OGC_BASE = "https://www.va.gov";

// The published precedent-opinion archive runs 1987–2019; allow a little slack
// so a fresh opinion isn't rejected, but reject clearly-malformed source years
// (e.g. a "n-800" typo) rather than emit a fabricated year-index url.
const OGC_MIN_YEAR = 1987;
const OGC_MAX_YEAR = 2025;

/**
 * Normalize a 2- or 4-digit OGC year to a full, plausible year. Precedent
 * opinions span 1987–2019, so a 2-digit year 87–99 is 19xx and 00–19 (…–86) is
 * 20xx. Returns null for a year outside the plausible archive range.
 * @param {string|number} raw
 * @returns {number|null}
 */
export function normalizeOgcYear(raw) {
  const n = Number.parseInt(String(raw), 10);
  if (Number.isNaN(n)) return null;
  let year;
  if (n >= 1000) year = n; // already 4-digit
  else if (n >= 87) year = 1900 + n;
  else if (n <= 25) year = 2000 + n; // reject 3-digit / implausible 2-digit
  else return null;
  return year >= OGC_MIN_YEAR && year <= OGC_MAX_YEAR ? year : null;
}

/**
 * Parse "VAOPGCPREC <n>-<year>" into its number and full year.
 * @param {string} citation
 * @returns {{number:number, year:number}|null}
 */
export function parseOgcCitation(citation) {
  const m = CITATION_RE.exec(String(citation || ""));
  if (!m) return null;
  const year = normalizeOgcYear(m[2]);
  if (year === null) return null;
  return { number: Number.parseInt(m[1], 10), year };
}

/**
 * Canonical per-year index URL for an opinion's citation — the verified-stable
 * page that lists that year's precedent opinions.
 * @param {string} citation
 * @returns {string|null}
 */
export function ogcYearIndexUrl(citation) {
  const parsed = parseOgcCitation(citation);
  if (!parsed) return null;
  return `${OGC_BASE}/OGC/opinions/${parsed.year}PrecedentOpinions.asp`;
}

const GOV_HOST_RE = /^https?:\/\/(?:[^/]+\.)?va\.gov\//i;

/**
 * The citation text for a corpus OGC entry. ~half the corpus leaves `citation`
 * empty but carries the "VAOPGCPREC n-yyyy" string in `title` instead — fall
 * back to it so those entries still resolve a year and canonical url.
 * @param {{citation?:string, title?:string}} entry
 * @returns {string}
 */
export function ogcCitationText(entry) {
  const cite = String(entry?.citation || "").trim();
  if (CITATION_RE.test(cite)) return cite;
  const title = String(entry?.title || "").trim();
  return CITATION_RE.test(title) ? title : cite;
}

/**
 * Resolve the best available source URL for a corpus OGC entry: keep a real
 * va.gov url if the entry already has one, otherwise backfill the canonical
 * year-index url from the citation (or title). Falls back to the archive
 * landing page when neither parses, so an entry is never dropped for a missing
 * url.
 * @param {{url?:string, citation?:string, title?:string}} entry
 * @returns {string}
 */
export function ogcCanonicalUrl(entry) {
  const url = String(entry?.url || "").trim();
  if (GOV_HOST_RE.test(url)) return url;
  return (
    ogcYearIndexUrl(ogcCitationText(entry)) ||
    `${OGC_BASE}/ogc/precedentopinions.asp`
  );
}

const OFFICIAL_TITLES_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "ogc-official-titles.json",
);

/**
 * "<number>-<year>" for a citation, e.g. "VAOPGCPREC 3-97" -> "3-1997".
 * @param {string} citation
 * @returns {string|null}
 */
export function ogcKey(citation) {
  const parsed = parseOgcCitation(citation);
  return parsed ? `${parsed.number}-${parsed.year}` : null;
}

/**
 * The checked-in list of official VA titles (ogc-official-titles.json), as a
 * Map keyed by ogcKey. Each row was read from VA's own yearly index page.
 * @param {string} [location]
 * @returns {Map<string, {number:number, year:number, title:string, url:string, retrieved:string, excluded?:string}>}
 */
export function loadOgcOfficialTitles(location = OFFICIAL_TITLES_PATH) {
  const { opinions } = JSON.parse(readFileSync(location, "utf8"));
  return new Map(opinions.map((o) => [`${o.number}-${o.year}`, o]));
}

// Text the earlier generators wrote in place of VA's words: a placeholder for
// an opinion nobody fetched, and a made-up holding in a fixed template.
const UNSOURCED_TEXT_RE =
  /could not be retrieved|BINDING INTERPRETATION|LEGAL WEIGHT:|PRACTICAL APPLICATION:|MUST follow this interpretation/i;

const plain = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Why an entry that carries no fetched opinion text cannot be shown as VA's
 * own words, or null when it can. Such an entry may say only what VA's index
 * says: its citation and its official title, nothing more.
 * @param {{citation?:string, text?:string}} entry
 * @param {Map<string, {title:string}>} official - loadOgcOfficialTitles()
 * @returns {string|null}
 */
export function ogcUnsupportedReason(entry, official) {
  const text = String(entry?.text || "");
  if (UNSOURCED_TEXT_RE.test(text)) return "placeholder or invented holding";
  const key = ogcKey(entry?.citation);
  if (!key) return "no parseable citation";
  const row = official.get(key);
  if (!row) return "not in the official list of VA titles";
  if (row.excluded) return `marked ${row.excluded} in VA's own notices`;
  const claim = plain(
    text
      .replace(/https?:\/\/\S+/g, " ")
      .replace(/(?:OGC Opinion:\s*)?VAOPGCPREC\s*\d{1,3}\s*[-\u2013]\s*\d{2,4}/gi, " "),
  );
  return claim === plain(row.title)
    ? null
    : "text says more than the official title";
}

/**
 * Why a freshly fetched opinion body is not VA's text, or null when it is.
 * The body is a one-line synopsis (citation and PDF link) followed, with
 * --with-pdf-text, by the text extracted from the PDF; without that text
 * there is nothing of VA's to search.
 * @param {string} body
 * @returns {string|null}
 */
export function ogcFetchedBodyReason(body) {
  const text = String(body || "");
  if (UNSOURCED_TEXT_RE.test(text)) return "placeholder or invented holding";
  const pdfText = text.split("\n\n").slice(1).join("\n\n").trim();
  return pdfText.length >= 200 ? null : "no text extracted from the opinion PDF";
}
