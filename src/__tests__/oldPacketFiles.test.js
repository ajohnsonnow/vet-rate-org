/**
 * Files My Packet wrote before the full backup existed are still on people's
 * computers. The Bunker has to open each kind.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeIndexedDB } from "./helpers/fakeIndexedDB";
import { storedRecords } from "./helpers/backupFixtures";

vi.mock("idb-keyval", () => import("./helpers/fakeKeyval"));

const CLAIM = {
  id: "c1",
  conditionName: "Tinnitus",
  dateSaved: "2026-05-01T00:00:00.000Z",
  status: "Drafting",
};
const SECTIONS = {
  claims: [CLAIM],
  statements: {
    c1: { statement: "It rings.", savedDate: "2026-05-01T00:00:00.000Z" },
  },
  veteranProfile: { fullName: "Pat Example" },
  savedForms: [{ id: "f1", formName: "Example form" }],
  serviceHistory: { deployments: [{ id: "d1" }], awards: [], dd214Data: null },
  myRatings: [{ id: "r1", name: "Tinnitus", rating: 10 }],
  timelineEvents: [{ id: "t1", title: "Example" }],
  painMaps: [{ id: "p1" }],
};
const KEYS = {
  claims: "vet_rate_saved_claims",
  statements: "vet_rate_statements",
  veteranProfile: "vet_rate_veteran_profile",
  savedForms: "vet_rate_saved_forms",
  serviceHistory: "vet_rate_service_history",
  myRatings: "vet_rate_my_ratings",
  timelineEvents: "vet_rate_timeline_events",
  painMaps: "vet_rate_pain_maps",
};
// "Local Backup": vet-rate-complete-backup-<date>.json
const LOCAL_BACKUP = {
  version: "2.0.0",
  exportDate: "2026-05-02T00:00:00.000Z",
  source: "Vet-Rate.org",
  disclaimer:
    "This backup contains personal claim data and sensitive information. Keep it secure and private. NEVER share this file.",
  data: SECTIONS,
};
// The file the app saves to directly: My-Vet-Rate-Packet.json
const SAVED_TO_FILE = {
  ...SECTIONS,
  lastUpdated: "2026-05-03T00:00:00.000Z",
  _meta: { version: "1.0.0", savedAt: "x", savedBy: "Vet-Rate.org" },
};

let api;
let idb;

beforeEach(async () => {
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
  localStorage.clear();
  idb = createFakeIndexedDB();
  window.indexedDB = idb.indexedDB;
  api = await import("../utils/dataBackup");
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete window.indexedDB;
});

const stored = (field) => JSON.parse(localStorage.getItem(KEYS[field]));

describe.each([
  ["Local Backup", LOCAL_BACKUP],
  ["direct save", SAVED_TO_FILE],
  [
    "download of the direct save",
    {
      ...SAVED_TO_FILE,
      _meta: { version: "1.0.0", exportedBy: "Vet-Rate.org" },
    },
  ],
])("a My Packet %s file", (_name, file) => {
  it("puts every section back", async () => {
    expect(api.validateBackup(file).success).toBe(true);
    const result = await api.restoreBackup(file);
    expect(result).toMatchObject({ success: true, skipped: [] });
    for (const [field, value] of Object.entries(SECTIONS)) {
      expect(stored(field)).toEqual(value);
    }
  });

  it("does not empty a section the file had nothing in", async () => {
    localStorage.setItem(KEYS.savedForms, '[{"id":"mine"}]');
    localStorage.setItem(KEYS.serviceHistory, '{"awards":[{"id":"a1"}]}');
    const empty = {
      savedForms: [],
      serviceHistory: { deployments: [], awards: [], dd214Data: null },
    };
    const partly = file.data
      ? { ...file, data: { ...file.data, ...empty } }
      : { ...file, ...empty };
    await api.restoreBackup(partly, { merge: false });
    expect(stored("claims")).toEqual([CLAIM]);
    expect(stored("savedForms")).toEqual([{ id: "mine" }]);
    expect(stored("serviceHistory")).toEqual({ awards: [{ id: "a1" }] });
  });
});

describe("other My Packet files", () => {
  it("keeps newer work here when merged, and can be undone", async () => {
    const newer = {
      [KEYS.statements]: '{"c1":{"statement":"newer"}}',
      [KEYS.veteranProfile]: '{"fullName":"Newer Example"}',
      [KEYS.serviceHistory]: '{"awards":[{"id":"newer"}]}',
    };
    for (const [key, text] of Object.entries(newer)) {
      localStorage.setItem(key, text);
    }
    const result = await api.restoreBackup({
      ...LOCAL_BACKUP,
      data: {
        ...LOCAL_BACKUP.data,
        statements: { c1: { statement: "older" } },
      },
    });
    for (const [key, text] of Object.entries(newer)) {
      expect(localStorage.getItem(key)).toBe(text);
    }
    expect(stored("claims")).toEqual([CLAIM]);
    expect(result.canUndo).toBe(true);
    await api.restoreFromRestorePoint();
    expect(localStorage.getItem(KEYS.claims)).toBeNull();
  });

  it("opens the first kind, which held claims only", async () => {
    const { version: _version, ...rest } = LOCAL_BACKUP;
    await api.restoreBackup({ ...rest, data: { claims: [CLAIM] } });
    expect(stored("claims")).toEqual([CLAIM]);
    expect(localStorage.getItem(KEYS.veteranProfile)).toBeNull();
  });

  it("puts documents back from a documents file", async () => {
    const doc = {
      id: "pkt_1",
      fileName: "example.pdf",
      classification: "other",
      rawText: "Example text",
      extractedData: {},
      metadata: { pageCount: 2, fileSize: 10 },
    };
    const result = await api.restoreBackup({
      exportDate: "2026-05-02T00:00:00.000Z",
      version: "1.0",
      documentCount: 1,
      documents: [doc],
    });
    expect(result.success).toBe(true);
    const { documents, document_index: index } = storedRecords(idb);
    expect(documents).toEqual([doc]);
    expect(index).toEqual([
      expect.objectContaining({ id: "pkt_1", pageCount: 2 }),
    ]);
  });

  it("still turns away a file from somewhere else", () => {
    for (const file of [
      { source: "Elsewhere", data: { claims: [CLAIM] } },
      { claims: [CLAIM] },
      { documents: "none", version: "1.0" },
    ]) {
      expect(api.validateBackup(file).success).toBe(false);
    }
  });
});
