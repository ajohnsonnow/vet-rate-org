/**
 * A request or report can be saved again after the person goes back, edits
 * and regenerates it: the same ID must then hold the final version, once.
 * indexedDB is replaced by a small in-memory fake that, like the real one,
 * refuses add() of a key that already exists.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

function installFakeIndexedDb() {
  const stores = new Map();
  const keyPaths = new Map();
  const request = (run) => {
    const req = {};
    setTimeout(() => {
      try {
        req.result = run();
        req.onsuccess?.({ target: req });
      } catch (error) {
        req.error = error;
        req.onerror?.({ target: req });
      }
    }, 0);
    return req;
  };
  const objectStore = (name) => {
    const rows = stores.get(name);
    const key = keyPaths.get(name);
    const autoKey = key === "id";
    let counter = rows.size;
    const rowId = (record) => {
      if (!autoKey) return record[key];
      record.id ??= ++counter;
      return record.id;
    };
    return {
      add: (record) =>
        request(() => {
          const id = rowId(record);
          if (rows.has(id)) throw new Error("ConstraintError");
          rows.set(id, { ...record });
          return id;
        }),
      put: (record) =>
        request(() => {
          const id = rowId(record);
          rows.set(id, { ...record });
          return id;
        }),
    };
  };
  const db = {
    objectStoreNames: { contains: (name) => stores.has(name) },
    createObjectStore: (name, options) => {
      stores.set(name, new Map());
      keyPaths.set(name, options.keyPath);
      return { createIndex: () => {} };
    },
    transaction: () => ({ objectStore }),
  };
  globalThis.indexedDB = {
    open: () => {
      const req = { result: db };
      setTimeout(() => {
        req.onupgradeneeded?.({ target: req });
        req.onsuccess?.({ target: req });
      }, 0);
      return req;
    },
  };
  return stores;
}

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("feature request saved twice with the same ID", () => {
  it("keeps one record holding the later text", async () => {
    const stores = installFakeIndexedDb();
    const { saveFeatureRequest } = await import("./featureRequestStorage");
    await saveFeatureRequest({ request_id: "FEAT-AAAA", title: "first" });
    await saveFeatureRequest({ request_id: "FEAT-AAAA", title: "second" });
    const rows = [...stores.get("FeatureRequests").values()];
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toBe("second");
  });

  it("keeps one entry in the localStorage fallback too", async () => {
    const { saveFeatureToLocalStorage, getFeatureFromLocalStorage } =
      await import("./featureRequestStorage");
    saveFeatureToLocalStorage({ request_id: "FEAT-AAAA", title: "first" });
    saveFeatureToLocalStorage({ request_id: "FEAT-BBBB", title: "other" });
    saveFeatureToLocalStorage({ request_id: "FEAT-AAAA", title: "second" });
    const saved = getFeatureFromLocalStorage();
    expect(saved).toHaveLength(2);
    expect(saved.find((r) => r.request_id === "FEAT-AAAA").title).toBe(
      "second",
    );
  });
});

describe("bug report saved twice with the same ID", () => {
  it("keeps one entry in the localStorage fallback holding the later text", async () => {
    const { saveToLocalStorage, getFromLocalStorage } =
      await import("./bugReportStorage");
    saveToLocalStorage({ report_id: "BUG-AAAA", userDescription: "first" });
    saveToLocalStorage({ report_id: "BUG-BBBB", userDescription: "other" });
    saveToLocalStorage({ report_id: "BUG-AAAA", userDescription: "second" });
    const saved = getFromLocalStorage();
    expect(saved).toHaveLength(2);
    expect(saved.find((r) => r.report_id === "BUG-AAAA").userDescription).toBe(
      "second",
    );
  });
});
