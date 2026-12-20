/**
 * The browser writes localStorage to disk a few seconds after the app does. If
 * it dies right after a restore, localStorage comes back as it was before,
 * next to the restored documents. The next start has to notice that, and must
 * never take anything else for it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeIndexedDB } from "./helpers/fakeIndexedDB";
import { STORES, seedStores, storedRecords } from "./helpers/backupFixtures";

vi.mock("idb-keyval", () => import("./helpers/fakeKeyval"));

const CLAIMS = "vet_rate_saved_claims";
const THEME = "vet-rate-theme";
const MINE = '[{"id":"mine"}]';
const NEW = '[{"id":"new"}]';
const EMPTY = { documents: [], document_index: [], knowledge_base: [] };
const STATE = "vetrate_import_restore_state";

let idb;
let api;
let before;

const openApp = async () => {
  vi.resetModules();
  api = await import("../utils/dataBackup");
};
const nextStart = async () => {
  await openApp();
  const { findUnfinishedRestore } = await import("../utils/restorePoint");
  return findUnfinishedRestore();
};
const setLocal = (items) => {
  localStorage.clear();
  for (const [key, value] of Object.entries(items)) {
    localStorage.setItem(key, value);
  }
};
const restore = (data = { [CLAIMS]: NEW }, stores = STORES) =>
  api.restoreBackup(
    {
      schemaVersion: "1.1.0",
      exportDate: "2026-12-01T00:00:00.000Z",
      data,
      stores,
    },
    { merge: false },
  );
const browserDies = () => setLocal(before);

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  before = { [CLAIMS]: MINE, [THEME]: "light" };
  setLocal(before);
  idb = createFakeIndexedDB();
  window.indexedDB = idb.indexedDB;
  await seedStores(idb, EMPTY);
  await openApp();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete window.indexedDB;
});

describe("a browser that dies right after a finished restore", () => {
  beforeEach(async () => {
    expect((await restore()).success).toBe(true);
    browserDies();
  });

  it("is noticed at the next start, and every start until the choice", async () => {
    expect(await nextStart()).toEqual({ savedAt: expect.any(String) });
    expect(await nextStart()).toEqual({ savedAt: expect.any(String) });
  });

  it("lets the veteran put everything back, and is not asked again", async () => {
    expect(await nextStart()).not.toBeNull();
    expect((await api.restoreFromRestorePoint()).success).toBe(true);
    expect(localStorage.getItem(CLAIMS)).toBe(MINE);
    expect(storedRecords(idb)).toEqual(EMPTY);
    expect(await nextStart()).toBeNull();
  });

  it("lets the veteran keep what is there, and is not asked again", async () => {
    expect(await nextStart()).not.toBeNull();
    await api.keepInterruptedRestore();
    expect(storedRecords(idb).documents).toHaveLength(2);
    expect(await nextStart()).toBeNull();
  });

  it("is noticed after a second restore too", async () => {
    await nextStart();
    await api.keepInterruptedRestore();
    await openApp();
    before = { [CLAIMS]: MINE, vetrate_restore_count: "1" };
    setLocal(before);
    expect((await restore()).success).toBe(true);
    browserDies();
    expect(await nextStart()).not.toBeNull();
  });
});

describe("nothing is asked", () => {
  it("at a normal next start, or after work was saved since", async () => {
    await restore();
    expect(await nextStart()).toBeNull();
    localStorage.setItem(CLAIMS, '[{"id":"later"}]');
    expect(await nextStart()).toBeNull();
    // Back to the words from before by hand, with the restore still in place.
    localStorage.setItem(CLAIMS, MINE);
    expect(await nextStart()).toBeNull();
  });

  it("after Undo, or when the browser dies after it", async () => {
    await restore();
    await api.restoreFromRestorePoint();
    expect(await nextStart()).toBeNull();
    browserDies();
    expect(await nextStart()).toBeNull();
  });

  it("after both wipes", async () => {
    await restore();
    const { wipeAllLocalData } = await import("../components/AtomicWipe");
    await wipeAllLocalData();
    expect(await nextStart()).toBeNull();
  });

  it("after the browser cleared localStorage only, also once there is new work", async () => {
    await restore();
    localStorage.clear();
    expect(await nextStart()).toBeNull();
    localStorage.setItem(CLAIMS, '[{"id":"later"}]');
    expect(await nextStart()).toBeNull();
  });

  it("in a second tab, which sees the same storage", async () => {
    await restore();
    const second = await nextStart();
    expect(second).toBeNull();
    expect(await nextStart()).toBeNull();
  });

  it("when a later restore that failed put the first one back", async () => {
    await restore();
    await openApp();
    const setItem = localStorage.setItem.bind(localStorage);
    const set = vi
      .spyOn(localStorage, "setItem")
      .mockImplementation((key, value) => {
        if (value.includes("third")) throw new DOMException("full", "Other");
        setItem(key, value);
      });
    const result = await restore({ [CLAIMS]: '[{"id":"third"}]' });
    set.mockRestore();
    expect(result.success).toBe(false);
    expect(localStorage.getItem(CLAIMS)).toBe(NEW);
    expect(await nextStart()).toBeNull();
  });

  it("when only settings or documents had changed", async () => {
    await restore({ [CLAIMS]: MINE, [THEME]: "dark" });
    browserDies();
    expect(await nextStart()).toBeNull();
  });

  it("on a device whose last restore is from before this check", async () => {
    await restore();
    const { set, get } = await import("./helpers/fakeKeyval");
    await set(STATE, { current: (await get(STATE)).current, unfinished: null });
    browserDies();
    expect(await nextStart()).toBeNull();
  });

  it("on a device that held no work before, where both look the same", async () => {
    setLocal({});
    before = {};
    await restore();
    browserDies();
    expect(await nextStart()).toBeNull();
  });
});
