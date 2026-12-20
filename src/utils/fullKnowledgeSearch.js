/**
 * What "Search VA's full source library" downloads, for the size shown next to
 * the switch in Settings. Kept apart from aiSystemPrompts.js (a large module
 * the settings menu should not pull in); fullKnowledgeSearch.test.js checks
 * these numbers against the shipped files and against that module's shard list.
 *
 * Shard sizes are the chunk file plus the vector file of every part, in bytes,
 * as of the 2026-12-20 rebuild of the General Counsel opinions. The files are
 * served as binary/octet-stream with no content encoding (measured against the
 * live site), so the bytes over the network are the bytes on disk.
 *
 * The search model is the bytes a Chromium browser fetched on first use
 * (measured 2026-12-20, all of it from huggingface.co and cdn.jsdelivr.net):
 * the 34,034,036-byte quantized model, its tokenizer and config, the ONNX
 * runtime files transformers.js loads from jsdelivr, and the gzipped
 * transformers.js code chunk. It is shared with other features that use the
 * same model, so a veteran who has already used one downloads none of it.
 */

export const FULL_SEARCH_ONDEVICE_SHARDS = Object.freeze([
  "ecfr",
  "m21_1",
  "m21_5",
  "ogc",
]);
export const FULL_SEARCH_COURT_SHARDS = Object.freeze(["cavc", "fedcir"]);

export const FULL_SEARCH_SHARD_BYTES = Object.freeze({
  ecfr: 2_617_637,
  m21_1: 16_113_444,
  m21_5: 1_487_802,
  ogc: 1_011_173,
  cavc: 36_799_405,
  fedcir: 21_846_051,
});

export const FULL_SEARCH_EMBEDDER_MODEL = "Xenova/bge-small-en-v1.5";
export const FULL_SEARCH_EMBEDDER_BYTES = 37_450_000;

const sum = (ids) =>
  ids.reduce((total, id) => total + FULL_SEARCH_SHARD_BYTES[id], 0);

/**
 * Bytes a first-time download costs. `courts` is true when the AI backend also
 * searches federal court decisions (Cloud AI, a local server), false for the
 * on-device backends and for the moment before any backend is ready.
 */
export function fullSearchDownloadBytes({ courts }) {
  return (
    FULL_SEARCH_EMBEDDER_BYTES +
    sum(FULL_SEARCH_ONDEVICE_SHARDS) +
    (courts ? sum(FULL_SEARCH_COURT_SHARDS) : 0)
  );
}

// Decimal megabytes, the unit a data plan or a router counts in.
export function fullSearchDownloadMB({ courts }) {
  return Math.round(fullSearchDownloadBytes({ courts }) / 1_000_000);
}
