#!/usr/bin/env node
/**
 * ogc-ingest.mjs - turn a folder of VA General Counsel precedent opinions that
 * someone has already downloaded into the checked-in source data the OGC shard
 * is built from. It reads files only: it never goes to the network and needs
 * no address or other personal detail.
 *
 * Inputs
 *   --index=<dir>   VA's yearly index pages, saved as i<year>.html (a page of
 *                   exactly 86438 bytes is VA's "not found" page and is skipped)
 *   --docs=<dir>    the linked documents, saved as <year>_<file name from the
 *                   link> (the link's path after /docs/ with "/" replaced by
 *                   "_"); .pdf is read with pdftotext, .doc with antiword
 *   --retrieved=<yyyy-mm-dd>  the day the pages and documents were downloaded
 *   --out=<dir>     default scripts/legal-ingestion/ogc-source (only the default
 *                   folder also rewrites ogc-official-titles.json)
 *
 * What it does, for every row of the index pages:
 *   - ties the row to its document and refuses to go on if a link on a page
 *     belongs to no row;
 *   - reads the document's own citation line and compares it with the row's
 *     number and year; a document that says something else is left out;
 *   - applies the status table (ogc-status-table.json) - VA's own words about
 *     withdrawn, overruled, superseded and amended opinions - after checking
 *     every quote against the page or document it names;
 *   - masks Social Security and VA file numbers, and lists names;
 *   - measures how garbled the text layer is and keeps unreadable text out;
 *   - applies the hand repairs in ogc-hand-repairs.json (a passage the
 *     extraction scrambled, put back in VA's own order, each with its reason).
 *
 * Output (all checked in)
 *   <out>/opinions.json   one row per index row: citation, official title,
 *                         link, date, how it was treated and why
 *   <out>/text.jsonl      the extracted text of each readable document
 *   <out>/tables.json     the tables found from the word positions in each
 *                         PDF (pdftohtml -xml); the shard builder leaves out
 *                         the chunks that hold one (ogc-tables.mjs)
 *   <out>/report.json     counts and every list the checks produced
 *   scripts/legal-ingestion/ogc-official-titles.json  number, year, title, link
 *
 * Then: node scripts/dkb-sharding/build-ogc-shard.mjs
 */

import { execFile } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  GARBLE_LIMITS,
  checkOwnCitation,
  citationOf,
  garbleScores,
  isReadable,
  keyOf,
  maskNumbers,
  opinionDate,
  reissuedFrom,
  scanNames,
  verifyStatusTable,
} from "./ogc-checks.mjs";
import {
  NOT_FOUND_PAGE_BYTES,
  documentLinks,
  parseIndexPage,
} from "./ogc-index-pages.mjs";
import { tablesOfXml } from "./ogc-tables.mjs";

const run = promisify(execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SOURCE_DIR = path.join(HERE, "ogc-source");
export const STATUS_TABLE_PATH = path.join(HERE, "ogc-status-table.json");
export const TITLES_PATH = path.join(HERE, "ogc-official-titles.json");
export const REPAIRS_PATH = path.join(HERE, "ogc-hand-repairs.json");

// The address VA's index gives for 2-89 is dead; this one serves the opinion.
export const LINK_FIXES = Object.freeze({
  "https://www.va.gov/ogc/docs/1989/PREC_2-89.pdf":
    "https://www.va.gov/ogc/docs/1989/PREC_02-89.pdf",
});

const MIN_TEXT_CHARS = 400;
export { GARBLE_LIMITS };

/** The name a downloaded document has: path after /docs/, "/" and others -> "_". */
export function documentFileName(url) {
  const after = String(url).split(/\/docs\//i)[1];
  if (!after) throw new Error(`not a VA opinion address: ${url}`);
  return after.replace(/[^A-Za-z0-9._-]/g, "_");
}

// ---------------------------------------------------------------- index pages

export function loadIndexPages(indexDir) {
  const pages = [];
  const notFound = [];
  for (const name of readdirSync(indexDir)) {
    const m = /^i(\d{4})\.html$/.exec(name);
    if (!m) continue;
    const buffer = readFileSync(path.join(indexDir, name));
    if (buffer.length === NOT_FOUND_PAGE_BYTES) {
      notFound.push(Number(m[1]));
      continue;
    }
    pages.push({ year: Number(m[1]), html: buffer.toString("utf8") });
  }
  pages.sort((a, b) => a.year - b.year);
  return { pages, notFound: notFound.sort((a, b) => a - b) };
}

function readPage(page, seen) {
  const { rows, unplaced } = parseIndexPage(page.html, page.year);
  const problems = unplaced.map((u) => `page ${page.year}: not placed: ${u}`);
  const claimed = new Set();
  for (const row of rows) {
    const key = keyOf(row.number, row.year);
    if (seen.has(key))
      problems.push(
        `${key} appears on pages ${seen.get(key)} and ${page.year}`,
      );
    seen.set(key, page.year);
    if (row.year !== page.year)
      problems.push(`${key} is listed on the ${page.year} page`);
    for (const u of [row.url, row.original_url, ...row.note_links])
      if (u) claimed.add(u);
  }
  for (const link of documentLinks(page.html)) {
    if (!claimed.has(link.href))
      problems.push(`page ${page.year}: link ${link.href} belongs to no row`);
  }
  return { rows, problems };
}

/**
 * Every row of every page, with the check that no link on a page was left
 * without a row and no opinion appears twice.
 */
export function readIndex(pages) {
  const seen = new Map();
  const results = pages.map((page) => readPage(page, seen));
  return {
    rows: results.flatMap((r) => r.rows),
    problems: results.flatMap((r) => r.problems),
  };
}

// ------------------------------------------------------------------ documents

export function mapDocuments(docsDir) {
  return new Map(
    readdirSync(docsDir).map((f) => [f.toLowerCase(), path.join(docsDir, f)]),
  );
}

export function fileFor(url, docs) {
  if (!url) return null;
  const fixed = LINK_FIXES[url] ?? url;
  const name = documentFileName(fixed);
  const file = docs.get(name.toLowerCase());
  return file
    ? { name: path.basename(file), path: file, url: fixed }
    : { name, path: null, url: fixed };
}

const PDF_MAGIC = "%PDF";
const WORD_MAGIC = [0xd0, 0xcf, 0x11, 0xe0];

async function extractText(file) {
  const head = readFileSync(file).subarray(0, 8);
  const isPdf = head.subarray(0, 4).toString("latin1") === PDF_MAGIC;
  const isWord = WORD_MAGIC.every((byte, i) => head[i] === byte);
  if (!isPdf && !isWord) return { text: "", error: "not a PDF or Word file" };
  const [tool, args] = isPdf
    ? [
        "pdftotext",
        ["-q", "-layout", "-enc", "UTF-8", "-eol", "unix", file, "-"],
      ]
    : ["antiword", ["-m", "UTF-8.txt", "-w", "0", file]];
  try {
    const { stdout } = await run(tool, args, { maxBuffer: 1 << 28 });
    return { text: stdout, ...(isPdf ? await readTables(file) : {}) };
  } catch (error) {
    return { text: "", error: String(error.message).split("\n")[0] };
  }
}

/** The tables of a PDF, found from where its words sit (see ogc-tables.mjs). */
async function readTables(file) {
  try {
    const { stdout } = await run(
      "pdftohtml",
      ["-xml", "-i", "-q", "-stdout", "-nodrm", file],
      { maxBuffer: 1 << 28 },
    );
    return { tables: tablesOfXml(stdout) };
  } catch (error) {
    return { tablesError: String(error.message).split("\n")[0] };
  }
}

/**
 * Put back, in VA's own order, a passage the extraction scrambled. A repair
 * names the exact scrambled text and must match once; it may only move words
 * (checked by the tests), never add or remove one.
 */
export function applyRepairs(text, repairs, file) {
  let out = text;
  const applied = [];
  for (const r of repairs.filter((x) => x.file === file)) {
    const first = out.indexOf(r.from);
    if (first < 0 || out.indexOf(r.from, first + 1) >= 0)
      throw new Error(
        `hand repair for ${r.key} does not match ${file} exactly once`,
      );
    out = out.replace(r.from, () => r.to);
    applied.push({ key: r.key, page: r.page, reason: r.reason });
  }
  return { text: out, applied };
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: limit }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

export function normalizeExtracted(text) {
  return (
    String(text)
      .replace(/\r\n?/g, "\n")
      .replace(/\f/g, "\n")
      .split("\u0000")
      .join("")
      .replace(/\u00a0/g, " ")
      // eslint-disable-next-line sonarjs/super-linear-regex -- runs once per opinion on text from a file on disk
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

function wantedFiles(rows, docs) {
  const wanted = new Map();
  for (const row of rows) {
    const primary = fileFor(row.url, docs);
    if (primary)
      wanted.set(primary.name, {
        ...primary,
        kind: "opinion",
        key: keyOf(row.number, row.year),
      });
    for (const link of row.note_links) {
      const f = fileFor(link, docs);
      if (f && !wanted.has(f.name))
        wanted.set(f.name, { ...f, kind: "notice", key: null });
    }
  }
  return wanted;
}

// ------------------------------------------------------------------ one opinion

function newReport(retrieved, pages, notFound, rows) {
  return {
    retrieved,
    pages: pages.length,
    no_index_for_years: notFound,
    index_rows: rows.length,
    citation_mismatches: [],
    citation_unverified: [],
    citation_verified_other_ways: [],
    privacy: { numbers_masked: [], names_to_review: [] },
    hand_repairs: [],
    tables_unchecked: [],
    no_text: [],
    unreadable: [],
    undated: [],
    date_year_differs: [],
  };
}

function newEntry(row, primary, st) {
  const key = keyOf(row.number, row.year);
  return {
    key,
    number: row.number,
    year: row.year,
    citation: citationOf(row.number, row.year),
    title: row.title || null,
    url: primary?.url ?? null,
    original_url: row.original_url,
    file: primary?.name ?? null,
    index_page: row.page_year,
    index_notes: row.notes,
    status: st?.status ?? null,
    treatment: "full",
    reason: null,
    date: null,
    date_from: null,
    reissued: null,
    own_citation: null,
    words: 0,
  };
}

function noTextReason(primary, text, extractionError) {
  if (!primary.path) {
    return "the linked document could not be obtained as a document (VA's file is corrupt or absent from the folder)";
  }
  if (extractionError) return `VA's file cannot be read (${extractionError})`;
  if ((text ?? "").length < MIN_TEXT_CHARS)
    return "the document has no text layer (scanned images only)";
  return null;
}

function firstTreatment(
  row,
  entry,
  st,
  primary,
  text,
  extractionError,
  report,
) {
  if (st?.effect === "excluded") {
    return { treatment: "left_out", reason: `${st.status}: ${st.label}` };
  }
  if (!row.url || !entry.title) {
    return {
      treatment: "left_out",
      reason: "VA's index has no document link or no title for it",
    };
  }
  const reason = noTextReason(primary, text, extractionError);
  if (reason) {
    report.no_text.push({ key: entry.key, reason });
    return { treatment: "title_only", reason };
  }
  return { treatment: "full", reason: null };
}

function applyCitationCheck(entry, row, text, primary, report, excluded) {
  const check = checkOwnCitation(text, row);
  entry.own_citation = {
    status: check.status,
    via: check.via,
    printed: check.printed,
  };
  if (check.status === "mismatch" && !excluded) {
    entry.treatment = "left_out";
    entry.reason = `the document's own citation reads ${check.printed.join(", ")}, not ${entry.key}`;
    report.citation_mismatches.push({
      key: entry.key,
      printed: check.printed,
      file: primary.name,
    });
  } else if (check.status === "none" && !excluded) {
    entry.treatment = "left_out";
    entry.reason = "the document prints no citation to check against the index";
    report.citation_unverified.push({ key: entry.key, file: primary.name });
  } else if (check.status === "verified" && check.via !== "citation line") {
    report.citation_verified_other_ways.push({
      key: entry.key,
      via: check.via,
    });
  }
}

function applyDateAndGarble(entry, row, text, score, report) {
  const d = opinionDate(text, row);
  entry.date = d.date;
  entry.date_from = d.from;
  entry.reissued = reissuedFrom(text);
  if (!d.date) report.undated.push(entry.key);
  else if (!d.date.startsWith(String(row.year)))
    report.date_year_differs.push({ key: entry.key, date: d.date });
  entry.words = score?.words ?? 0;
  entry.garble = score
    ? { weird: score.weird, singleton: score.singleton }
    : null;
  if (entry.treatment === "full" && score && !isReadable(score)) {
    entry.treatment = "title_only";
    entry.reason = "the machine-read text layer is not readable";
    report.unreadable.push({ key: entry.key, ...entry.garble });
  }
}

function textRecordFor(entry, primary, text, st, report) {
  const hasText = text && text.length >= MIN_TEXT_CHARS;
  const searchable = entry.treatment === "full";
  // Withdrawn or superseded opinions are kept as evidence for the status
  // quotes and never indexed.
  if (!hasText || !(searchable || (entry.treatment === "left_out" && st)))
    return null;
  const masked = maskNumbers(text);
  if (searchable) {
    if (masked.masked > 0 || masked.dropped > 0)
      report.privacy.numbers_masked.push({
        key: entry.key,
        count: masked.masked,
        lines_dropped: masked.dropped,
      });
    const names = scanNames(masked.text);
    if (names.honorific + names.role > 0)
      report.privacy.names_to_review.push({ key: entry.key, ...names });
  }
  return {
    file: primary.name,
    key: entry.key,
    url: primary.url,
    kind: "opinion",
    text: masked.text,
  };
}

function processRow(row, ctx) {
  const { docs, textByFile, errorByFile, status, scoreByKey, report } = ctx;
  const primary = fileFor(row.url, docs);
  const st = status.get(keyOf(row.number, row.year));
  const entry = newEntry(row, primary, st);
  const text = primary?.path ? textByFile.get(primary.name) : undefined;
  const extractionError = primary?.path ? errorByFile.get(primary.name) : null;
  Object.assign(
    entry,
    firstTreatment(row, entry, st, primary, text, extractionError, report),
  );
  if (
    text &&
    text.length >= MIN_TEXT_CHARS &&
    entry.treatment !== "title_only"
  ) {
    applyCitationCheck(
      entry,
      row,
      text,
      primary,
      report,
      st?.effect === "excluded",
    );
    applyDateAndGarble(entry, row, text, scoreByKey.get(entry.key), report);
  }
  return {
    entry,
    record: primary ? textRecordFor(entry, primary, text, st, report) : null,
  };
}

// ------------------------------------------------------------------- pipeline

function worstGarbled(records, entries) {
  const scores = garbleScores(
    records
      .filter((r) => r.kind === "opinion")
      .map((r) => ({ key: r.key, text: r.text })),
  );
  return scores
    .sort((a, b) => b.weird - a.weird || b.singleton - a.singleton)
    .slice(0, 20)
    .map((s) => ({
      ...s,
      treatment: entries.find((r) => r.key === s.key)?.treatment,
    }));
}

function scoreOpinions(extracted, textByFile) {
  const readable = extracted
    .filter(
      (e) =>
        e.kind === "opinion" && textByFile.get(e.name).length >= MIN_TEXT_CHARS,
    )
    .map((e) => ({ key: e.key, text: textByFile.get(e.name) }));
  return new Map(garbleScores(readable).map((s) => [s.key, s]));
}

/**
 * @param {{indexDir:string, docsDir:string, retrieved:string, log?:(s:string)=>void}} args
 */
export async function ingest({ indexDir, docsDir, retrieved, log = () => {} }) {
  const { pages, notFound } = loadIndexPages(indexDir);
  const { rows, problems } = readIndex(pages);
  if (problems.length > 0)
    throw new Error(`index pages do not reconcile:\n${problems.join("\n")}`);
  log(
    `index: ${pages.length} pages, ${rows.length} rows (no index for ${notFound.join(", ")})`,
  );

  const docs = mapDocuments(docsDir);
  const wanted = wantedFiles(rows, docs);
  const files = [...wanted.values()].filter((f) => f.path);
  log(
    `documents: ${files.length} of ${wanted.size} linked files are in the folder`,
  );
  const extracted = await mapLimit(files, 4, async (f) => ({
    ...f,
    ...(await extractText(f.path)),
  }));
  const repairs = JSON.parse(readFileSync(REPAIRS_PATH, "utf8")).repairs;
  const repaired = extracted.map((e) =>
    applyRepairs(normalizeExtracted(e.text), repairs, e.name),
  );
  const textByFile = new Map(
    extracted.map((e, i) => [e.name, repaired[i].text]),
  );
  const errorByFile = new Map(extracted.map((e) => [e.name, e.error]));

  const table = JSON.parse(readFileSync(STATUS_TABLE_PATH, "utf8"));
  const status = verifyStatusTable(table, { rows, textByFile });
  const report = newReport(retrieved, pages, notFound, rows);
  report.hand_repairs = repaired.flatMap((r) => r.applied);
  report.tables_unchecked = extracted
    .filter((e) => e.tablesError)
    .map((e) => ({ file: e.name, error: e.tablesError }));
  const ctx = {
    docs,
    textByFile,
    errorByFile,
    status,
    scoreByKey: scoreOpinions(extracted, textByFile),
    report,
  };

  const processed = rows.map((row) => processRow(row, ctx));
  const entries = processed.map((p) => p.entry);
  const records = processed.map((p) => p.record).filter(Boolean);
  const notices = extracted
    .filter((e) => e.kind === "notice")
    .map((f) => ({
      file: f.name,
      key: null,
      url: f.url,
      kind: "notice",
      text: maskNumbers(textByFile.get(f.name)).text,
    }));

  const tables = tablesRecord(entries, extracted);
  report.garbled_worst = worstGarbled(records, entries);
  report.counts = { full: 0, title_only: 0, left_out: 0 };
  for (const r of entries) report.counts[r.treatment]++;
  report.words_in_full_text = entries
    .filter((r) => r.treatment === "full")
    .reduce((a, r) => a + r.words, 0);
  return {
    rows: entries,
    texts: [...records, ...notices],
    tables,
    report,
    status,
  };
}

/** The tables of every opinion that is indexed as full text, numbers masked. */
function tablesRecord(entries, extracted) {
  const fileKey = new Map(
    entries.filter((r) => r.treatment === "full").map((r) => [r.file, r.key]),
  );
  const regions = extracted
    .filter((e) => e.tables?.length > 0 && fileKey.has(e.name))
    .flatMap((e) =>
      e.tables.map((t) => ({
        key: fileKey.get(e.name),
        file: e.name,
        page: t.page,
        cells: t.cells.map((c) => maskNumbers(c).text),
      })),
    );
  return {
    method:
      "rows of two or more cells (runs of text 30 or more units apart) from pdftohtml -xml, three or more on a page",
    not_checked_word_files: entries
      .filter((r) => r.treatment === "full" && !r.file?.endsWith(".pdf"))
      .map((r) => r.key),
    regions,
  };
}

// --------------------------------------------------------------------- output

// The status VA's own words give an opinion the app must not show as live.
const excludedMark = (st) =>
  st?.effect === "excluded" ? { excluded: st.status } : {};

export function writeSource(
  { rows, texts, tables, report, status },
  outDir,
  retrieved,
) {
  mkdirSync(outDir, { recursive: true });
  const sorted = [...rows].sort(
    (a, b) => a.year - b.year || a.number - b.number,
  );
  const opinions = {
    source: "VA precedent opinion index pages and the documents they link",
    retrieved,
    rows: sorted,
  };
  writeFileSync(
    path.join(outDir, "opinions.json"),
    `${JSON.stringify(opinions, null, 1)}\n`,
  );
  const lines = [...texts]
    .sort((a, b) => a.file.localeCompare(b.file))
    .map((t) => JSON.stringify(t));
  writeFileSync(path.join(outDir, "text.jsonl"), `${lines.join("\n")}\n`);
  writeFileSync(
    path.join(outDir, "tables.json"),
    `${JSON.stringify(tables, null, 1)}\n`,
  );
  writeFileSync(
    path.join(outDir, "report.json"),
    `${JSON.stringify(report, null, 1)}\n`,
  );
  const titled = sorted
    .filter((r) => r.url && r.title)
    .map((r) => ({
      number: r.number,
      year: r.year,
      title: r.title,
      url: r.url,
      retrieved,
      ...excludedMark(status.get(r.key)),
    }));
  const titles = {
    source:
      "VA precedent opinion index pages, https://www.va.gov/OGC/opinions/<year>PrecedentOpinions.asp",
    retrieved,
    opinions: titled,
  };
  // The checked-in list is rewritten only by a run that writes the checked-in
  // source folder; a run with another --out keeps its own copy beside its files.
  const titlesPath =
    path.resolve(outDir) === path.resolve(SOURCE_DIR)
      ? TITLES_PATH
      : path.join(outDir, "ogc-official-titles.json");
  writeFileSync(titlesPath, `${JSON.stringify(titles, null, 2)}\n`);
}

function parseArgs(argv) {
  const out = { out: SOURCE_DIR };
  for (const a of argv) {
    const m = /^--([a-z]+)=(.*)$/.exec(a);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  for (const need of ["index", "docs", "retrieved"]) {
    if (!args[need]) throw new Error(`--${need}=... is required`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(args.retrieved))
    throw new Error("--retrieved must be yyyy-mm-dd");
  if (!existsSync(args.index) || !existsSync(args.docs))
    throw new Error("--index and --docs must be folders");
  const result = await ingest({
    indexDir: args.index,
    docsDir: args.docs,
    retrieved: args.retrieved,
    log: (s) => process.stdout.write(`[ogc-ingest] ${s}\n`),
  });
  writeSource(result, args.out, args.retrieved);
  const { counts, citation_mismatches: mm } = result.report;
  process.stdout.write(
    `[ogc-ingest] wrote ${path.relative(process.cwd(), args.out)}: ${counts.full} full text, ${counts.title_only} title only, ${counts.left_out} left out; ${mm.length} citation mismatches\n`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    process.stderr.write(`[ogc-ingest] FAILED: ${e.message}\n`);
    process.exit(1);
  });
}
