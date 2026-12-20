import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mocks = vi.hoisted(() => ({
  inUse: ["ecfr", "cavc", "ogc"],
  always: ["ecfr", "ogc"],
  possible: ["ecfr", "cavc", "ogc"],
  embedQuery: vi.fn(),
}));

vi.mock("../utils/unifiedAIService", () => ({
  getDKBShardIdsInUse: vi.fn(async () => mocks.inUse),
  getDKBShardIdsByNeed: vi.fn(async () => ({
    always: mocks.always,
    possible: mocks.possible,
  })),
}));
vi.mock("./legalRag.js", () => ({ embedQuery: mocks.embedQuery }));

import { startShardWarmup, _resetForTesting } from "./dkbShardWarmup";
import {
  loadRegistry,
  _resetForTesting as resetRegistry,
} from "./dkbShardRegistry";
import {
  FULL_DKB_GROUNDING_KEY,
  setFullDKBGroundingEnabled,
} from "../utils/dkbGroundingFlag";

const REGISTRY = {
  version: 1,
  shards: [
    {
      id: "ogc",
      layout: "shard",
      path: "/dkb-index/ogc",
      tier_rank: 5,
      parts: [
        {
          chunks: "chunks.part0.jsonl",
          vectors: "vectors.part0.bin",
          bytes: 50,
        },
      ],
    },
    {
      id: "cavc",
      layout: "shard",
      path: "/dkb-index/cavc",
      tier_rank: 3,
      parts: [
        {
          chunks: "chunks.part0.jsonl",
          vectors: "vectors.part0.bin",
          bytes: 20,
        },
        {
          chunks: "chunks.part1.jsonl",
          vectors: "vectors.part1.bin",
          bytes: 20,
        },
      ],
    },
    {
      id: "ecfr",
      layout: "legal-index",
      path: "/legal-index/v0.1.0",
      tier_rank: 1,
      parts: [
        {
          chunks: "chunks/ecfr.jsonl",
          vectors: "vectors/ecfr.bin",
          bytes: 100,
        },
      ],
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
  probes: [],
  drained: new Set(),
  signals: new Map(),
  holds: new Map(),
  notKept: new Set(),
  cancelled: new Set(),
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

function cachedAnswer(path) {
  return new Response(
    new ReadableStream({
      cancel() {
        log.cancelled.add(path);
      },
    }),
    { status: 200 },
  );
}

function stubFetch(overrides = {}) {
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    const path = String(url);
    if (init.cache === "only-if-cached") {
      log.probes.push({ path, init, drainedBefore: log.drained.has(path) });
      if (log.notKept.has(path)) throw new TypeError("Failed to fetch");
      return cachedAnswer(path);
    }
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
  log.probes.length = 0;
  log.notKept.clear();
  log.cancelled.clear();
  log.drained.clear();
  log.signals.clear();
  log.holds.clear();
  mocks.inUse = ["ecfr", "cavc", "ogc"];
  mocks.always = ["ecfr", "ogc"];
  mocks.possible = ["ecfr", "cavc", "ogc"];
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
  it("fetches the shards every mode queries first, then the others, each group smallest first, one part at a time, and nothing else", async () => {
    turnFlagOn();
    startShardWarmup();
    await finished(8);

    expect(shardRequests()).toEqual([
      "/dkb-index/ogc/chunks.part0.jsonl",
      "/dkb-index/ogc/vectors.part0.bin",
      "/legal-index/v0.1.0/chunks/ecfr.jsonl",
      "/legal-index/v0.1.0/vectors/ecfr.bin",
      "/dkb-index/cavc/chunks.part0.jsonl",
      "/dkb-index/cavc/vectors.part0.bin",
      "/dkb-index/cavc/chunks.part1.jsonl",
      "/dkb-index/cavc/vectors.part1.bin",
    ]);
  });

  it("leaves out a shard the effective mode does not query", async () => {
    turnFlagOn();
    mocks.inUse = ["ecfr", "ogc"];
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

describe("startShardWarmup follows the effective mode", () => {
  it("fetches a shard only some modes query when the effective mode turns to include it while the warm-up runs", async () => {
    turnFlagOn();
    mocks.inUse = ["ecfr", "ogc"];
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

    mocks.inUse = ["ecfr", "cavc", "ogc"];
    release();

    await finished(8);
    expect(shardRequests().some((u) => u.includes("cavc"))).toBe(true);
  });

  it("drops a shard only some modes query when the effective mode turns to exclude it before its turn", async () => {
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

    mocks.inUse = ["ecfr", "ogc"];
    release();
    await finished(4);
    await flush();
    await flush();

    expect(shardRequests().some((u) => u.includes("cavc"))).toBe(false);
  });
});

describe("startShardWarmup with no backend ready", () => {
  const EVERY_MODE_REQUESTS = [
    "/dkb-index/ogc/chunks.part0.jsonl",
    "/dkb-index/ogc/vectors.part0.bin",
    "/legal-index/v0.1.0/chunks/ecfr.jsonl",
    "/legal-index/v0.1.0/vectors/ecfr.bin",
  ];

  it("with no backend ready throughout, requests only the shards every mode queries", async () => {
    turnFlagOn();
    mocks.inUse = [];
    startShardWarmup();
    await finished(4);
    await flush();
    await flush();

    expect(shardRequests()).toEqual(EVERY_MODE_REQUESTS);
  });

  it("with no backend at the start and a cloud backend ready before the court turn, requests the court shards", async () => {
    turnFlagOn();
    mocks.inUse = [];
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

    mocks.inUse = ["ecfr", "cavc", "ogc"];
    release();

    await finished(8);
    expect(
      shardRequests()
        .slice(4)
        .every((u) => u.includes("cavc")),
    ).toBe(true);
  });

  it("with no backend at the start and an on-device backend ready before the court turn, does not request the court shards", async () => {
    turnFlagOn();
    mocks.inUse = [];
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

    mocks.inUse = ["ecfr", "ogc"];
    release();
    await finished(4);
    await flush();
    await flush();

    expect(shardRequests()).toEqual(EVERY_MODE_REQUESTS);
  });
});

describe("startShardWarmup stops", () => {
  it("starts no further part once the flag is off in this tab", async () => {
    turnFlagOn();
    let release;
    log.holds.set(
      "/dkb-index/ogc/vectors.part0.bin",
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    startShardWarmup();
    await vi.waitFor(() =>
      expect(shardRequests()).toContain("/dkb-index/ogc/vectors.part0.bin"),
    );

    localStorage.removeItem(FULL_DKB_GROUNDING_KEY);
    release();
    await flush();
    await flush();

    expect(shardRequests()).toEqual([
      "/dkb-index/ogc/chunks.part0.jsonl",
      "/dkb-index/ogc/vectors.part0.bin",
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

describe("startShardWarmup stops on a storage event", () => {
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

  it("aborts the download in flight when another tab clears all of local storage", async () => {
    turnFlagOn();
    log.holds.set("/dkb-index/cavc/chunks.part0.jsonl", new Promise(() => {}));
    startShardWarmup();
    await vi.waitFor(() =>
      expect(shardRequests()).toContain("/dkb-index/cavc/chunks.part0.jsonl"),
    );

    localStorage.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: null }));

    expect(log.signals.get("/dkb-index/cavc/chunks.part0.jsonl").aborted).toBe(
      true,
    );
  });

  it("keeps going on a clear event when the flag is still on", async () => {
    turnFlagOn();
    log.holds.set("/dkb-index/cavc/chunks.part0.jsonl", new Promise(() => {}));
    startShardWarmup();
    await vi.waitFor(() =>
      expect(shardRequests()).toContain("/dkb-index/cavc/chunks.part0.jsonl"),
    );

    window.dispatchEvent(new StorageEvent("storage", { key: null }));

    expect(log.signals.get("/dkb-index/cavc/chunks.part0.jsonl").aborted).toBe(
      false,
    );
  });

  it("keeps going on an event for the flag's key while the flag is still on", async () => {
    turnFlagOn();
    log.holds.set("/dkb-index/cavc/chunks.part0.jsonl", new Promise(() => {}));
    startShardWarmup();
    await vi.waitFor(() =>
      expect(shardRequests()).toContain("/dkb-index/cavc/chunks.part0.jsonl"),
    );

    window.dispatchEvent(
      new StorageEvent("storage", { key: FULL_DKB_GROUNDING_KEY }),
    );

    expect(log.signals.get("/dkb-index/cavc/chunks.part0.jsonl").aborted).toBe(
      false,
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
      "/legal-index/v0.1.0/chunks/ecfr.jsonl": async () => {
        throw new TypeError("Failed to fetch");
      },
    });

    expect(() => startShardWarmup()).not.toThrow();
    await flush();
    await flush();

    expect(shardRequests().some((u) => u.includes("cavc"))).toBe(false);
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

const OGC_CHUNKS = "/dkb-index/ogc/chunks.part0.jsonl";
const OGC_VECTORS = "/dkb-index/ogc/vectors.part0.bin";
const ECFR_CHUNKS = "/legal-index/v0.1.0/chunks/ecfr.jsonl";
const ECFR_VECTORS = "/legal-index/v0.1.0/vectors/ecfr.bin";

describe("startShardWarmup checks that the browser kept what it drained", () => {
  it("asks the cache, not the network, once for every file, after that file was read to its end", async () => {
    turnFlagOn();
    startShardWarmup();
    await finished(8);
    await flush();

    expect(log.probes.map((p) => p.path).sort()).toEqual(
      [...shardRequests()].sort(),
    );
    for (const probe of log.probes) {
      expect(probe.init).toEqual({
        cache: "only-if-cached",
        mode: "same-origin",
      });
      expect(probe.drainedBefore).toBe(true);
    }
    expect(new Set(shardRequests()).size).toBe(8);
  });

  it("changes nothing for a browser that keeps the files: the same requests in the same order", async () => {
    turnFlagOn();
    startShardWarmup();
    await finished(8);
    await flush();

    expect(shardRequests()).toEqual([
      OGC_CHUNKS,
      OGC_VECTORS,
      ECFR_CHUNKS,
      ECFR_VECTORS,
      "/dkb-index/cavc/chunks.part0.jsonl",
      "/dkb-index/cavc/vectors.part0.bin",
      "/dkb-index/cavc/chunks.part1.jsonl",
      "/dkb-index/cavc/vectors.part1.bin",
    ]);
    expect(mocks.embedQuery).toHaveBeenCalledTimes(1);
  });

  it("does not read the cached copy: the answer's body is cancelled", async () => {
    turnFlagOn();
    startShardWarmup();
    await finished(8);
    await flush();

    expect([...log.cancelled].sort()).toEqual([...shardRequests()].sort());
  });
});

describe("startShardWarmup stops at the first file the browser did not keep", () => {
  const expectSilent = collectUnhandledRejections();

  it("stops at the first file the browser did not keep, and asks for nothing after it", async () => {
    turnFlagOn();
    log.notKept.add(ECFR_CHUNKS);
    startShardWarmup();
    await flush();
    await flush();
    await flush();

    expect(shardRequests()).toEqual([
      OGC_CHUNKS,
      OGC_VECTORS,
      ECFR_CHUNKS,
      ECFR_VECTORS,
    ]);
  });

  it("cuts the sibling download of the same part short", async () => {
    turnFlagOn();
    log.notKept.add(OGC_CHUNKS);
    log.holds.set(OGC_VECTORS, new Promise(() => {}));
    startShardWarmup();
    await vi.waitFor(() => expect(log.probes).toHaveLength(1));
    await flush();

    expect(log.signals.get(OGC_VECTORS).aborted).toBe(true);
    expect(shardRequests()).toEqual([OGC_CHUNKS, OGC_VECTORS]);
  });

  it("does not start again for the rest of the page load", async () => {
    turnFlagOn();
    log.notKept.add(OGC_CHUNKS);
    startShardWarmup();
    await flush();
    await flush();
    const spent = shardRequests().length;

    startShardWarmup();
    await flush();

    expect(shardRequests()).toHaveLength(spent);
  });

  it("treats a cache answer that is not a success as not kept", async () => {
    turnFlagOn();
    stubFetch();
    const answer = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url, init = {}) =>
      init.cache === "only-if-cached" && String(url) === OGC_VECTORS
        ? new Response(null, { status: 504 })
        : answer(url, init),
    );
    startShardWarmup();
    await flush();
    await flush();

    expect(shardRequests().some((u) => u.includes("ecfr"))).toBe(false);
  });

  it("is silent when the browser did not keep a file", async () => {
    turnFlagOn();
    const spies = spyOnConsole();
    log.notKept.add(OGC_CHUNKS);

    expect(() => startShardWarmup()).not.toThrow();

    await expectSilent(spies);
  });

  it("an HTTP error on one file of a part cuts the other file of that part short", async () => {
    turnFlagOn();
    stubFetch({
      [OGC_CHUNKS]: async () => new Response("no", { status: 503 }),
    });
    log.holds.set(OGC_VECTORS, new Promise(() => {}));
    startShardWarmup();
    await vi.waitFor(() => expect(shardRequests()).toContain(OGC_VECTORS));
    await flush();

    expect(log.signals.get(OGC_VECTORS).aborted).toBe(true);
  });
});

describe("startShardWarmup stops when the Settings switch is turned off in this tab", () => {
  it("aborts the download in flight at once and starts no further file", async () => {
    setFullDKBGroundingEnabled(true);
    log.holds.set("/dkb-index/ogc/chunks.part0.jsonl", new Promise(() => {}));
    startShardWarmup();
    await vi.waitFor(() =>
      expect(shardRequests()).toContain("/dkb-index/ogc/chunks.part0.jsonl"),
    );

    setFullDKBGroundingEnabled(false);

    expect(log.signals.get("/dkb-index/ogc/chunks.part0.jsonl").aborted).toBe(
      true,
    );
    const before = [...shardRequests()];
    await flush();
    await flush();
    expect(shardRequests()).toEqual(before);
  });

  it("a switch turned off and on again lets the next open start the warm-up again", async () => {
    setFullDKBGroundingEnabled(true);
    log.holds.set("/dkb-index/ogc/chunks.part0.jsonl", new Promise(() => {}));
    startShardWarmup();
    await vi.waitFor(() =>
      expect(shardRequests()).toContain("/dkb-index/ogc/chunks.part0.jsonl"),
    );
    setFullDKBGroundingEnabled(false);
    log.holds.clear();
    log.requests.length = 0;

    setFullDKBGroundingEnabled(true);
    startShardWarmup();

    await vi.waitFor(() =>
      expect(shardRequests()).toContain("/dkb-index/ogc/chunks.part0.jsonl"),
    );
  });

  it("a switch turned on does not start anything by itself", async () => {
    setFullDKBGroundingEnabled(true);
    await flush();
    expect(log.requests).toEqual([]);
  });
});

describe("startShardWarmup cleans up after itself", () => {
  const listenersAdded = (spy) =>
    spy.mock.calls
      .filter(([type]) => type === "pagehide" || type === "storage")
      .map(([type, handler]) => [type, handler]);

  it("adds its two listeners only when it starts", async () => {
    const add = vi.spyOn(window, "addEventListener");
    startShardWarmup();
    await flush();

    expect(listenersAdded(add)).toEqual([]);
  });

  it("removes exactly the listeners it added once the warm-up has finished", async () => {
    turnFlagOn();
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    startShardWarmup();
    await finished(8);
    await flush();

    const added = listenersAdded(add);
    expect(added.map(([type]) => type).sort()).toEqual(["pagehide", "storage"]);
    expect(listenersAdded(remove)).toEqual(expect.arrayContaining(added));
  });

  it("removes them after a stop as well", async () => {
    turnFlagOn();
    log.notKept.add(OGC_CHUNKS);
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    startShardWarmup();
    await flush();
    await flush();

    expect(listenersAdded(remove)).toEqual(
      expect.arrayContaining(listenersAdded(add)),
    );
    expect(listenersAdded(add)).toHaveLength(2);
  });
});
