/**
 * The automatic snapshots hold everything on the shared list, can be put back
 * the same way as any other backup, and stop the moment a wipe starts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeIndexedDB } from "./helpers/fakeIndexedDB";
import {
  LOCAL_ITEMS,
  PRIVATE_ITEMS,
  STORES,
  seedLocalItems,
  seedStores,
  storedRecords,
  toText,
  wipeDevice,
} from "./helpers/backupFixtures";

vi.mock("idb-keyval", () => import("./helpers/fakeKeyval"));

const CLAIMS = "vet_rate_saved_claims";
const ASKED = "vetrate_storage_persist_asked";

let idb;
let auto;

// What The Bunker does with a copy chosen from its list.
const putBack = async (id, options = { merge: false }) => {
  const { normalizeBackup, restoreBackup } =
    await import("../utils/dataBackup");
  const copy = await auto.readAutomaticCopy(id);
  return restoreBackup(normalizeBackup(copy), options);
};

const snapshotRecords = () => idb.records("VetRateAutoBackup", "backups");
// The fake storage and the pretend browser only use microtasks, which all run
// before the next timer does.
const microtasksDone = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
const settle = async () => {
  await auto.documentsCopied();
  await microtasksDone();
};

beforeEach(async () => {
  vi.resetModules();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  localStorage.clear();
  idb = createFakeIndexedDB();
  window.indexedDB = idb.indexedDB;
  globalThis.IDBKeyRange = idb.IDBKeyRange;
  auto = await import("../utils/autoBackup");
});

afterEach(async () => {
  auto.stopAutoBackup();
  await settle();
  vi.restoreAllMocks();
  localStorage.clear();
  delete window.indexedDB;
  delete globalThis.IDBKeyRange;
  delete navigator.storage;
});

describe("what a snapshot holds", () => {
  it("holds every listed item and document, and no private key", async () => {
    seedLocalItems();
    seedLocalItems(PRIVATE_ITEMS);
    await seedStores(idb);
    await auto.performBackup();
    await settle();

    const [snapshot] = await auto.getAllBackups();
    expect(Object.keys(snapshot.data.data).sort()).toEqual(
      Object.keys(LOCAL_ITEMS).sort(),
    );
    const everything = JSON.stringify(snapshotRecords());
    expect(everything).not.toContain("PRIVATE-");
    expect(everything).toContain("Example text");
  });

  it("puts everything back after the live data is gone", async () => {
    seedLocalItems();
    await seedStores(idb);
    await auto.performBackup();
    await settle();
    const [{ id }] = await auto.getAllBackups();

    const saved = snapshotRecords();
    await wipeDevice(idb);
    await auto.getAllBackups();
    await idb.seed("VetRateAutoBackup", "backups", saved);
    const result = await putBack(id);

    expect(result.success).toBe(true);
    const back = Object.entries(LOCAL_ITEMS).filter(
      ([key, value]) => localStorage.getItem(key) === toText(value),
    );
    expect(back.map(([key]) => key)).toContain("vetrate_symptom_logs");
    expect(back.length).toBeGreaterThanOrEqual(
      Object.keys(LOCAL_ITEMS).length - 1,
    );
    expect(storedRecords(idb)).toEqual(STORES);
  });
});

describe("how many copies are kept", () => {
  it("keeps one copy of the documents, however many snapshots there are", async () => {
    await seedStores(idb);
    for (const n of [1, 2, 3]) {
      localStorage.setItem(CLAIMS, `[{"id":"${n}"}]`);
      await auto.performBackup();
      await settle();
    }
    expect(await auto.getAllBackups()).toHaveLength(3);
    const withDocuments = snapshotRecords().filter((r) => r.stores);
    expect(withDocuments).toHaveLength(1);
  });

  it("drops documents the veteran deleted, but keeps the copy when they were lost", async () => {
    const saveClaim = async (id, documentCount) => {
      localStorage.setItem(
        "vetrate_my_packet_meta",
        JSON.stringify({ documentCount }),
      );
      localStorage.setItem(CLAIMS, `[{"id":"${id}"}]`);
      await auto.performBackup();
      await settle();
    };
    const copied = () =>
      snapshotRecords().find((r) => r.stores)?.stores.documents.length ?? 0;
    const none = { documents: [], document_index: [], knowledge_base: [] };

    await seedStores(idb);
    await saveClaim("a", 2);
    expect(copied()).toBe(2);
    await seedStores(idb, none);
    await saveClaim("b", 2);
    expect(copied()).toBe(2);
    await saveClaim("c", 0);
    expect(copied()).toBe(0);
  });

  it("does not push an older snapshot out with a copy of the same data", async () => {
    localStorage.setItem(CLAIMS, '[{"id":"a"}]');
    await auto.performBackup();
    localStorage.setItem("vetrate_knowledge_base", '{"lastUpdated":"later"}');
    const again = await auto.performBackup();
    expect(again.success).toBe(true);
    expect(await auto.getAllBackups()).toHaveLength(1);
  });

  it("still opens a snapshot made before this change", async () => {
    await auto.getAllBackups();
    await idb.seed("VetRateAutoBackup", "backups", [
      {
        id: 4,
        type: "auto",
        timestamp: "2026-10-01T00:00:00.000Z",
        data: {
          version: "1.0.0",
          timestamp: "2026-10-01T00:00:00.000Z",
          data: { [CLAIMS]: [{ id: "old" }] },
        },
      },
    ]);
    const result = await putBack(4);
    expect(result.success).toBe(true);
    expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"old"}]');
  });

  it("says so when the snapshot is not there", async () => {
    await expect(auto.readAutomaticCopy(99)).rejects.toThrow(
      /no longer on this device/,
    );
  });
});

describe("the list in The Bunker", () => {
  const saveClaims = async (...ids) => {
    localStorage.setItem(CLAIMS, JSON.stringify(ids.map((id) => ({ id }))));
    await auto.performBackup();
    await settle();
  };

  it("lists the copies newest first, without the documents record", async () => {
    await seedStores(idb);
    vi.useFakeTimers({ toFake: ["Date"], now: 1_000_000 });
    await saveClaims("a");
    vi.setSystemTime(2_000_000);
    await saveClaims("b");
    vi.useRealTimers();
    const copies = await auto.listAutomaticCopies();
    expect(copies.map(({ timestamp }) => Date.parse(timestamp))).toEqual([
      2_000_000, 1_000_000,
    ]);
    expect(Object.keys(copies[0]).sort()).toEqual(["id", "timestamp"]);
  });

  it("brings a deleted claim back without removing a newer one", async () => {
    await saveClaims("deleted");
    localStorage.setItem(CLAIMS, '[{"id":"newer"}]');
    const [{ id }] = await auto.listAutomaticCopies();
    expect((await putBack(id, { merge: true })).success).toBe(true);
    const ids = JSON.parse(localStorage.getItem(CLAIMS)).map((c) => c.id);
    expect(ids.sort()).toEqual(["deleted", "newer"]);
  });

  it("deletes every copy, the documents too, and leaves the live data", async () => {
    await seedStores(idb);
    await saveClaims("a");
    await saveClaims("b");
    expect(snapshotRecords()).toHaveLength(3);
    await auto.deleteAutomaticCopies();
    expect(snapshotRecords()).toEqual([]);
    expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"b"}]');
    expect(storedRecords(idb).documents).toHaveLength(STORES.documents.length);
  });

  it("goes on making copies afterwards, the documents too", async () => {
    await seedStores(idb);
    await saveClaims("a");
    await auto.deleteAutomaticCopies();
    await saveClaims("b");
    expect(snapshotRecords().filter((r) => r.stores)).toHaveLength(1);
    const [copy, ...others] = await auto.getAllBackups();
    expect(copy.data.data[CLAIMS]).toBe('[{"id":"b"}]');
    expect(others).toEqual([]);
  });

  it("leaves nothing behind when a copy is being made at that moment", async () => {
    for (let turns = 0; turns < 40; turns += 1) {
      await seedStores(idb);
      localStorage.setItem(CLAIMS, `[{"id":"${turns}"}]`);
      const running = auto.performBackup();
      for (let i = 0; i < turns; i += 1) await Promise.resolve();
      await auto.deleteAutomaticCopies();
      await running;
      await settle();
      expect(snapshotRecords()).toEqual([]);
    }
  });

  it("says so when the copies could not be deleted", async () => {
    await saveClaims("a");
    idb.control.failOpen = true;
    await expect(auto.deleteAutomaticCopies()).rejects.toThrow();
    idb.control.failOpen = false;
    expect(snapshotRecords().length).toBeGreaterThan(0);
  });
});

describe("a wipe while a snapshot is being written", () => {
  it("leaves nothing behind, at any point of the snapshot", async () => {
    for (let turns = 0; turns < 40; turns += 1) {
      seedLocalItems();
      await seedStores(idb);
      const running = auto.performBackup();
      for (let i = 0; i < turns; i += 1) await Promise.resolve();
      auto.stopAutoBackup();
      await wipeDevice(idb);
      await running;
      await settle();
      expect(localStorage).toHaveLength(0);
      expect(snapshotRecords()).toEqual([]);
    }
  });
});

describe("asking the browser to keep the data", () => {
  const offerStorage = ({ persisted = false, answer = true } = {}) => {
    const persist = vi.fn(async () => {
      if (answer instanceof Error) throw answer;
      return answer;
    });
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: { persisted: async () => persisted, persist },
    });
    return persist;
  };

  it("asks once, after the first piece of work is saved", async () => {
    const persist = offerStorage();
    auto.startAutoBackup();
    localStorage.setItem("vet-rate-theme", "dark");
    localStorage.setItem("vetrate_knowledge_base", '{"a":1}');
    localStorage.setItem(CLAIMS, "[]");
    await settle();
    expect(persist).not.toHaveBeenCalled();

    localStorage.setItem(CLAIMS, '[{"id":"a"}]');
    localStorage.setItem(CLAIMS, '[{"id":"b"}]');
    await settle();
    expect(persist).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(ASKED)).not.toBeNull();
  });

  it.each([false, new Error("denied")])(
    "carries on quietly when the answer is %s, and does not ask on the next visit",
    async (answer) => {
      const persist = offerStorage({ answer });
      auto.startAutoBackup();
      localStorage.setItem(CLAIMS, '[{"id":"a"}]');
      await settle();
      expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"a"}]');
      expect(console.error).not.toHaveBeenCalled();

      auto.stopAutoBackup();
      vi.resetModules();
      auto = await import("../utils/autoBackup");
      auto.startAutoBackup();
      localStorage.setItem(CLAIMS, '[{"id":"b"}]');
      await settle();
      expect(persist).toHaveBeenCalledTimes(1);
    },
  );

  it("does not ask when storage is already kept, or cannot be", async () => {
    const persist = offerStorage({ persisted: true });
    auto.startAutoBackup();
    localStorage.setItem(CLAIMS, '[{"id":"a"}]');
    await settle();
    expect(persist).not.toHaveBeenCalled();
    expect(localStorage.getItem(ASKED)).toBeNull();
  });

  it("works in a browser without the feature", async () => {
    auto.startAutoBackup();
    expect(() => localStorage.setItem(CLAIMS, '[{"id":"a"}]')).not.toThrow();
    await settle();
    expect(localStorage.getItem(ASKED)).toBeNull();
  });
});
