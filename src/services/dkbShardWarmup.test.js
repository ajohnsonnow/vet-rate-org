import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mocks = vi.hoisted(() => ({
  shardIds: ["ecfr", "cavc", "ogc"],
  embedQuery: vi.fn(),
}));

vi.mock("../utils/unifiedAIService", () => ({
  getDKBShardIdsInUse: vi.fn(async () => mocks.shardIds),
}));
vi.mock("./legalRag.js", () => ({ embedQuery: mocks.embedQuery }));

import { startShardWarmup, _resetForTesting } from "./dkbShardWarmup";
import {
  loadRegistry,
  _resetForTesting as resetRegistry,
} from "./dkbShardRegistry";
import { FULL_DKB_GROUNDING_KEY } from "../utils/dkbGroundingFlag";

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
    {
      id: "cavc",
      layout: "shard",
      path: "/dkb-index/cavc",
      tier_rank: 3,
      parts: [
        { chunks: "chunks.part0.jsonl", vectors: "vectors.part0.bin" },
        { chunks: "chunks.part1.jsonl", vectors: "vectors.part1.bin" },
      ],
    },
    {
      id: "ecfr",
      layout: "legal-index",
      path: "/legal-index/v0.1.0",
      tier_rank: 1,
      parts: [{ chunks: "chunks/ecfr.jsonl", vectors: "vectors/ecfr.bin" }],
    },
    {
      id: "bva",
      layout: "shard",
      path: "/dkb-index/bva",
      tier_rank: 4,
      parts: [{ chunks: "chunks.part0.jsonl", vectors: "vectors.part0.bin" }],
    },
  ],
};

const log = {
  requests: [],
  drained: new Set(),
  signals: new Map(),
  holds: new Map(),
};

function body(url, signal) {
  let sent = 0;
  return new ReadableStream({
    async pull(controller) {
      await log.holds.get(url);
      if (signal?.aborted) {
        controller.error(new DOMException("aborted", "AbortError"));
        return;
      }
      if (sent++ < 3) {
        controller.enqueue(new Uint8Array(16));
        return;
      }
      log.drained.add(url);
      controller.close();
    },
  });
}

function stubFetch(overrides = {}) {
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    const path = String(url);
    log.requests.push(path);
    log.signals.set(path, init.signal);
    if (path.endsWith("registry.json")) {
      return new Response(JSON.stringify(REGISTRY));
    }
    if (overrides[path]) return overrides[path](init);
    return new Response(body(path, init.signal), { status: 200 });
  });
}

const shardRequests = () => log.requests.filter((u) => !u.endsWith(".json"));
const flush = () => new Promise((resolve) => setTimeout(resolve, 20));

async function finished(count) {
  await vi.waitFor(() => expect(shardRequests()).toHaveLength(count));
  await vi.waitFor(() =>
    expect(log.drained.size).toBeGreaterThanOrEqual(count),
  );
}

const turnFlagOn = () => localStorage.setItem(FULL_DKB_GROUNDING_KEY, "true");

beforeEach(() => {
  _resetForTesting();
  resetRegistry();
  localStorage.clear();
  log.requests.length = 0;
  log.drained.clear();
  log.signals.clear();
  log.holds.clear();
  mocks.shardIds = ["ecfr", "cavc", "ogc"];
  mocks.embedQuery.mockReset();
  mocks.embedQuery.mockResolvedValue(new Float32Array(384));
  stubFetch();
});

afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(globalThis.navigator, "connection", {
    value: undefined,
    configurable: true,
  });
});

describe("startShardWarmup gates", () => {
  it("starts nothing while full-corpus grounding is off", async () => {
    startShardWarmup();
    await flush();

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(mocks.embedQuery).not.toHaveBeenCalled();
  });

  it("an off call does not use up the one start: turning the flag on later starts it", async () => {
    startShardWarmup();
    turnFlagOn();
    startShardWarmup();

    await finished(8);
  });

  it("starts nothing when the browser asks to save data", async () => {
    turnFlagOn();
    Object.defineProperty(globalThis.navigator, "connection", {
      value: { saveData: true },
      configurable: true,
    });

    startShardWarmup();
    await flush();

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(mocks.embedQuery).not.toHaveBeenCalled();
  });

  it("runs at most once per page load", async () => {
    turnFlagOn();
    startShardWarmup();
    startShardWarmup();
    await finished(8);
    startShardWarmup();
    await flush();

    const counts = new Map();
    for (const url of log.requests) {
      counts.set(url, (counts.get(url) ?? 0) + 1);
    }
    expect([...counts.values()].every((n) => n === 1)).toBe(true);
    expect(mocks.embedQuery).toHaveBeenCalledTimes(1);
  });
});

describe("startShardWarmup work", () => {
  it("fetches the in-use shards one part at a time, most authoritative first, and nothing else", async () => {
    turnFlagOn();
    startShardWarmup();
    await finished(8);

    expect(shardRequests()).toEqual([
      "/legal-index/v0.1.0/chunks/ecfr.jsonl",
      "/legal-index/v0.1.0/vectors/ecfr.bin",
      "/dkb-index/cavc/chunks.part0.jsonl",
      "/dkb-index/cavc/vectors.part0.bin",
      "/dkb-index/cavc/chunks.part1.jsonl",
      "/dkb-index/cavc/vectors.part1.bin",
      "/dkb-index/ogc/chunks.part0.jsonl",
      "/dkb-index/ogc/vectors.part0.bin",
    ]);
  });

  it("leaves out a shard the chosen backend does not query", async () => {
    turnFlagOn();
    mocks.shardIds = ["ecfr", "ogc"];
    startShardWarmup();
    await finished(4);
    await flush();

    expect(shardRequests().some((u) => u.includes("cavc"))).toBe(false);
  });

  it("does not start a part until the previous one has been read to its end", async () => {
    turnFlagOn();
    let release;
    log.holds.set(
      "/dkb-index/cavc/vectors.part0.bin",
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    startShardWarmup();
    await vi.waitFor(() =>
      expect(shardRequests()).toContain("/dkb-index/cavc/vectors.part0.bin"),
    );
    await flush();

    expect(shardRequests().some((u) => u.includes("part1"))).toBe(false);
    release();
    await finished(8);
  });

  it("reads every response to its last byte, so the HTTP cache entry is complete", async () => {
    turnFlagOn();
    startShardWarmup();
    await finished(8);

    expect(log.drained.size).toBe(8);
  });

  it("starts the embedder with a fixed phrase, never a question", async () => {
    turnFlagOn();
    startShardWarmup();
    await finished(8);

    expect(mocks.embedQuery).toHaveBeenCalledTimes(1);
    expect(mocks.embedQuery).toHaveBeenCalledWith("warm up");
  });
});

describe("startShardWarmup stops", () => {
  it("aborts the download in flight when another tab turns the flag off", async () => {
    turnFlagOn();
    log.holds.set("/dkb-index/cavc/chunks.part0.jsonl", new Promise(() => {}));
    startShardWarmup();
    await vi.waitFor(() =>
      expect(shardRequests()).toContain("/dkb-index/cavc/chunks.part0.jsonl"),
    );

    localStorage.removeItem(FULL_DKB_GROUNDING_KEY);
    window.dispatchEvent(
      new StorageEvent("storage", { key: FULL_DKB_GROUNDING_KEY }),
    );

    expect(log.signals.get("/dkb-index/cavc/chunks.part0.jsonl").aborted).toBe(
      true,
    );
  });

  it("ignores a storage event for some other key", async () => {
    turnFlagOn();
    log.holds.set("/dkb-index/cavc/chunks.part0.jsonl", new Promise(() => {}));
    startShardWarmup();
    await vi.waitFor(() =>
      expect(shardRequests()).toContain("/dkb-index/cavc/chunks.part0.jsonl"),
    );

    window.dispatchEvent(new StorageEvent("storage", { key: "other" }));

    expect(log.signals.get("/dkb-index/cavc/chunks.part0.jsonl").aborted).toBe(
      false,
    );
  });

  it("starts no further part once the flag is off in this tab", async () => {
    turnFlagOn();
    let release;
    log.holds.set(
      "/legal-index/v0.1.0/vectors/ecfr.bin",
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    startShardWarmup();
    await vi.waitFor(() =>
      expect(shardRequests()).toContain("/legal-index/v0.1.0/vectors/ecfr.bin"),
    );

    localStorage.removeItem(FULL_DKB_GROUNDING_KEY);
    release();
    await flush();
    await flush();

    expect(shardRequests()).toEqual([
      "/legal-index/v0.1.0/chunks/ecfr.jsonl",
      "/legal-index/v0.1.0/vectors/ecfr.bin",
    ]);
  });

  it("aborts the download in flight when the page is going away", async () => {
    turnFlagOn();
    log.holds.set("/dkb-index/cavc/chunks.part0.jsonl", new Promise(() => {}));
    startShardWarmup();
    await vi.waitFor(() =>
      expect(shardRequests()).toContain("/dkb-index/cavc/chunks.part0.jsonl"),
    );

    window.dispatchEvent(new Event("pagehide"));

    expect(log.signals.get("/dkb-index/cavc/chunks.part0.jsonl").aborted).toBe(
      true,
    );
  });
});

const spyOnConsole = () => [
  vi.spyOn(console, "error").mockImplementation(() => {}),
  vi.spyOn(console, "warn").mockImplementation(() => {}),
  vi.spyOn(console, "log").mockImplementation(() => {}),
  vi.spyOn(console, "info").mockImplementation(() => {}),
];

function collectUnhandledRejections() {
  const unhandled = [];
  const collect = (reason) => unhandled.push(reason);
  let savedListeners = [];

  beforeEach(() => {
    unhandled.length = 0;
    savedListeners = process.listeners("unhandledRejection");
    process.removeAllListeners("unhandledRejection");
    process.on("unhandledRejection", collect);
  });

  afterEach(() => {
    process.removeListener("unhandledRejection", collect);
    for (const listener of savedListeners) {
      process.on("unhandledRejection", listener);
    }
  });

  return async (spies) => {
    await flush();
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    expect(unhandled).toEqual([]);
  };
}

describe("startShardWarmup failure is silent", () => {
  const expectSilent = collectUnhandledRejections();

  it("a network error stops the warm-up without throwing or logging", async () => {
    turnFlagOn();
    const spies = spyOnConsole();
    stubFetch({
      "/dkb-index/cavc/chunks.part0.jsonl": async () => {
        throw new TypeError("Failed to fetch");
      },
    });

    expect(() => startShardWarmup()).not.toThrow();
    await flush();
    await flush();

    expect(shardRequests().some((u) => u.includes("ogc"))).toBe(false);
    await expectSilent(spies);
  });

  it("an HTTP error stops the warm-up without throwing or logging", async () => {
    turnFlagOn();
    const spies = spyOnConsole();
    stubFetch({
      "/legal-index/v0.1.0/chunks/ecfr.jsonl": async () =>
        new Response("nope", { status: 503 }),
    });

    startShardWarmup();
    await flush();
    await flush();

    expect(shardRequests().some((u) => u.includes("cavc"))).toBe(false);
    await expectSilent(spies);
  });

  it("an unreachable registry is silent too", async () => {
    turnFlagOn();
    const spies = spyOnConsole();
    globalThis.fetch = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });

    expect(() => startShardWarmup()).not.toThrow();
    await flush();

    await expectSilent(spies);
  });

  it("an embedder that cannot start is silent and does not stop the shards", async () => {
    turnFlagOn();
    const spies = spyOnConsole();
    mocks.embedQuery.mockRejectedValue(new Error("model download failed"));

    startShardWarmup();
    await finished(8);

    await expectSilent(spies);
  });

  it("a registry fetch that failed during the warm-up does not fail the first question's own fetch", async () => {
    turnFlagOn();
    spyOnConsole();
    globalThis.fetch = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    startShardWarmup();
    await flush();

    stubFetch();
    const registry = await loadRegistry();

    expect(registry.shards.map((shard) => shard.id)).toContain("cavc");
  });
});
