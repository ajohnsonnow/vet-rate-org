import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDB";
import { ACTIVE_SILO_KEY, VSO_REGISTRY_KEY } from "../../utils/siloScope";

const LEGACY = { id: "aaaaaaaaaaaa", legacy: true };
const OTHER = { id: "bbbbbbbbbbbb", legacy: false };
const STAMP = "2026-01-01T00:00:00.000Z";
const MARKER = "vet_rate_migrated_to_indexeddb";

const idb = vi.hoisted(() => ({
  get: vi.fn(async () => "value"),
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
  keys: vi.fn(async () => ["a"]),
  clear: vi.fn(async () => undefined),
  createStore: vi.fn((dbName, storeName) => ({ dbName, storeName })),
}));
vi.mock("idb-keyval", () => idb);

function entry({ id, legacy }) {
  return {
    id,
    initials: "JD",
    caseRef: "CASE-1",
    createdAt: STAMP,
    lastOpenedAt: STAMP,
    authAckAt: STAMP,
    reviewBy: null,
    legacy,
    deleting: false,
    enc: "none",
  };
}

function plantRegistry(active) {
  localStorage.setItem(
    VSO_REGISTRY_KEY,
    JSON.stringify({ version: 1, silos: [entry(LEGACY), entry(OTHER)] }),
  );
  if (active) localStorage.setItem(ACTIVE_SILO_KEY, active);
}

// siloDb fixes the active veteran when it is evaluated, so each case plants
// storage first and then imports fresh copies.
async function load() {
  vi.resetModules();
  return import("../../utils/siloKeyval");
}

async function callAll(keyval) {
  await keyval.get("k");
  await keyval.set("k", { some: "value" });
  await keyval.del("k");
  await keyval.keys();
  await keyval.clear();
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe("siloKeyval store selection", () => {
  it.each([
    ["there is no registry", () => {}],
    ["the legacy veteran is active", () => plantRegistry(LEGACY.id)],
  ])(
    "calls idb-keyval with no store argument at all when %s",
    async (_label, arrange) => {
      arrange();
      const keyval = await load();

      await callAll(keyval);

      expect(idb.get.mock.calls).toEqual([["k"]]);
      expect(idb.set.mock.calls).toEqual([["k", { some: "value" }]]);
      expect(idb.del.mock.calls).toEqual([["k"]]);
      expect(idb.keys.mock.calls).toEqual([[]]);
      expect(idb.clear.mock.calls).toEqual([[]]);
      expect(idb.createStore).not.toHaveBeenCalled();
    },
  );

  it("uses the active veteran's own store for every call, created once", async () => {
    plantRegistry(OTHER.id);
    const keyval = await load();

    await callAll(keyval);
    await callAll(keyval);

    expect(idb.createStore.mock.calls).toEqual([
      [`keyval-store__s_${OTHER.id}`, "keyval"],
    ]);
    const store = idb.createStore.mock.results[0].value;
    expect(idb.get.mock.calls[0]).toEqual(["k", store]);
    expect(idb.set.mock.calls[0]).toEqual(["k", { some: "value" }, store]);
    expect(idb.del.mock.calls[0]).toEqual(["k", store]);
    expect(idb.keys.mock.calls[0]).toEqual([store]);
    expect(idb.clear.mock.calls[0]).toEqual([store]);
  });

  it("passes results through", async () => {
    const keyval = await load();
    expect(await keyval.get("k")).toBe("value");
    expect(await keyval.keys()).toEqual(["a"]);
  });

  it("rejects, rather than open the legacy store, when no veteran can be resolved", async () => {
    plantRegistry(undefined);
    const keyval = await load();

    for (const call of [
      () => keyval.get("k"),
      () => keyval.set("k", "v"),
      () => keyval.del("k"),
      () => keyval.keys(),
      () => keyval.clear(),
    ]) {
      // A rejection, not a synchronous throw: callers treat these as promises.
      const pending = call();
      await expect(pending).rejects.toMatchObject({
        code: "SILO_SCOPE_UNRESOLVED",
      });
    }
    expect(idb.get).not.toHaveBeenCalled();
    expect(idb.set).not.toHaveBeenCalled();
    expect(idb.createStore).not.toHaveBeenCalled();
  });
});

const IDENTITY = { seal: async (value) => value };
let fake;

function useFakeIndexedDB() {
  beforeEach(() => {
    fake = createFakeIndexedDB();
    window.indexedDB = fake.indexedDB;
  });

  afterEach(() => {
    delete window.indexedDB;
  });
}

describe("markSiloMigrated", () => {
  useFakeIndexedDB();

  it("writes the marker into the named veteran's keyval store, whoever is active", async () => {
    plantRegistry(LEGACY.id);
    const { markSiloMigrated, MIGRATED_MARKER_KEY } = await load();

    await markSiloMigrated(OTHER, IDENTITY);
    await markSiloMigrated(LEGACY, IDENTITY);

    expect(MIGRATED_MARKER_KEY).toBe(MARKER);
    expect(fake.entries(`keyval-store__s_${OTHER.id}`, "keyval")).toEqual([
      [MARKER, "true"],
    ]);
    expect(fake.entries("keyval-store", "keyval")).toEqual([[MARKER, "true"]]);
  });

  it("writes what the veteran's seal returns, bound to the marker's own record", async () => {
    const { markSiloMigrated, keyvalContext } = await load();
    const seal = vi.fn(async (value) => ({ wrapped: value }));

    await markSiloMigrated(OTHER, { seal });

    expect(seal).toHaveBeenCalledTimes(1);
    expect(seal).toHaveBeenCalledWith("true", {
      siloId: OTHER.id,
      dbBase: "keyval-store",
      store: "keyval",
      key: MARKER,
    });
    expect(keyvalContext(OTHER, MARKER)).toEqual(seal.mock.calls[0][1]);
    expect(fake.entries(`keyval-store__s_${OTHER.id}`, "keyval")).toEqual([
      [MARKER, { wrapped: "true" }],
    ]);
  });

  it("writes nothing when the seal fails", async () => {
    const { markSiloMigrated } = await load();
    const seal = async () => {
      throw new Error("no key for this veteran");
    };

    await expect(markSiloMigrated(OTHER, { seal })).rejects.toThrow(
      "no key for this veteran",
    );
    expect(fake.control.opened).toEqual([]);
  });

  it("creates the store idb-keyval expects and closes its connection", async () => {
    const { markSiloMigrated } = await load();
    await markSiloMigrated(OTHER, IDENTITY);
    expect(fake.stores(`keyval-store__s_${OTHER.id}`)).toEqual(["keyval"]);
    expect(fake.control.closed).toEqual(fake.control.opened);
  });

  it("leaves what the store already holds alone", async () => {
    const { markSiloMigrated } = await load();
    await markSiloMigrated(OTHER, IDENTITY);
    await new Promise((resolve) => {
      const request = fake.indexedDB.open(`keyval-store__s_${OTHER.id}`);
      request.onsuccess = () => {
        const tx = request.result.transaction("keyval");
        tx.objectStore("keyval").put("kept", "vet_rate_veteran_profile");
        tx.oncomplete = resolve;
      };
    });

    await markSiloMigrated(OTHER, IDENTITY);

    expect(fake.entries(`keyval-store__s_${OTHER.id}`, "keyval")).toEqual([
      [MARKER, "true"],
      ["vet_rate_veteran_profile", "kept"],
    ]);
  });
});

describe("markSiloMigrated: when the store cannot be written", () => {
  useFakeIndexedDB();

  it("rejects when the database cannot be opened", async () => {
    const { markSiloMigrated } = await load();
    fake.control.failOpen = true;
    await expect(markSiloMigrated(OTHER, IDENTITY)).rejects.toMatchObject({
      name: "UnknownError",
    });
  });

  it("rejects, and still closes, when the write is aborted", async () => {
    const { markSiloMigrated } = await load();
    fake.control.quotaFull = true;
    await expect(markSiloMigrated(OTHER, IDENTITY)).rejects.toMatchObject({
      name: "QuotaExceededError",
    });
    expect(fake.control.closed).toEqual(fake.control.opened);
  });

  it("rejects, and still closes, when the transaction cannot be started", async () => {
    const { markSiloMigrated } = await load();
    fake.control.onConnection = (connection) => {
      connection.transaction = () => {
        throw new DOMException("No such store.", "NotFoundError");
      };
    };
    await expect(markSiloMigrated(OTHER, IDENTITY)).rejects.toMatchObject({
      name: "NotFoundError",
    });
    expect(fake.control.closed).toEqual(fake.control.opened);
  });
});
