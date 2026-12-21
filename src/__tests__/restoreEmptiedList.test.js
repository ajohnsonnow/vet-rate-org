/**
 * The result of an import tells the truth about a list the backup holds empty.
 * Replace empties the device's claims then; saying "Added or updated: Saved
 * claims" for that is wrong, and the veteran needs to see that the list is
 * now empty.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeIndexedDB } from "./helpers/fakeIndexedDB";
import { seedStores } from "./helpers/backupFixtures";

vi.mock("idb-keyval", () => import("./helpers/fakeKeyval"));

const CLAIMS = "vet_rate_saved_claims";
const THEME = "vet-rate-theme";
const file = (data) => ({
  schemaVersion: "1.1.0",
  exportDate: "2026-12-01T00:00:00.000Z",
  data,
});

let idb;
let api;

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  localStorage.clear();
  idb = createFakeIndexedDB();
  window.indexedDB = idb.indexedDB;
  vi.resetModules();
  api = await import("../utils/dataBackup");
  await seedStores(idb);
  localStorage.setItem(CLAIMS, '[{"id":"mine","conditionName":"Tinnitus"}]');
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete window.indexedDB;
});

describe("Replace with a backup whose claims list is empty", () => {
  it("empties the claims and says so, not that they were added or updated", async () => {
    const result = await api.restoreBackup(file({ [CLAIMS]: "[]" }), {
      merge: false,
    });

    expect(result.success).toBe(true);
    expect(JSON.parse(localStorage.getItem(CLAIMS))).toEqual([]);
    expect(result.added).not.toContain("Saved claims");
    expect(result.emptied).toEqual(["Saved claims"]);
    expect(result.message).not.toMatch(/Added or updated: Saved claims/);
    expect(result.message).toContain(
      "Emptied, because the backup holds nothing there: Saved claims.",
    );
  });

  it("still reports an item the backup changed as added or updated", async () => {
    localStorage.setItem(THEME, "light");
    const result = await api.restoreBackup(
      file({ [CLAIMS]: "[]", [THEME]: "dark" }),
      { merge: false },
    );

    expect(result.added).toEqual([expect.stringMatching(/theme/i)]);
    expect(result.emptied).toEqual(["Saved claims"]);
    expect(result.message).toMatch(/Added or updated: [^.]*\./);
    expect(result.message).toContain(
      "Emptied, because the backup holds nothing there: Saved claims.",
    );
  });

  it("does not call a merge's untouched claims emptied", async () => {
    const result = await api.restoreBackup(file({ [CLAIMS]: "[]" }), {
      merge: true,
    });

    expect(JSON.parse(localStorage.getItem(CLAIMS))).toHaveLength(1);
    expect(result.emptied).toEqual([]);
    expect(result.message).not.toMatch(/Emptied/);
  });

  it("reports claims that are replaced by another list as added or updated", async () => {
    const result = await api.restoreBackup(
      file({ [CLAIMS]: '[{"id":"b","conditionName":"Migraines"}]' }),
      { merge: false },
    );

    expect(result.added).toEqual(["Saved claims"]);
    expect(result.emptied).toEqual([]);
  });
});
