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
 */

import {
  FULL_DKB_GROUNDING_KEY,
  isFullDKBGroundingEnabled,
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

async function warmEmbedder(signal) {
  if (signal.aborted) return;
  const { embedQuery } = await import("./legalRag.js");
  await embedQuery(EMBEDDER_WARMUP_TEXT);
}

async function warmShards(controller) {
  const [{ loadRegistry, selectShards, partUrls }, { getDKBShardIdsInUse }] =
    await Promise.all([
      import("./dkbShardRegistry.js"),
      import("../utils/unifiedAIService"),
    ]);
  const [registry, ids] = await Promise.all([
    loadRegistry(),
    getDKBShardIdsInUse(),
  ]);
  for (const shard of selectShards(registry, { only: ids })) {
    for (const part of shard.parts) {
      if (controller.signal.aborted || !isFullDKBGroundingEnabled()) {
        controller.abort();
        return;
      }
      const urls = partUrls(shard, part);
      await Promise.all([
        drain(urls.chunks, controller.signal),
        drain(urls.vectors, controller.signal),
      ]);
    }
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
 * most once per page load. Never throws and never logs.
 */
export function startShardWarmup() {
  if (started) return;
  if (!isFullDKBGroundingEnabled()) return;
  if (globalThis.navigator?.connection?.saveData) return;
  started = true;

  const controller = new AbortController();
  const abort = () => controller.abort();
  const onStorage = (event) => {
    if (event.key === FULL_DKB_GROUNDING_KEY && !isFullDKBGroundingEnabled()) {
      abort();
    }
  };
  window.addEventListener("pagehide", abort, { once: true });
  window.addEventListener("storage", onStorage);
  run(controller).finally(() => {
    window.removeEventListener("pagehide", abort);
    window.removeEventListener("storage", onStorage);
  });
}

export function _resetForTesting() {
  started = false;
}
