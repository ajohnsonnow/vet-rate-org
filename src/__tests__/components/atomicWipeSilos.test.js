/**
 * The full wipe on a browser without indexedDB.databases() can only delete the
 * names it knows. With VSO mode on, that has to include every registered
 * veteran's databases (<base>__s_<id>), whose ids live in the registry in
 * localStorage, which the wipe itself clears. All veteran data here is
 * invented.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearIndexedDb,
  performFullDataWipe,
  wipeAllLocalData,
} from "../../components/AtomicWipe";
import { PER_VETERAN_DB_BASES, dbNameForSilo } from "../../utils/siloDb";
import { addSilo } from "../../utils/vsoRegistry";
import { VSO_REGISTRY_KEY } from "../../utils/siloScope";

const channel = vi.hoisted(() => ({ onBroadcast: () => {} }));
vi.mock("../../utils/dataWipeChannel", () => ({
  broadcastWipePending: () => {},
  broadcastDataWipe: () => channel.onBroadcast(),
}));

let deleted;

function installDatabaseListWithoutDatabases() {
  window.indexedDB = {
    deleteDatabase: vi.fn((name) => {
      deleted.push(name);
      const request = {};
      setTimeout(() => request.onsuccess?.(), 0);
      return request;
    }),
  };
}

function addTwoVeterans() {
  const first = addSilo({
    initials: "AB",
    caseRef: "T-001",
    authorizationAcknowledged: true,
  });
  const second = addSilo({
    initials: "CD",
    caseRef: "T-002",
    authorizationAcknowledged: true,
  });
  return [first, second];
}

beforeEach(() => {
  deleted = [];
  localStorage.clear();
  vi.spyOn(console, "log").mockImplementation(() => {});
  installDatabaseListWithoutDatabases();
});

afterEach(() => {
  delete window.indexedDB;
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("the full wipe without indexedDB.databases()", () => {
  it("deletes every registered veteran's databases and the unsuffixed ones", async () => {
    const silos = addTwoVeterans();

    await wipeAllLocalData();

    const expected = silos.flatMap((silo) =>
      PER_VETERAN_DB_BASES.map((base) => dbNameForSilo(base, silo)),
    );
    expect(expected).toHaveLength(2 * PER_VETERAN_DB_BASES.length);
    for (const name of [...expected, ...PER_VETERAN_DB_BASES]) {
      expect(deleted).toContain(name);
    }
  });

  it("has the veterans' names although the wipe clears the registry before it deletes databases", async () => {
    const silos = addTwoVeterans();

    await wipeAllLocalData();

    expect(localStorage.getItem(VSO_REGISTRY_KEY)).toBeNull();
    for (const silo of silos) {
      expect(deleted).toContain(dbNameForSilo(PER_VETERAN_DB_BASES[0], silo));
    }
  });

  it("deletes each name once, the legacy veteran's being the unsuffixed one", async () => {
    addSilo({
      initials: "EF",
      caseRef: "T-003",
      authorizationAcknowledged: true,
      legacy: true,
    });

    await wipeAllLocalData();

    expect(new Set(deleted).size).toBe(deleted.length);
    for (const base of PER_VETERAN_DB_BASES) {
      expect(deleted).toContain(base);
    }
  });

  it("still deletes the unsuffixed names when the registry is corrupt", async () => {
    localStorage.setItem(VSO_REGISTRY_KEY, "{not json");

    await expect(wipeAllLocalData()).resolves.toBeUndefined();

    for (const base of PER_VETERAN_DB_BASES) {
      expect(deleted).toContain(base);
    }
    expect(deleted.filter((name) => name.includes("__s_"))).toEqual([]);
  });

  it("still deletes the unsuffixed names when the registry cannot be read at all", async () => {
    addTwoVeterans();
    const realGetItem = localStorage.getItem;
    const getItem = vi
      .spyOn(localStorage, "getItem")
      .mockImplementation((key) => {
        if (key === VSO_REGISTRY_KEY) {
          throw new DOMException("denied", "SecurityError");
        }
        return realGetItem.call(localStorage, key);
      });
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(wipeAllLocalData()).resolves.toBeUndefined();

    expect(getItem).toHaveBeenCalledWith(VSO_REGISTRY_KEY);
    for (const base of PER_VETERAN_DB_BASES) {
      expect(deleted).toContain(base);
    }
    expect(deleted.filter((name) => name.includes("__s_"))).toEqual([]);
    expect(errorLog).not.toHaveBeenCalled();
  });
});

describe("the full wipe's passes without indexedDB.databases()", () => {
  // performFullDataWipe wipes twice; the second pass runs with localStorage,
  // and so the registry, already gone, and is what catches a database another
  // tab re-created in between.
  it("the second pass of the full wipe deletes the veterans' databases too", async () => {
    const silo = addSilo({
      initials: "AB",
      caseRef: "T-001",
      authorizationAcknowledged: true,
    });
    vi.stubGlobal("location", { search: "", pathname: "/", href: "" });
    let firstPassEnd = -1;
    channel.onBroadcast = () => {
      firstPassEnd = deleted.length;
    };

    try {
      await performFullDataWipe();
    } finally {
      channel.onBroadcast = () => {};
      vi.unstubAllGlobals();
    }

    expect(firstPassEnd).toBeGreaterThan(0);
    const secondPass = deleted.slice(firstPassEnd);
    for (const base of PER_VETERAN_DB_BASES) {
      expect(secondPass).toContain(dbNameForSilo(base, silo));
      expect(secondPass).toContain(base);
    }
    expect(secondPass).toEqual(deleted.slice(0, firstPassEnd));
  });

  it("clearIndexedDb on its own also finds the veterans", async () => {
    const silos = addTwoVeterans();

    await clearIndexedDb();

    for (const silo of silos) {
      expect(deleted).toContain(dbNameForSilo("VetRateVKB", silo));
    }
  });
});
