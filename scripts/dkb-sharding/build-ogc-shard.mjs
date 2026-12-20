#!/usr/bin/env node
/**
 * build-ogc-shard.mjs - build the VA General Counsel precedent-opinion shard
 * from the checked-in source data in scripts/legal-ingestion/ogc-source/
 * (written by ogc-ingest.mjs from VA's own index pages and documents).
 *
 * Every chunk is VA's own text as saved in ogc-source/text.jsonl (downloaded
 * 2026-12-19; the build checks against that copy, not against VA's site), cut
 * at paragraph ends (only whitespace and line-end hyphens differ from the
 * saved document), with the opinion's citation, VA's
 * title for it, its date and the address of its own document. An opinion is in
 * the shard only if ogc-keep-list.json names it: the list is an allow list, so
 * an opinion that is new, forgotten or not named is out. Opinions VA withdrew,
 * overruled or fully superseded are listed in ogc-status-table.json, quote by
 * quote, and can never be on the allow list; an opinion VA amended carries
 * that status in every one of its chunks.
 *
 * The vector for a chunk is made from "citation - title" followed by the text,
 * so a fragment from the middle of an opinion still says which opinion and
 * subject it belongs to; only the vector sees that prefix.
 *
 * Usage:
 *   node scripts/dkb-sharding/build-ogc-shard.mjs                       # real embed -> public/dkb-index/ogc
 *   node scripts/dkb-sharding/build-ogc-shard.mjs --embed=stub --out=<dir>  # pipeline test only
 *   node scripts/dkb-sharding/build-registry.mjs                        # then refresh the registry
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildShard, stubEmbed } from "./build-shard.mjs";
import { MACHINE_READ_NOTE_FROM } from "../legal-ingestion/ogc-checks.mjs";
import { holdsTable } from "../legal-ingestion/ogc-tables.mjs";
import {
  chunkParagraphs,
  comparable,
  hyphenVocabulary,
  toParagraphs,
  withoutLayoutLines,
} from "../legal-ingestion/ogc-text.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
export const SOURCE_DIR = path.join(
  ROOT,
  "scripts",
  "legal-ingestion",
  "ogc-source",
);
export const STATUS_TABLE_PATH = path.join(
  ROOT,
  "scripts",
  "legal-ingestion",
  "ogc-status-table.json",
);
export const KEEP_LIST_PATH = path.join(
  ROOT,
  "scripts",
  "legal-ingestion",
  "ogc-keep-list.json",
);
const SHARD_SOURCE = "ogc";

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const readLines = (file) =>
  readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));

export function loadSource(
  dir = SOURCE_DIR,
  tablePath = STATUS_TABLE_PATH,
  keepPath = KEEP_LIST_PATH,
) {
  const opinions = readJson(path.join(dir, "opinions.json"));
  const texts = readLines(path.join(dir, "text.jsonl"));
  const tables = readJson(path.join(dir, "tables.json"));
  return {
    opinions,
    texts,
    tables,
    table: readJson(tablePath),
    keep: readJson(keepPath).keep,
  };
}

const TABLE_NOTE =
  "A table in VA's document is not shown here because its columns cannot be read in order; read VA's own document at the link for the table.";

const PAGE_NOTE =
  "A passage of VA's document is not shown here because the text extraction mixed two columns around a page break; read VA's own document at the link.";

const MACHINE_READ_NOTE =
  "This text was read from a scanned page by a machine and may misread some characters; check VA's own document before relying on exact numbers or wording.";

/** The status words a chunk carries: our label, then VA's own quoted words. */
export function statusFields(entry) {
  const quotes = entry.quotes.map((q) => `"${q.text}"`).join("; ");
  return {
    status: entry.status,
    status_note: `${entry.label}. VA's words: ${quotes}`,
  };
}

/**
 * The date line of a chunk. An older opinion VA reissued as a precedent opinion
 * says so in its own text, and the date it prints is the reissue date: the line
 * then reads "reissued on <date>" with VA's words for the opinion it replaces.
 */
export function dateField(row) {
  const date = row.date ?? String(row.year);
  if (!row.reissued) return date;
  const earlier = row.reissued.earlier_date
    ? `${row.reissued.earlier}, dated ${row.reissued.earlier_date}`
    : row.reissued.earlier;
  const lead = row.date ? `reissued on ${row.date}` : `${row.year}, reissued`;
  return `${lead} (VA's document says it was previously issued as ${earlier})`;
}

function shared(row, status) {
  const fields = {};
  fields.opinion_date = dateField(row);
  if (status && status.effect !== "excluded")
    Object.assign(fields, statusFields(status));
  return fields;
}

const idFor = (row, seq) => `ogc:${row.key}:${String(seq).padStart(3, "0")}`;

function baseEntry(row, seq, retrieved) {
  return {
    dkb_id: idFor(row, seq),
    id: idFor(row, seq),
    source: SHARD_SOURCE,
    citation: row.citation,
    title: row.title,
    url: row.url,
    date_added: retrieved,
  };
}

// A page marker that shares its line with text means the extraction mixed two
// columns around a page break; a chunk holding one reads as scrambled VA text,
// so it is left out. Chunk numbers keep their place, so the others do not move.
const PAGE_BREAK_INSIDE_TEXT = /<\s*page/i;

/** An opinion's passages, and which of them are withheld and why. */
function passagesOf(row, text, vocabulary, tablesByKey) {
  const pieces = chunkParagraphs(toParagraphs(text, vocabulary));
  const pageBreak = pieces.map((piece) => PAGE_BREAK_INSIDE_TEXT.test(piece));
  const table = pieces.map(
    (piece, i) =>
      !pageBreak[i] && holdsTable(piece, tablesByKey.get(row.key), comparable),
  );
  return { pieces, pageBreak, table };
}

function fullEntries(row, text, vocabulary, status, ctx) {
  const { pieces, pageBreak, table } = passagesOf(
    row,
    text,
    vocabulary,
    ctx.tablesByKey,
  );
  const extra = shared(row, status);
  if ((row.garble?.weird ?? 0) >= MACHINE_READ_NOTE_FROM)
    extra.text_note = MACHINE_READ_NOTE;
  const notes = [
    extra.text_note,
    table.some(Boolean) && TABLE_NOTE,
    pageBreak.some(Boolean) && PAGE_NOTE,
  ].filter(Boolean);
  if (notes.length > 0) extra.text_note = notes.join(" ");
  return pieces.flatMap((piece, i) =>
    pageBreak[i] || table[i]
      ? []
      : [
          {
            ...baseEntry(row, i + 1, ctx.retrieved),
            content: piece,
            embed_input: `${row.citation} - ${row.title}\n${piece}`,
            extra,
          },
        ],
  );
}

// What the earlier generators wrote in place of VA's words. Matched with the
// capitals they used: real opinions say "binding interpretation" in lower case.
const OLD_WORDING =
  /HELD \(BINDING INTERPRETATION\)|LEGAL WEIGHT:|PRACTICAL APPLICATION:|MUST follow this interpretation|could not be retrieved/;
const ID_KEY = /^ogc:(\d{1,3}-\d{4}):\d{3}$/;
const MIN_CHUNK_WORDS = 8;

// Every text note a chunk of a full-text opinion may carry: the three notes in
// the order the builder joins them, any of them left out.
const FULL_TEXT_NOTES = new Set(
  [0, 1, 2, 3, 4, 5, 6, 7].map((mask) =>
    [MACHINE_READ_NOTE, TABLE_NOTE, PAGE_NOTE]
      .filter((_, bit) => mask & (1 << bit))
      .join(" "),
  ),
);

function refusal(entry, why) {
  return new Error(`build-ogc-shard: refusing ${entry.dkb_id}: ${why}`);
}

function refuseOne(entry, { row, status, runOf, keep }) {
  if (!row) throw refusal(entry, "not an opinion on VA's index");
  if (!keep.has(row.key))
    throw refusal(entry, "not on the allow list (ogc-keep-list.json)");
  if (row.treatment !== "full" || status?.effect === "excluded") {
    throw refusal(
      entry,
      `VA withdrew, overruled or superseded it (${status?.status ?? row.reason})`,
    );
  }
  if (OLD_WORDING.test(entry.content))
    throw refusal(entry, "placeholder or invented holding");
  if (entry.url !== row.url || entry.citation !== row.citation) {
    throw refusal(
      entry,
      "citation or link is not the one VA's index gives this opinion",
    );
  }
  if (entry.title !== row.title)
    throw refusal(entry, "title is not VA's title for this opinion");
  if (entry.extra?.opinion_date !== dateField(row))
    throw refusal(entry, "date is not the one VA's document gives");
  if (!String(entry.content ?? "").trim()) throw refusal(entry, "empty text");
  if (!runOf(row.key).includes(comparable(entry.content)))
    throw refusal(entry, "its text is not found in VA's document");
  refuseFullTextShape(entry, row);
  refuseStatus(entry, status);
  refuseNote(entry);
}

function refuseStatus(entry, status) {
  if (!status) {
    if (entry.extra?.status_note || entry.extra?.status)
      throw refusal(entry, "a status VA's words do not give this opinion");
    return;
  }
  const { status_note, status: code } = statusFields(status);
  if (entry.extra?.status_note !== status_note)
    throw refusal(entry, "VA's status for this opinion is missing or changed");
  if (entry.extra?.status !== code)
    throw refusal(entry, "status code is not the one VA's words give");
}

function refuseFullTextShape(entry, row) {
  if (entry.embed_input !== `${row.citation} - ${row.title}\n${entry.content}`)
    throw refusal(entry, "the text the vector is made from was changed");
  if (entry.content.trim().split(/\s+/).length < MIN_CHUNK_WORDS)
    throw refusal(entry, "a fragment of a few words, not a run of VA's text");
}

function refuseNote(entry) {
  const note = entry.extra?.text_note;
  if (note !== undefined && !FULL_TEXT_NOTES.has(note))
    throw refusal(entry, "a note on the text that is not ours");
}

// A passage left out must be said so on every chunk of the opinion that is
// shown; a chunk whose note was dropped reads as if nothing were missing.
function refuseDroppedNotes(entriesByKey, ctx) {
  for (const [key, own] of entriesByKey) {
    const { pieces, pageBreak, table } = passagesOf(
      ctx.rowByKey.get(key),
      ctx.textByKey.get(key),
      ctx.vocabulary,
      ctx.tablesByKey,
    );
    if (pieces.length === 0) continue;
    const wanted = [
      table.some(Boolean) && TABLE_NOTE,
      pageBreak.some(Boolean) && PAGE_NOTE,
    ].filter(Boolean);
    for (const entry of own)
      for (const note of wanted)
        if (!entry.extra?.text_note?.includes(note))
          throw refusal(entry, "the note that a passage is not shown is gone");
  }
}

const withTablesByKey = (tables) => {
  const byKey = new Map();
  for (const region of tables.regions) {
    if (!byKey.has(region.key)) byKey.set(region.key, []);
    byKey.get(region.key).push(region);
  }
  return byKey;
};

const textsByKey = (texts) =>
  new Map(
    texts.filter((t) => t.kind === "opinion").map((t) => [t.key, t.text]),
  );

// The hyphen vocabulary comes from every full-text opinion VA published, not
// only the ones on the allow list, so the allow list does not change how a
// line-end hyphen is read.
const vocabularyOf = (opinions, textByKey) =>
  hyphenVocabulary(
    opinions.rows
      .filter((r) => r.treatment === "full")
      .map((r) => textByKey.get(r.key)),
  );

function refuseBadAllowList(keep, rowByKey, statusByKey) {
  const seen = new Set();
  for (const key of keep) {
    const row = rowByKey.get(key);
    const why =
      (seen.has(key) && "named twice") ||
      (!row && "not an opinion on VA's index") ||
      (row.treatment !== "full" && "not an opinion with readable text") ||
      (statusByKey.get(key)?.effect === "excluded" &&
        "an opinion VA withdrew, overruled or superseded");
    if (why)
      throw new Error(`build-ogc-shard: allow list names ${key}: ${why}`);
    seen.add(key);
  }
}

/**
 * Stop the build when an entry is not VA's own words or not on the allow list:
 * an opinion nobody named in ogc-keep-list.json, one VA withdrew, overruled or
 * superseded, a placeholder or generated holding, text VA's document does not
 * contain, an amended opinion without its status, or a chunk that does not say
 * a passage of its opinion is withheld.
 */
export function refuseUnsourced(
  entries,
  { opinions, texts, tables, table, keep },
) {
  const rowByKey = new Map(opinions.rows.map((r) => [r.key, r]));
  const statusByKey = new Map(table.rows.map((r) => [r.key, r]));
  const textByKey = textsByKey(texts);
  const allowed = new Set(keep);
  const runs = new Map();
  const runOf = (key) => {
    if (!runs.has(key))
      runs.set(key, comparable(withoutLayoutLines(textByKey.get(key) ?? "")));
    return runs.get(key);
  };
  const ids = new Set();
  const entriesByKey = new Map();
  for (const entry of entries) {
    if (ids.has(entry.dkb_id))
      throw refusal(entry, "a second chunk with this id");
    ids.add(entry.dkb_id);
    const key = ID_KEY.exec(entry.dkb_id)?.[1];
    refuseOne(entry, {
      row: rowByKey.get(key),
      status: statusByKey.get(key),
      runOf,
      keep: allowed,
    });
    if (!entriesByKey.has(key)) entriesByKey.set(key, []);
    entriesByKey.get(key).push(entry);
  }
  refuseDroppedNotes(entriesByKey, {
    rowByKey,
    textByKey,
    vocabulary: vocabularyOf(opinions, textByKey),
    tablesByKey: withTablesByKey(tables),
  });
}

/** Every chunk entry for the shard, from the checked-in source data. */
export function buildEntries(source) {
  const { opinions, texts, tables, table, keep } = source;
  const rowByKey = new Map(opinions.rows.map((r) => [r.key, r]));
  const statusByKey = new Map(table.rows.map((r) => [r.key, r]));
  refuseBadAllowList(keep, rowByKey, statusByKey);
  const tablesByKey = withTablesByKey(tables);
  const textByKey = textsByKey(texts);
  const vocabulary = vocabularyOf(opinions, textByKey);
  const entries = keep.flatMap((key) => {
    const row = rowByKey.get(key);
    return fullEntries(
      row,
      textByKey.get(key),
      vocabulary,
      statusByKey.get(key),
      {
        tablesByKey,
        retrieved: opinions.retrieved,
      },
    );
  });
  refuseUnsourced(entries, source);
  return entries;
}

function parseArgs(argv) {
  const out = { embed: "real" };
  for (const a of argv) {
    const m = /^--([a-z]+)=(.*)$/.exec(a);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

/** Real bge-small-en-v1.5 embedder (same model and normalization as the other shards). */
async function realEmbedder() {
  const { pipeline } = await import("@huggingface/transformers");
  process.stdout.write("[ogc-shard] loading bge-small-en-v1.5\n");
  const pipe = await pipeline("feature-extraction", "Xenova/bge-small-en-v1.5");
  return async (text) => {
    const out = await pipe(text, { pooling: "mean", normalize: false });
    const f = new Float32Array(out.data);
    let sum = 0;
    for (let i = 0; i < f.length; i++) sum += f[i] * f[i];
    const norm = Math.sqrt(sum) || 1;
    for (let i = 0; i < f.length; i++) f[i] /= norm;
    return f;
  };
}

function withProgress(embed, total) {
  let done = 0;
  const started = Date.now();
  return async (text) => {
    const vec = await embed(text);
    done++;
    if (done % 250 === 0 || done === total) {
      const seconds = Math.round((Date.now() - started) / 1000);
      process.stdout.write(
        `[ogc-shard] embedded ${done} of ${total} chunks (${seconds}s)\n`,
      );
    }
    return vec;
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const source = loadSource();
  const entries = buildEntries(source);
  if (entries.length === 0)
    throw new Error(
      "build-ogc-shard: no opinion text; not writing an empty shard",
    );
  const outDir = args.out
    ? path.join(args.out, SHARD_SOURCE)
    : path.join(ROOT, "public", "dkb-index", SHARD_SOURCE);
  if (args.embed === "stub") {
    process.stderr.write(
      "[ogc-shard] WARNING: --embed=stub writes fake vectors; pipeline testing only, never commit.\n",
    );
  }
  const base =
    args.embed === "stub" ? async (t) => stubEmbed(t) : await realEmbedder();
  process.stdout.write(
    `[ogc-shard] ${entries.length} chunks from ${source.keep.length} opinions on the allow list of ${source.opinions.rows.length} on VA's index -> ${path.relative(ROOT, outDir)}\n`,
  );
  const meta = await buildShard({
    source: SHARD_SOURCE,
    entries,
    embed: withProgress(base, entries.length),
    outDir,
    fallbackFetchedAt: `${source.opinions.retrieved}T00:00:00.000Z`,
  });
  process.stdout.write(
    `[ogc-shard] DONE - ${meta.entry_count} chunks in ${meta.parts.length} part(s); skipped ${meta.skipped.empty_content} empty and ${meta.skipped.missing_url} without a link\n`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    process.stderr.write(`[ogc-shard] FAILED: ${e.message}\n`);
    process.exit(1);
  });
}
