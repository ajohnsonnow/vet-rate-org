import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function makeFakeResponse(data) {
  const text = typeof data === "string" ? data : JSON.stringify(data);
  const bytes = new TextEncoder().encode(text);
  let alreadyRead = false;
  return {
    ok: true,
    status: 200,
    headers: { get: () => String(bytes.length) },
    body: {
      getReader: () => ({
        read: async () => {
          if (alreadyRead) return { done: true, value: undefined };
          alreadyRead = true;
          return { done: false, value: bytes };
        },
      }),
    },
  };
}

// Real IDBRequest/IDBTransaction handlers are assigned by the caller *after*
// the request/transaction is created, and fire asynchronously once assigned.
// This fake mirrors that ordering: the callback only fires once something has
// actually been assigned to the property, on the next tick.
function attachAsyncHandler(target, propName) {
  let handler = null;
  Object.defineProperty(target, propName, {
    get: () => handler,
    set: (fn) => {
      handler = fn;
      setTimeout(() => handler?.(), 0);
    },
  });
}

function createFakeIndexedDB(store) {
  return {
    open: () => {
      const request = {};
      attachAsyncHandler(request, "onsuccess");
      request.onerror = null;

      const db = {
        objectStoreNames: { contains: () => true },
        createObjectStore: () => {},
        transaction: () => {
          const tx = {};
          attachAsyncHandler(tx, "oncomplete");
          tx.onerror = null;

          const objectStore = {
            clear: () => {
              store.clear();
              const req = {};
              attachAsyncHandler(req, "onsuccess");
              req.onerror = null;
              return req;
            },
            put: (value) => {
              store.set(value.id, value);
              return {};
            },
            get: (key) => {
              const req = {};
              req.result = store.get(key);
              attachAsyncHandler(req, "onsuccess");
              req.onerror = null;
              return req;
            },
            getAll: () => {
              const req = {};
              req.result = [...store.values()];
              attachAsyncHandler(req, "onsuccess");
              req.onerror = null;
              return req;
            },
          };
          tx.objectStore = () => objectStore;
          return tx;
        },
        close: () => {},
      };

      request.result = db;
      return request;
    },
  };
}

describe("downloadFullDKB - single-flight", () => {
  let fetchSpy;
  let store;

  beforeEach(() => {
    vi.resetModules();
    store = new Map();
    fetchSpy = vi
      .fn()
      .mockImplementation(async () =>
        makeFakeResponse({ entries: [{ id: "a" }, { id: "b" }] }),
      );
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubGlobal("indexedDB", createFakeIndexedDB(store));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("runs the underlying fetch only once for concurrent callers", async () => {
    const { downloadFullDKB } = await import("../../utils/dkbIndexedDB");

    const [first, second] = await Promise.all([
      downloadFullDKB(),
      downloadFullDKB(),
    ]);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(first).toEqual(second);
    expect(first.success).toBe(true);
    expect(first.entryCount).toBe(2);
    expect(store.size).toBeGreaterThan(0);
  });

  it("allows a later call to trigger a new fetch once the first resolves", async () => {
    const { downloadFullDKB } = await import("../../utils/dkbIndexedDB");

    await downloadFullDKB();
    await downloadFullDKB();

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("only ever fetches the web-optimized file, never the Git LFS full file", async () => {
    const { downloadFullDKB } = await import("../../utils/dkbIndexedDB");

    await downloadFullDKB();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url] = fetchSpy.mock.calls[0];
    expect(url).toBe("/data/diamond_knowledge.json");
    expect(url).not.toContain("_full");
  });
});

describe("isFullDKBCached", () => {
  let store;

  beforeEach(() => {
    vi.resetModules();
    store = new Map();
    vi.stubGlobal("indexedDB", createFakeIndexedDB(store));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const cacheMetadata = (changes) =>
    store.set("dkb_metadata", { id: "dkb_metadata", ...changes });

  it("is false when nothing is cached", async () => {
    const { isFullDKBCached } = await import("../../utils/dkbIndexedDB");

    expect(await isFullDKBCached()).toBe(false);
  });

  it("is true once a web-optimized-sized download of the current file is cached", async () => {
    const { DKB_FILE_VERSION, WEB_DATABASE_COUNT, isFullDKBCached } =
      await import("../../utils/dkbIndexedDB");
    cacheMetadata({
      entryCount: WEB_DATABASE_COUNT,
      version: DKB_FILE_VERSION,
    });

    expect(await isFullDKBCached()).toBe(true);
  });

  it("still recognizes a genuine full cache of the current file", async () => {
    const { DKB_FILE_VERSION, FULL_DATABASE_COUNT, isFullDKBCached } =
      await import("../../utils/dkbIndexedDB");
    cacheMetadata({
      entryCount: FULL_DATABASE_COUNT,
      version: DKB_FILE_VERSION,
    });

    expect(await isFullDKBCached()).toBe(true);
  });

  it("is false for a copy saved by a build that wrote version 1.0.0 whatever it counted", async () => {
    const { FULL_DATABASE_COUNT, WEB_DATABASE_COUNT, isFullDKBCached } =
      await import("../../utils/dkbIndexedDB");

    cacheMetadata({ entryCount: WEB_DATABASE_COUNT, version: "1.0.0" });
    expect(await isFullDKBCached()).toBe(false);
    cacheMetadata({ entryCount: FULL_DATABASE_COUNT, version: "1.0.0" });
    expect(await isFullDKBCached()).toBe(false);
  });

  it("is false for a copy saved with no version at all", async () => {
    const { WEB_DATABASE_COUNT, isFullDKBCached } =
      await import("../../utils/dkbIndexedDB");
    cacheMetadata({ entryCount: WEB_DATABASE_COUNT });

    expect(await isFullDKBCached()).toBe(false);
  });
});

describe("a returning visitor with an older cached copy", () => {
  let fetchSpy;
  let store;

  beforeEach(() => {
    vi.resetModules();
    store = new Map();
    fetchSpy = vi.fn().mockImplementation(async () =>
      makeFakeResponse({
        version: "9.9.9",
        entries: [{ id: "a" }, { id: "b" }],
      }),
    );
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubGlobal("indexedDB", createFakeIndexedDB(store));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is not counted as cached, and the download that replaces it records the file's version", async () => {
    const { WEB_DATABASE_COUNT, downloadFullDKB, isFullDKBCached } =
      await import("../../utils/dkbIndexedDB");
    store.set("dkb_metadata", {
      id: "dkb_metadata",
      entryCount: WEB_DATABASE_COUNT,
      version: "1.0.0",
    });
    store.set("old-entry", { id: "old-entry" });
    expect(await isFullDKBCached()).toBe(false);

    const result = await downloadFullDKB();

    expect(result).toEqual({ success: true, entryCount: 2 });
    expect(store.has("old-entry")).toBe(false);
    expect(store.get("dkb_metadata").version).toBe("9.9.9");
  });

  it("is served from the cache without a download when the version is current", async () => {
    const { DKB_FILE_VERSION, WEB_DATABASE_COUNT, smartLoadDKB } =
      await import("../../utils/dkbIndexedDB");
    store.set("dkb_metadata", {
      id: "dkb_metadata",
      entryCount: WEB_DATABASE_COUNT,
      version: DKB_FILE_VERSION,
    });
    store.set("kept", { id: "kept" });

    const result = await smartLoadDKB();

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.source).toBe("indexeddb");
    expect(result.entries.map((e) => e.id)).toEqual(["kept"]);
  });
});

describe("DKB_FILE_VERSION", () => {
  it("is the version written in public/data/diamond_knowledge.json", async () => {
    const { DKB_FILE_VERSION } = await import("../../utils/dkbIndexedDB");
    const file = JSON.parse(
      readFileSync(
        join(process.cwd(), "public", "data", "diamond_knowledge.json"),
        "utf8",
      ),
    );

    expect(DKB_FILE_VERSION).toBe(file.version);
  });
});
