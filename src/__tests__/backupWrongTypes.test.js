/**
 * A backup file can be edited by hand, so a key can arrive holding the wrong
 * kind of value: text where a list belongs, a number where a record belongs,
 * null, or a list of numbers. Import has to say it skipped such a value and
 * leave the key holding something its tools can read.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BACKUP_ENTRIES } from "../utils/backupRegistry";
import { createFakeIndexedDB } from "./helpers/fakeIndexedDB";

vi.mock("idb-keyval", () => import("./helpers/fakeKeyval"));

const FILE = {
  schemaVersion: "1.1.0",
  exportDate: "2026-01-02T03:04:05.000Z",
  appVersion: "1.0",
};

const isRecord = (v) =>
  v !== null && typeof v === "object" && !Array.isArray(v);
const parse = (text) => {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
};

// What a tool that reads the key can open, per shape (see backupRegistry.js).
const READABLE = {
  list: (v) => Array.isArray(v) && v.every(isRecord),
  textList: (v) => Array.isArray(v) && v.every((r) => typeof r === "string"),
  map: isRecord,
  mapOrList: (v) => isRecord(v) || (Array.isArray(v) && v.every(isRecord)),
  record: isRecord,
  anyJson: (v) => v !== null && typeof v === "object",
};
const READABLE_TEXT = {
  text: () => true,
  word: (t) => /^[A-Za-z0-9_-]{1,40}$/.test(t),
  flag: (t) => t === "true" || t === "false",
  date: (t) => t === "" || /^\d{4}-\d{2}-\d{2}/.test(t),
  number: (t) => t.trim() !== "" && Number.isFinite(Number(t)),
  status: (t) =>
    /^[A-Za-z0-9_-]{1,40}$/.test(t) ||
    /^\d{4}-\d{2}-\d{2}/.test(t) ||
    isRecord(parse(t).value),
};

const canOpen = (entry, text) => {
  if (typeof text !== "string") return false;
  const check = READABLE[entry.shape];
  if (check) {
    const parsed = parse(text);
    return parsed.ok && check(parsed.value);
  }
  return READABLE_TEXT[entry.shape](text);
};

const WRONG_VALUES = [
  ["a sentence", "this is not what belongs here"],
  ["a number", 42],
  ["a number as text", "42"],
  ["null", null],
  ["true", true],
  ["a list of numbers", [1, 2, 3]],
  ["a list of numbers as text", "[1,2,3]"],
  ["a record", { a: 1 }],
  ["a list", ["x"]],
  ["broken JSON", "{not json"],
  ["an empty list", []],
];

// Does the entry's own shape accept this value as it stands?
const isFine = (entry, value) =>
  value !== null &&
  canOpen(entry, typeof value === "string" ? value : JSON.stringify(value));

const WITH_WRONG_VALUE = BACKUP_ENTRIES.flatMap((entry) =>
  WRONG_VALUES.filter(([, value]) => !isFine(entry, value)).map(
    ([name, value]) => [entry.key, name, entry, value],
  ),
);

let backupApi;

beforeEach(async () => {
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  localStorage.clear();
  window.indexedDB = createFakeIndexedDB().indexedDB;
  backupApi = await import("../utils/dataBackup");
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete window.indexedDB;
});

describe("a backup with a wrong-typed value", () => {
  it("is tried on every listed key that is not free text", () => {
    const tried = new Set(WITH_WRONG_VALUE.map(([key]) => key));
    const untried = BACKUP_ENTRIES.filter(
      ({ key, shape }) => shape !== "text" && !tried.has(key),
    );
    expect(untried.map(({ key }) => key)).toEqual([]);
  });

  describe.each([true, false])("imported with merge: %s", (merge) => {
    it.each(WITH_WRONG_VALUE)(
      "%s given %s is reported and leaves the key readable",
      async (key, _name, entry, value) => {
        const result = await backupApi.restoreBackup(
          { ...FILE, data: { [key]: value } },
          { merge },
        );
        expect(result.success).toBe(true);
        const stored = localStorage.getItem(key);
        if (stored !== null) expect(canOpen(entry, stored)).toBe(true);
        expect(result.skippedKeys + result.importedKeys).toBe(1);
        if (stored === null) {
          expect(result.skippedKeys).toBe(1);
          expect(result.skipped.join(" ")).toContain(entry.label);
        }
      },
    );
  });

  it.each(
    BACKUP_ENTRIES.filter((e) => e.inner || e.lists).flatMap((entry) =>
      (entry.inner ?? entry.lists).map((field) => [entry.key, field, entry]),
    ),
  )("%s with %s holding text leaves the key readable", async (key, field) => {
    const result = await backupApi.restoreBackup({
      ...FILE,
      data: { [key]: { [field]: "not a list" } },
    });
    expect(result.success).toBe(true);
    const stored = JSON.parse(localStorage.getItem(key) ?? "{}");
    expect(Array.isArray(stored[field] ?? [])).toBe(true);
    expect(result.skipped.length).toBeGreaterThan(0);
  });
});

describe("a backup whose rows hold a record, list or true/false where a screen prints text", () => {
  const ROW_ENTRIES = BACKUP_ENTRIES.filter((entry) => entry.rowText);
  const BAD = [{ a: 1 }, ["x"], true];
  const fieldCases = (entry) => [
    ...entry.rowText.flatMap((field) =>
      [...BAD, 42].map((bad) => [entry.key, field, bad, entry]),
    ),
    ...(entry.rowPrintable ?? []).flatMap((field) =>
      BAD.map((bad) => [entry.key, field, bad, entry]),
    ),
  ];

  it("is covered for claims, statements and ratings", () => {
    expect(ROW_ENTRIES.map(({ key }) => key)).toEqual([
      "vet_rate_saved_claims",
      "vet_rate_statements",
      "vet_rate_my_ratings",
    ]);
  });

  it.each(ROW_ENTRIES.flatMap(fieldCases))(
    "%s with %s = %j leaves that row out and says so",
    async (key, field, bad, entry) => {
      const good = { id: "keep", [entry.rowText[0]]: "Tinnitus" };
      const row = { id: "drop", [entry.rowText[0]]: "Knee", [field]: bad };
      const rows =
        entry.shape === "list" ? [good, row] : { keep: good, drop: row };
      const result = await backupApi.restoreBackup({
        ...FILE,
        data: { [key]: JSON.stringify(rows) },
      });
      expect(result.skipped).toEqual([
        "1 damaged entries that could not be read",
      ]);
      const stored = JSON.parse(localStorage.getItem(key));
      expect(Object.values(stored).map((r) => r.id)).toEqual(["keep"]);
    },
  );

  it("keeps a number in a field that is legitimately numeric", async () => {
    const result = await backupApi.restoreBackup({
      ...FILE,
      data: {
        vet_rate_my_ratings: JSON.stringify([
          { id: "r1", name: "Knee", rating: 30, side: null },
        ]),
        vet_rate_saved_claims: JSON.stringify([
          { id: "c1", conditionName: "Knee", diagnosticCode: 5260 },
        ]),
      },
    });
    expect(result.skipped).toEqual([]);
    expect(
      JSON.parse(localStorage.getItem("vet_rate_my_ratings")),
    ).toHaveLength(1);
    expect(
      JSON.parse(localStorage.getItem("vet_rate_saved_claims")),
    ).toHaveLength(1);
  });

  it("leaves out a statement whose text is a number, which downloads split", async () => {
    const result = await backupApi.restoreBackup({
      ...FILE,
      data: {
        vet_rate_statements: JSON.stringify({
          a: { condition: "Knee", statement: 42 },
          b: { condition: "Back", statement: "Pain." },
        }),
      },
    });
    expect(result.skipped).toEqual([
      "1 damaged entries that could not be read",
    ]);
    expect(
      Object.keys(JSON.parse(localStorage.getItem("vet_rate_statements"))),
    ).toEqual(["b"]);
  });
});
