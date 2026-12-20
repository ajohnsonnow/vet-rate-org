/**
 * dkbShardWarmup - fills the browser's HTTP cache with the shard files that
 * full-corpus grounding reads, and starts the query embedder, when the
 * veteran opens the assistant. Without it the first question after a page
 * load downloads every shard inside the 4 s retrieval limit and falls back to
 * flat-file context.
 *
 * It only reads: each response is drained chunk by chunk and dropped, so the
 * "one part resident at a time" rule of dkbShardedRag.js still holds. Shard
 * requests use the same URLs and fetch options as loadPart, so a question
 * asked mid-warm-up joins the download in flight instead of starting another.
 *
 * It relies on the browser keeping what it drained. Some browsers (an
 * in-memory cache, as in a private window) drop the large files. After each
 * file the warm-up asks the cache whether the entry is there, and stops for
 * the rest of the page load at the first file that is not.
 */

import {
  isFullDKBGroundingEnabled,
  subscribeFullDKBGrounding,
} from "../utils/dkbGroundingFlag";

const EMBEDDER_WARMUP_TEXT = "warm up";

let started = false;

async function drain(url, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    throw new Error(`${url} → HTTP ${res.status}`);
  }
  const reader = res.body.getReader();
  for (;;) {
    const { done } = await reader.read();
    if (done) return;
  }
}

// A cache-only request: it never touches the network, and it answers for an
// entry that is present but stale (every shard response is revalidated on
// use). A browser that did not keep the file, such as one with an in-memory
// cache, fails the request instead. When it fails the browser itself prints a
// "net::ERR_CACHE_MISS" line; nothing here logs.
async function isKept(url) {
  try {
    const res = await fetch(url, {
      cache: "only-if-cached",
      mode: "same-origin",
    });
    await res.body?.cancel();
    return res.ok;
  } catch {
    return false;
  }
}

async function warmFile(url, signal) {
  await drain(url, signal);
  if (await isKept(url)) return;
  throw new Error(`${url} is not kept by the HTTP cache`);
}

async function warmEmbedder(signal) {
  if (signal.aborted) return;
  const { embedQuery } = await import("./legalRag.js");
  await embedQuery(EMBEDDER_WARMUP_TEXT);
}

// Shards every mode queries come first, then the rest. Each group is ordered
// smallest first, approximately: the registry gives only the vector size of a
// part, and that does not always follow the chunk size. The rest are only
// fetched while the effective mode queries them, and none are while no backend
// is ready.
function planParts(registry, selectShards, { always, possible }) {
  const everyMode = new Set(always);
  const bytes = (shard) => shard.parts.reduce((n, p) => n + (p.bytes || 0), 0);
  return {
    everyMode,
    parts: selectShards(registry, { only: possible })
      .sort(
        (a, b) =>
          Number(everyMode.has(b.id)) - Number(everyMode.has(a.id)) ||
          bytes(a) - bytes(b) ||
          a.tier_rank - b.tier_rank,
      )
      .flatMap((shard) => shard.parts.map((part) => ({ shard, part }))),
  };
}

async function warmShards(controller) {
  const [
    { loadRegistry, selectShards, partUrls },
    { getDKBShardIdsInUse, getDKBShardIdsByNeed },
  ] = await Promise.all([
    import("./dkbShardRegistry.js"),
    import("../utils/unifiedAIService"),
  ]);
  const [registry, byNeed] = await Promise.all([
    loadRegistry(),
    getDKBShardIdsByNeed(),
  ]);
  const { everyMode, parts } = planParts(registry, selectShards, byNeed);
  while (parts.length) {
    const inUse = new Set(await getDKBShardIdsInUse());
    if (controller.signal.aborted || !isFullDKBGroundingEnabled()) {
      controller.abort();
      return;
    }
    const next = parts.findIndex(
      ({ shard }) => everyMode.has(shard.id) || inUse.has(shard.id),
    );
    if (next < 0) return;
    const [{ shard, part }] = parts.splice(next, 1);
    const urls = partUrls(shard, part);
    await Promise.all([
      warmFile(urls.chunks, controller.signal),
      warmFile(urls.vectors, controller.signal),
    ]);
  }
}

async function run(controller) {
  await Promise.all([
    warmShards(controller).catch(() => controller.abort()),
    warmEmbedder(controller.signal).catch(() => {}),
  ]);
}

/**
 * Start the warm-up. Safe to call on every open: it does nothing while
 * full-corpus grounding is off or the browser asks to save data, and runs at
 * most once per page load (a switch turned off and on again starts a new one).
 * Never throws and never logs.
 */
export function startShardWarmup() {
  if (started) return;
  if (!isFullDKBGroundingEnabled()) return;
  if (globalThis.navigator?.connection?.saveData) return;
  started = true;

  const controller = new AbortController();
  const abort = () => controller.abort();
  // Turned off in this tab, or in another one, or storage cleared there. The
  // veteran who turned it off gets no more download, and the next time the
  // switch is on the assistant's open starts a fresh warm-up: this one was
  // stopped on purpose, not by a failure.
  const stopWhenOff = () => {
    if (isFullDKBGroundingEnabled()) return;
    abort();
    started = false;
  };
  const unsubscribe = subscribeFullDKBGrounding(stopWhenOff);
  window.addEventListener("pagehide", abort, { once: true });
  run(controller).finally(() => {
    window.removeEventListener("pagehide", abort);
    unsubscribe();
  });
}

export function _resetForTesting() {
  started = false;
}
