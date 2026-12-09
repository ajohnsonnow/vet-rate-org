import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { loadRegistry, _resetForTesting } from "./dkbShardRegistry";

const REGISTRY = {
  version: 1,
  shards: [
    {
      id: "ogc",
      layout: "shard",
      path: "/dkb-index/ogc",
      tier_rank: 5,
      parts: [{ chunks: "chunks.part0.jsonl", vectors: "vectors.part0.bin" }],
    },
  ],
};

function deferredFetch() {
  const pending = [];
  globalThis.fetch = vi.fn(
    () =>
      new Promise((resolve, reject) => {
        pending.push({
          succeed: () => resolve(new Response(JSON.stringify(REGISTRY))),
          fail: () => reject(new TypeError("Failed to fetch")),
        });
      }),
  );
  return pending;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  _resetForTesting();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("loadRegistry caching", () => {
  it("fetches once however many times a loaded registry is asked for", async () => {
    globalThis.fetch = vi.fn(
      async () => new Response(JSON.stringify(REGISTRY)),
    );

    await loadRegistry();
    await loadRegistry();
    await loadRegistry();

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("calls made while the first fetch is running share it", async () => {
    const pending = deferredFetch();

    const calls = [loadRegistry(), loadRegistry(), loadRegistry()];
    pending[0].succeed();
    await Promise.all(calls);

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("tries again after a failed fetch", async () => {
    const pending = deferredFetch();
    const first = loadRegistry().catch(() => null);
    pending[0].fail();
    await first;
    await settle();

    const second = loadRegistry();
    pending[1].succeed();

    expect((await second).shards).toHaveLength(1);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  it("a late failure of an older load does not clear a newer forced load", async () => {
    const pending = deferredFetch();
    const older = loadRegistry().catch(() => null);
    const newer = loadRegistry({ force: true });

    pending[0].fail();
    await older;
    await settle();
    const joined = loadRegistry();

    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    pending[1].succeed();
    await Promise.all([newer, joined]);
  });
});
