/**
 * A restore that runs out of room, fails part way or is cut off must never
 * cost the veteran anything: what was there before is either still there or
 * can be put back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeIndexedDB } from "./helpers/fakeIndexedDB";
import { STORES, seedStores, storedRecords } from "./helpers/backupFixtures";
import { limitStorage, listOfLength } from "./helpers/limitedStorage";

vi.mock("idb-keyval", () => import("./helpers/fakeKeyval"));

const CLAIMS = "vet_rate_saved_claims";
const FORMS = "vet_rate_saved_forms";
const MILLION = 1_000_000;
const file = (data, stores) => ({
  schemaVersion: "1.1.0",
  exportDate: "2026-12-01T00:00:00.000Z",
  data,
  ...(stores && { stores }),
});
const EMPTY = { documents: [], document_index: [], knowledge_base: [] };

let idb;
let api;

const openApp = async () => {
  vi.resetModules();
  api = await import("../utils/dataBackup");
};
const local = () =>
  Object.fromEntries(
    [CLAIMS, FORMS].map((key) => [key, localStorage.getItem(key)]),
  );

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  localStorage.clear();
  idb = createFakeIndexedDB();
  window.indexedDB = idb.indexedDB;
  await openApp();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete window.indexedDB;
});

describe("with little room left", () => {
  // Forms first in the file: the new forms only fit once the old claims go.
  const bigForms = () =>
    file({
      [FORMS]: listOfLength(3.5 * MILLION, "new"),
      [CLAIMS]: '[{"id":"new"}]',
    });

  it("replaces 3.0M of claims with 3.5M of forms, and Undo brings the claims back", async () => {
    localStorage.setItem(CLAIMS, listOfLength(3 * MILLION, "mine"));
    localStorage.setItem(FORMS, '[{"id":"mine"}]');
    const before = local();
    limitStorage();

    const backup = bigForms();
    const result = await api.restoreBackup(backup, { merge: false });
    expect(result.success).toBe(true);
    expect(local()).toEqual(backup.data);

    const undone = await api.restoreFromRestorePoint();
    expect(undone.success).toBe(true);
    expect(local()).toEqual(before);
  });

  it("changes nothing when the result cannot fit, and says why", async () => {
    localStorage.setItem(CLAIMS, listOfLength(3 * MILLION, "mine"));
    const before = local();
    limitStorage();
    const result = await api.restoreBackup(
      file({ [FORMS]: listOfLength(3.5 * MILLION, "new") }),
      { merge: false },
    );
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/more room than the browser gives/i);
    expect(result.message).toMatch(/put back the way it was/i);
    expect(local()).toEqual(before);
  });

  it("puts every claim back when a write fails after the claims were replaced", async () => {
    localStorage.setItem(CLAIMS, listOfLength(3 * MILLION, "mine"));
    localStorage.setItem(FORMS, '[{"id":"mine"}]');
    const before = local();
    limitStorage();
    const result = await api.restoreBackup(
      file({
        [CLAIMS]: '[{"id":"new"}]',
        [FORMS]: listOfLength(3.5 * MILLION, "new"),
        vet_rate_pain_maps: listOfLength(3 * MILLION, "new"),
      }),
      { merge: false },
    );
    expect(result.success).toBe(false);
    expect(local()).toEqual(before);
  });
});

// The page is gone: its code runs on, but it cannot reach storage any more.
const reloadDuring = async (run, when) => {
  const { indexedDB } = idb;
  const cut = new Promise((resolve) => {
    window.indexedDB = {
      ...indexedDB,
      open: (name, version) => {
        if (!when(name)) return indexedDB.open(name, version);
        resolve();
        return {};
      },
    };
  });
  run();
  await cut;
  window.indexedDB = indexedDB;
  await openApp();
  return import("../utils/restorePoint");
};
const startReplace = () =>
  api.restoreBackup(file({ [CLAIMS]: '[{"id":"new"}]' }, STORES), {
    merge: false,
  });
const claimsAreNew = () => localStorage.getItem(CLAIMS) === '[{"id":"new"}]';

describe("a restore that is cut off", () => {
  beforeEach(async () => {
    localStorage.setItem(CLAIMS, '[{"id":"mine"}]');
    await seedStores(idb, EMPTY);
  });

  it("is found at the next start, and the old data can be put back", async () => {
    const { findUnfinishedRestore } = await reloadDuring(
      startReplace,
      (name) => name === "VetRateMyPacket" && claimsAreNew(),
    );
    expect(claimsAreNew()).toBe(true);
    expect(storedRecords(idb).documents).toEqual([]);

    expect(await findUnfinishedRestore()).toEqual({
      savedAt: expect.any(String),
    });
    const undone = await api.restoreFromRestorePoint();
    expect(undone.success).toBe(true);
    expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"mine"}]');
    expect(await findUnfinishedRestore()).toBeNull();
  });

  it("can be kept instead, and still undone later", async () => {
    const { findUnfinishedRestore } = await reloadDuring(
      startReplace,
      (name) => name === "VetRateMyPacket" && claimsAreNew(),
    );
    await api.keepInterruptedRestore();
    expect(claimsAreNew()).toBe(true);
    expect(await findUnfinishedRestore()).toBeNull();
    await api.restoreFromRestorePoint();
    expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"mine"}]');
  });

  it("blocks another import until the veteran has chosen", async () => {
    await reloadDuring(
      startReplace,
      (name) => name === "VetRateMyPacket" && claimsAreNew(),
    );
    const second = await startReplace();
    expect(second.success).toBe(false);
    expect(second.message).toMatch(/earlier restore did not finish/i);
    await api.restoreFromRestorePoint();
    expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"mine"}]');
  });

  it("is found when Undo itself was cut off", async () => {
    await startReplace();
    await openApp();
    const { findUnfinishedRestore } = await reloadDuring(
      () => api.restoreFromRestorePoint(),
      (name) => name === "VetRateMyPacket" && !claimsAreNew(),
    );
    expect(await findUnfinishedRestore()).not.toBeNull();
    expect((await api.restoreFromRestorePoint()).success).toBe(true);
    expect(storedRecords(idb).documents).toEqual([]);
    expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"mine"}]');
  });

  it("keeps the old data safe when putting it back fails as well", async () => {
    const broken = limitStorage({
      onWrite: (key) => {
        if (key === CLAIMS)
          throw new DOMException("full", "QuotaExceededError");
      },
    });
    const result = await startReplace();
    broken.mockRestore();
    expect(result).toMatchObject({ success: false, canUndo: true });
    expect(result.message).toMatch(/Press Undo/);
    await openApp();
    expect((await api.restoreFromRestorePoint()).success).toBe(true);
    expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"mine"}]');
  });
});

describe("the last good restore point", () => {
  it("is not replaced by an import that has nothing new", async () => {
    localStorage.setItem(CLAIMS, '[{"id":"first"}]');
    const second = file({ [CLAIMS]: '[{"id":"second"}]' });
    await api.restoreBackup(second, { merge: false });
    await openApp();
    const again = await api.restoreBackup(second, { merge: false });
    expect(again).toMatchObject({ success: true, changed: false });
    await api.restoreFromRestorePoint();
    expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"first"}]');
  });

  it("holds what another tab saved while it was being made", async () => {
    localStorage.setItem(CLAIMS, '[{"id":"first"}]');
    await seedStores(idb, EMPTY);
    const { open } = idb.indexedDB;
    let opens = 0;
    window.indexedDB = {
      ...idb.indexedDB,
      open: (...args) => {
        opens += 1;
        if (opens === 4) localStorage.setItem(CLAIMS, '[{"id":"typed"}]');
        return open(...args);
      },
    };
    const result = await api.restoreBackup(
      file({ [CLAIMS]: '[{"id":"second"}]' }),
      { merge: false },
    );
    expect(result.success).toBe(true);
    expect(opens).toBeGreaterThan(4);
    await api.restoreFromRestorePoint();
    expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"typed"}]');
  });

  it("survives an import that fails", async () => {
    localStorage.setItem(CLAIMS, '[{"id":"first"}]');
    await api.restoreBackup(file({ [CLAIMS]: '[{"id":"second"}]' }), {
      merge: false,
    });
    await openApp();

    const full = limitStorage({
      onWrite: (key) => {
        if (key === FORMS) throw new DOMException("full", "QuotaExceededError");
      },
    });
    const failed = await api.restoreBackup(
      file({ [FORMS]: '[{"id":"third"}]' }),
      { merge: false },
    );
    full.mockRestore();
    expect(failed.success).toBe(false);
    expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"second"}]');

    await openApp();
    await api.restoreFromRestorePoint();
    expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"first"}]');
  });
});

describe("documents and knowledge base", () => {
  const failWritesTo = (database, isActive = () => true) => {
    const { indexedDB } = idb;
    window.indexedDB = {
      ...indexedDB,
      open: (name, version) => {
        const request = indexedDB.open(name, version);
        if (name !== database) return request;
        let onsuccess;
        Object.defineProperty(request, "onsuccess", {
          get: () => onsuccess,
          set: (handler) => {
            onsuccess = () => {
              const db = request.result;
              const open = db.transaction;
              db.transaction = (names, mode) => {
                if (mode === "readwrite" && isActive()) {
                  throw new DOMException("disk", "UnknownError");
                }
                return open(names, mode);
              };
              handler();
            };
          },
        });
        return request;
      },
    };
  };
  const MINE = {
    documents: [{ id: "doc_9", fileName: "mine.pdf" }],
    document_index: [{ id: "doc_9", fileName: "mine.pdf" }],
    knowledge_base: [{ id: "main", personal: { fullName: "Here" } }],
  };

  it.each([["VetRateVKB"], ["VetRateMyPacket"]])(
    "puts everything back when %s cannot be written",
    async (database) => {
      localStorage.setItem(CLAIMS, '[{"id":"mine"}]');
      await seedStores(idb, MINE);
      failWritesTo(database);
      const result = await api.restoreBackup(
        file({ [CLAIMS]: '[{"id":"new"}]' }, STORES),
        { merge: false },
      );
      expect(result.success).toBe(false);
      expect(storedRecords(idb).documents).toEqual(MINE.documents);
      expect(storedRecords(idb).knowledge_base).toEqual(MINE.knowledge_base);
      expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"mine"}]');
    },
  );

  it("removes documents on Undo that came with the import", async () => {
    await seedStores(idb, EMPTY);
    await api.restoreBackup(file({}, STORES), { merge: false });
    expect(storedRecords(idb).documents).toHaveLength(2);
    expect((await api.restoreFromRestorePoint()).success).toBe(true);
    expect(storedRecords(idb).documents).toEqual([]);
  });
});
