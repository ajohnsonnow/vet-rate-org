/**
 * D13-8: startAutoBackup() patches localStorage.setItem to debounce a
 * backup after every write to a monitored key. Nothing previously undid
 * that patch or cancelled a pending debounce, so a full data delete could
 * still have a stale backup fire ~2s later and write a fresh snapshot right
 * back after a veteran asked for everything to be gone.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import {
  cancelPendingBackup,
  startAutoBackup,
  stopAutoBackup,
  getAllBackups,
  triggerBackup,
} from "../../utils/autoBackup";

const MONITORED_KEY = "vet_rate_saved_claims";
const LAST_BACKUP_KEY = "vetrate_last_backup_time";
const BACKUP_INTERVAL_MS = 2000;

// jsdom in this project's test env has no indexedDB at all (verified: a bare
// `indexedDB.open()` throws) - performBackup's own try/catch swallows that,
// so a test that never provides a working indexedDB would "pass" whether or
// not the debounced backup actually got cancelled. This fake makes
// performBackup genuinely succeed, the same shape as
// veteranKnowledgeBase.clearVKB.test.js's fake, so stopAutoBackup's effect
// on LAST_BACKUP_KEY is real evidence, not a false negative from a
// silently-failed write.
function installFakeIndexedDB() {
  const store = new Map();
  let nextId = 1;

  function makeObjectStore() {
    return {
      add: (record) => {
        const request = {};
        queueMicrotask(() => {
          const id = nextId++;
          store.set(id, { ...record, id });
          request.result = id;
          request.onsuccess?.();
        });
        return request;
      },
      getAll: () => {
        const request = {};
        queueMicrotask(() => {
          request.result = Array.from(store.values());
          request.onsuccess?.();
        });
        return request;
      },
      delete: (id) => {
        const request = {};
        queueMicrotask(() => {
          store.delete(id);
          request.onsuccess?.();
        });
        return request;
      },
      createIndex: () => {},
    };
  }

  // openBackupDB only calls createObjectStore/objectStoreNames inside
  // onupgradeneeded; this fake always resolves via onsuccess with a store
  // already backed by the shared `store` Map, so it never needs to fire.
  const db = {
    transaction: () => ({ objectStore: () => makeObjectStore() }),
  };

  globalThis.IDBKeyRange = { upperBound: (upper) => ({ upper }) };
  window.indexedDB = {
    open: () => {
      const request = {};
      queueMicrotask(() => {
        request.result = db;
        request.onsuccess?.();
      });
      return request;
    },
  };

  return store;
}

describe("stopAutoBackup", () => {
  afterEach(() => {
    stopAutoBackup();
    localStorage.clear();
    delete window.indexedDB;
    delete globalThis.IDBKeyRange;
    vi.useRealTimers();
  });

  it("cancels a pending debounced backup before it fires, even after the interval elapses", async () => {
    installFakeIndexedDB();
    vi.useFakeTimers();
    startAutoBackup();

    localStorage.setItem(MONITORED_KEY, JSON.stringify({ a: 1 }));
    expect(localStorage.getItem(LAST_BACKUP_KEY)).toBeNull();

    // Wipe: clear storage, then stop the backup system before the debounce
    // it just scheduled would otherwise fire.
    localStorage.clear();
    stopAutoBackup();

    await vi.advanceTimersByTimeAsync(BACKUP_INTERVAL_MS + 500);

    expect(localStorage.getItem(LAST_BACKUP_KEY)).toBeNull();
    expect(localStorage).toHaveLength(0);
  });

  it("un-patches localStorage.setItem so later writes no longer schedule a backup", async () => {
    installFakeIndexedDB();
    vi.useFakeTimers();
    startAutoBackup();
    stopAutoBackup();

    localStorage.setItem(MONITORED_KEY, JSON.stringify({ a: 1 }));
    await vi.advanceTimersByTimeAsync(BACKUP_INTERVAL_MS + 500);

    expect(localStorage.getItem(LAST_BACKUP_KEY)).toBeNull();
  });

  it("is safe to call when auto-backup was never started", () => {
    expect(() => stopAutoBackup()).not.toThrow();
  });

  // Proves the two tests above are not vacuous: with the same fake
  // indexedDB and the same debounced write, NOT calling stopAutoBackup
  // really does let the backup fire and populate LAST_BACKUP_KEY.
  it("control: without stopAutoBackup, the debounced backup does fire", async () => {
    installFakeIndexedDB();
    vi.useFakeTimers();
    startAutoBackup();

    localStorage.setItem(MONITORED_KEY, JSON.stringify({ a: 1 }));
    await vi.advanceTimersByTimeAsync(BACKUP_INTERVAL_MS + 500);

    expect(localStorage.getItem(LAST_BACKUP_KEY)).not.toBeNull();
  });
});

// A veteran switch parks localStorage and then empties it. A backup already
// scheduled must not fire in the middle of that, but the tab may carry on
// afterwards (a switch can be called off), so unlike stopAutoBackup the patch
// has to stay.
describe("cancelPendingBackup", () => {
  afterEach(() => {
    stopAutoBackup();
    localStorage.clear();
    delete window.indexedDB;
    delete globalThis.IDBKeyRange;
    vi.useRealTimers();
  });

  it("cancels a backup that is scheduled but has not started", async () => {
    const diskStore = installFakeIndexedDB();
    vi.useFakeTimers();
    startAutoBackup();
    localStorage.setItem(MONITORED_KEY, JSON.stringify({ a: 1 }));

    cancelPendingBackup();
    await vi.advanceTimersByTimeAsync(BACKUP_INTERVAL_MS + 500);

    expect(localStorage.getItem(LAST_BACKUP_KEY)).toBeNull();
    expect(diskStore.size).toBe(0);
  });

  it("cancels one scheduled directly through triggerBackup", async () => {
    const diskStore = installFakeIndexedDB();
    vi.useFakeTimers();

    triggerBackup();
    cancelPendingBackup();
    await vi.advanceTimersByTimeAsync(BACKUP_INTERVAL_MS + 500);

    expect(diskStore.size).toBe(0);
  });

  it("leaves the patch in place: the next monitored write schedules a backup that does fire", async () => {
    const diskStore = installFakeIndexedDB();
    vi.useFakeTimers();
    startAutoBackup();
    const patched = localStorage.setItem;
    localStorage.setItem(MONITORED_KEY, JSON.stringify({ a: 1 }));

    cancelPendingBackup();
    expect(localStorage.setItem).toBe(patched);

    localStorage.setItem(MONITORED_KEY, JSON.stringify({ a: 2 }));
    await vi.advanceTimersByTimeAsync(BACKUP_INTERVAL_MS + 500);

    expect(localStorage.getItem(LAST_BACKUP_KEY)).not.toBeNull();
    expect(diskStore.size).toBe(1);
  });

  it("is safe to call with nothing scheduled, and twice in a row", () => {
    expect(() => {
      cancelPendingBackup();
      cancelPendingBackup();
    }).not.toThrow();
  });

  // Proves the first test is not vacuous: the same write, with no
  // cancellation, does produce a backup.
  it("control: without it the scheduled backup fires", async () => {
    const diskStore = installFakeIndexedDB();
    vi.useFakeTimers();
    startAutoBackup();
    localStorage.setItem(MONITORED_KEY, JSON.stringify({ a: 1 }));

    await vi.advanceTimersByTimeAsync(BACKUP_INTERVAL_MS + 500);

    expect(diskStore.size).toBe(1);
  });
});

describe("startAutoBackup idempotency", () => {
  afterEach(() => {
    stopAutoBackup();
    localStorage.clear();
  });

  it("a second startAutoBackup() call does not wrap localStorage.setItem twice", () => {
    startAutoBackup();
    const afterFirst = localStorage.setItem;
    startAutoBackup();
    expect(localStorage.setItem).toBe(afterFirst);
  });

  it("stopAutoBackup restores the exact pre-patch setItem reference", () => {
    const beforePatch = localStorage.setItem;
    startAutoBackup();
    expect(localStorage.setItem).not.toBe(beforePatch);
    stopAutoBackup();
    expect(localStorage.setItem).toBe(beforePatch);
  });
});

// D13-8: every other test in this file runs against src/__tests__/setup.js's
// plain-object localStorage shim, which has no real prototype chain at all -
// an instance assignment "override" works fine against it regardless of
// which strategy startAutoBackup uses, so it can't discriminate this defect.
// jsdom's `sessionStorage` is a genuine, untouched `Storage` instance
// (verified separately: jsdom follows the same spec-compliant named-property
// setter as real Firefox/WebKit here, unlike Chromium) - swapped in as
// `localStorage` for just this block, it reproduces the real bug: instance
// assignment silently creates a storage entry literally named "setItem"
// instead of overriding the method, so monitored writes never trigger a
// backup at all.
describe("startAutoBackup against a real Storage instance (D13-8)", () => {
  let realStorage;
  let originalGlobalLocalStorage;

  beforeEach(() => {
    originalGlobalLocalStorage = globalThis.localStorage;
    realStorage = globalThis.sessionStorage;
    realStorage.clear();
    Object.defineProperty(globalThis, "localStorage", {
      value: realStorage,
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    stopAutoBackup();
    realStorage.clear();
    Object.defineProperty(globalThis, "localStorage", {
      value: originalGlobalLocalStorage,
      writable: true,
      configurable: true,
    });
  });

  it("intercepts writes without creating a phantom 'setItem' storage entry, and un-patches cleanly", () => {
    const beforePatch = localStorage.setItem;
    startAutoBackup();

    localStorage.setItem(MONITORED_KEY, JSON.stringify({ a: 1 }));

    expect(localStorage.getItem("setItem")).toBeNull();
    expect(localStorage.getItem(MONITORED_KEY)).toBe(JSON.stringify({ a: 1 }));
    expect(Object.prototype.hasOwnProperty.call(localStorage, "setItem")).toBe(
      false,
    );

    stopAutoBackup();
    expect(localStorage.setItem).toBe(beforePatch);
  });
});

// Full-scope wipe scenario: the actual "storage stays empty" test the owner
// decision requires, exercised through the real backup pipeline (not just
// stopAutoBackup in isolation) - a monitored write is pending, a wipe stops
// the system, and nothing shows up in the backups store either.
describe("wipe stops autoBackup end-to-end", () => {
  afterEach(() => {
    stopAutoBackup();
    localStorage.clear();
    delete window.indexedDB;
    delete globalThis.IDBKeyRange;
    vi.useRealTimers();
  });

  it("wipe, then waiting past the backup interval leaves storage and backups empty", async () => {
    const diskStore = installFakeIndexedDB();
    vi.useFakeTimers();
    startAutoBackup();
    localStorage.setItem(MONITORED_KEY, JSON.stringify({ claim: "x" }));

    localStorage.clear();
    stopAutoBackup();

    await vi.advanceTimersByTimeAsync(BACKUP_INTERVAL_MS + 500);

    expect(localStorage).toHaveLength(0);
    expect(diskStore.size).toBe(0);
    vi.useRealTimers();
    const backups = await getAllBackups();
    expect(backups).toEqual([]);
  });
});
