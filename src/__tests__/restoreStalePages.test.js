/**
 * Pages that loaded before a restore still hold the old data in memory. None
 * of them, in this tab or another, may save it over the restored data.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeIndexedDB } from "./helpers/fakeIndexedDB";
import { STORES, seedStores, storedRecords } from "./helpers/backupFixtures";

vi.mock("idb-keyval", () => import("./helpers/fakeKeyval"));

const CLAIMS = "vet_rate_saved_claims";
const COUNT = "vetrate_restore_count";
const { initializeVKB } = await import("../utils/veteranKnowledgeBase");
const knowledgeBase = (fullName) => {
  const vkb = initializeVKB();
  Object.assign(vkb.metadata, {
    migratedOffSchema: true,
    migratedServicePeriodFieldNames: true,
    migratedEntryRankFieldName: true,
    migratedServiceEntryProjection: true,
  });
  return [{ ...vkb, id: "main", personal: { ...vkb.personal, fullName } }];
};
const MINE = {
  documents: [],
  document_index: [],
  knowledge_base: knowledgeBase("Old Name"),
};
const BACKUP = {
  schemaVersion: "1.1.0",
  data: { [CLAIMS]: '[{"id":"new"}]' },
  stores: { ...STORES, knowledge_base: knowledgeBase("Pat Example") },
};

let idb;
let reload;
let originalStorage;

// One open tab: its own copy of every module, over the same storage.
const openTab = async () => {
  vi.resetModules();
  const tab = {
    ...(await import("../utils/restoreGuard")),
    ...(await import("../utils/siloSwitch")),
    ...(await import("../utils/dataBackup")),
    ...(await import("../utils/veteranKnowledgeBase")),
  };
  tab.installWriteGuard();
  tab.watchForRestores();
  return tab;
};
const storedName = () => storedRecords(idb).knowledge_base[0].personal.fullName;
const tellOtherTabs = () =>
  window.dispatchEvent(
    Object.assign(new Event("storage"), {
      key: COUNT,
      newValue: localStorage.getItem(COUNT),
    }),
  );

beforeEach(async () => {
  for (const method of ["log", "error", "warn"]) {
    vi.spyOn(console, method).mockImplementation(() => {});
  }
  originalStorage = {
    setItem: localStorage.setItem,
    removeItem: localStorage.removeItem,
  };
  localStorage.clear();
  reload = vi.fn();
  vi.stubGlobal("location", { ...window.location, reload });
  idb = createFakeIndexedDB();
  window.indexedDB = idb.indexedDB;
  localStorage.setItem(CLAIMS, '[{"id":"mine"}]');
  await seedStores(idb, MINE);
});

afterEach(() => {
  Object.assign(localStorage, originalStorage);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  delete window.indexedDB;
});

describe("the tab that ran the restore", () => {
  it("does not save the old knowledge base over the restored one", async () => {
    const tab = await openTab();
    const old = await tab.loadVKB();
    expect(old.personal.fullName).toBe("Old Name");

    const result = await tab.restoreBackup(BACKUP, { merge: false });
    expect(result.success).toBe(true);
    const saved = await tab.saveVKB(old);
    expect(saved.success).toBe(false);
    expect(saved.error).toMatch(/reload the page/i);
    expect(storedName()).toBe("Pat Example");
    expect((await tab.loadVKB()).personal.fullName).toBe("Pat Example");
  });

  it("drops old claims, keeps saving its own bookkeeping, and waits to be read", async () => {
    const tab = await openTab();
    await tab.restoreBackup(BACKUP, { merge: false });
    localStorage.setItem(CLAIMS, '[{"id":"mine"}]');
    localStorage.removeItem(CLAIMS);
    localStorage.setItem("vetrate_last_backup_time", "x");
    expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"new"}]');
    expect(localStorage.getItem("vetrate_last_backup_time")).toBe("x");
    expect(reload).not.toHaveBeenCalled();
  });

  it("can still undo", async () => {
    const tab = await openTab();
    await tab.restoreBackup(BACKUP, { merge: false });
    expect((await tab.restoreFromRestorePoint()).success).toBe(true);
    expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"mine"}]');
    expect(storedName()).toBe("Old Name");
  });
});

describe("another open tab", () => {
  it("reloads when a restore happens", async () => {
    await openTab();
    const here = await openTab();
    await here.restoreBackup(BACKUP, { merge: false });
    tellOtherTabs();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("saves nothing it still holds, even before it hears of the restore", async () => {
    const other = await openTab();
    const old = await other.loadVKB();
    const here = await openTab();
    await here.restoreBackup(BACKUP, { merge: false });

    expect((await other.saveVKB(old)).success).toBe(false);
    expect(storedName()).toBe("Pat Example");
    expect(other.dropsStaleWrite(CLAIMS)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload once the panic key was used", async () => {
    await openTab();
    const here = await openTab();
    await here.restoreBackup(BACKUP, { merge: false });
    window.dispatchEvent(new CustomEvent("vetrate:panic-triggered"));
    tellOtherTabs();
    expect(reload).not.toHaveBeenCalled();
  });

  it("works normally when it opened after the restore", async () => {
    const here = await openTab();
    await here.restoreBackup(BACKUP, { merge: false });
    const later = await openTab();
    const vkb = await later.loadVKB();
    vkb.personal.fullName = "Edited later";
    expect((await later.saveVKB(vkb)).success).toBe(true);
    expect(storedName()).toBe("Edited later");
  });
});

it("leaves pages alone when everything was deleted", async () => {
  localStorage.setItem(COUNT, "3");
  const tab = await openTab();
  localStorage.clear();
  expect(tab.isPageStale()).toBe(false);
});
