/**
 * Replace uses the backup's version of what the backup holds. It never removes
 * a document or a knowledge base entry the backup does not hold.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeIndexedDB } from "./helpers/fakeIndexedDB";
import { STORES, seedStores, storedRecords } from "./helpers/backupFixtures";

vi.mock("idb-keyval", () => import("./helpers/fakeKeyval"));

const CLAIMS = "vet_rate_saved_claims";
const EMPTY = { documents: [], document_index: [], knowledge_base: [] };
const file = (stores, data = { [CLAIMS]: '[{"id":"new"}]' }) => ({
  schemaVersion: "1.1.0",
  exportDate: "2026-12-01T00:00:00.000Z",
  data,
  ...(stores && { stores }),
});
const doc = (id, text) => ({
  id,
  fileName: `${id}.pdf`,
  classification: "MEDICAL",
  rawText: text,
  metadata: { pageCount: 1, fileSize: 10 },
  lastUpdated: "2026-12-01T00:00:00.000Z",
});
const base = (parts) => ({
  id: "main",
  metadata: { documentCount: 0, lastUpdated: "2026-12-01T00:00:00.000Z" },
  ...parts,
});
const ids = (rows) => rows.map((row) => row.id).sort();

let idb;
let api;

const replace = (backup) => api.restoreBackup(backup, { merge: false });
const knowledge = () => storedRecords(idb).knowledge_base[0];

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  localStorage.clear();
  idb = createFakeIndexedDB();
  window.indexedDB = idb.indexedDB;
  vi.resetModules();
  api = await import("../utils/dataBackup");
  await seedStores(idb);
  localStorage.setItem(CLAIMS, '[{"id":"mine"}]');
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete window.indexedDB;
});

describe("documents that are only on this device", () => {
  it("stay when the backup has empty document and knowledge base lists", async () => {
    const before = storedRecords(idb);
    const result = await replace(file(EMPTY));
    expect(result.success).toBe(true);
    expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"new"}]');
    expect(storedRecords(idb)).toEqual(before);
    expect(result.stayed).toEqual([
      "Documents in My Packet (2)",
      "Knowledge base",
    ]);
  });

  it("stay, and are named, when the backup has no documents section", async () => {
    const before = storedRecords(idb);
    const result = await replace(file());
    expect(storedRecords(idb)).toEqual(before);
    expect(result.stayed).toContain("Documents in My Packet (2)");
  });

  it("stay next to the backup's own, whose version of the same one wins", async () => {
    const result = await replace(
      file({ ...EMPTY, documents: [doc("doc_2", "newer"), doc("doc_3", "x")] }),
    );
    const stored = storedRecords(idb);
    expect(ids(stored.documents)).toEqual(["doc_1", "doc_2", "doc_3"]);
    expect(stored.documents.find(({ id }) => id === "doc_1")).toEqual(
      STORES.documents[0],
    );
    expect(stored.documents.find(({ id }) => id === "doc_2").rawText).toBe(
      "newer",
    );
    expect(ids(stored.document_index)).toEqual(ids(stored.documents));
    expect(
      stored.document_index.find(({ id }) => id === "doc_2").fileName,
    ).toBe("doc_2.pdf");
    expect(
      JSON.parse(localStorage.getItem("vetrate_my_packet_meta")).documentCount,
    ).toBe(3);
    expect(result.added).toContain("Documents in My Packet (2)");
    expect(result.stayed).toContain("Documents in My Packet (1)");
  });

  it("are counted before the veteran confirms", async () => {
    expect(await api.countDocumentsThatStay(file(EMPTY))).toBe(2);
    expect(await api.countDocumentsThatStay(file())).toBe(2);
    expect(await api.countDocumentsThatStay(file(STORES))).toBe(0);
    expect(
      await api.countDocumentsThatStay(
        file({ ...EMPTY, documents: [doc("doc_2", "newer")] }),
      ),
    ).toBe(1);
  });

  it("come back as they were with Undo", async () => {
    const before = storedRecords(idb);
    await replace(file({ ...EMPTY, documents: [doc("doc_2", "newer")] }));
    await api.restoreFromRestorePoint();
    expect(storedRecords(idb)).toEqual(before);
  });
});

const mine = base({
  personal: { fullName: "Pat Example", phone: "555-0100" },
  medicalConditions: {
    current: [{ name: "Tinnitus", ratedPercentage: 10 }, { name: "Migraines" }],
  },
  evidenceTimeline: [
    { date: "2003-04-05", eventType: "injury", description: "Fall" },
  ],
  documentation: {
    dd214s: [
      {
        id: "d1",
        fileName: "a.pdf",
        uploadDate: "2026-01-01",
        version: 1,
        mostRecent: true,
      },
    ],
    cFiles: [],
  },
});
const theirs = base({
  personal: { fullName: "Pat Q Example", phone: null },
  medicalConditions: {
    current: [{ name: "tinnitus ", ratedPercentage: 30 }, { name: "Knee" }],
  },
  evidenceTimeline: [],
  documentation: {
    dd214s: [
      {
        id: "d2",
        fileName: "b.pdf",
        uploadDate: "2026-02-01",
        version: 1,
        mostRecent: true,
      },
    ],
    cFiles: [{ id: "c1", fileName: "c.pdf", uploadDate: "2026-02-01" }],
  },
});

describe("knowledge base entries that are only on this device", () => {
  beforeEach(() => seedStores(idb, { ...STORES, knowledge_base: [mine] }));

  it("stay, while the backup's version of the same entry wins", async () => {
    const result = await replace(file({ ...EMPTY, knowledge_base: [theirs] }));
    const stored = knowledge();
    expect(stored.personal).toEqual({
      fullName: "Pat Q Example",
      phone: "555-0100",
    });
    expect(stored.medicalConditions.current).toEqual([
      { name: "tinnitus ", ratedPercentage: 30 },
      { name: "Knee" },
      { name: "Migraines" },
    ]);
    expect(stored.evidenceTimeline).toEqual(mine.evidenceTimeline);
    expect(result.added).toContain("Knowledge base");
    expect(result.stayed).toContain("Knowledge base entries (3)");
  });

  it("keep the document list, its order and its count in step", async () => {
    await replace(file({ ...EMPTY, knowledge_base: [theirs] }));
    const { documentation, metadata } = knowledge();
    expect(
      documentation.dd214s.map(({ id, version, mostRecent }) => [
        id,
        version,
        mostRecent,
      ]),
    ).toEqual([
      ["d1", 1, false],
      ["d2", 2, true],
    ]);
    expect(metadata.documentCount).toBe(3);
  });

  it("stay when the backup's knowledge base is only an empty shell", async () => {
    const shell = base({
      personal: { fullName: null },
      medicalConditions: { current: [] },
    });
    const result = await replace(file({ ...EMPTY, knowledge_base: [shell] }));
    expect(knowledge()).toEqual(mine);
    expect(result.added).not.toContain("Knowledge base");
  });

  it("do not change again when the same backup is used twice", async () => {
    const backup = file({ ...EMPTY, knowledge_base: [theirs] });
    await replace(backup);
    const once = storedRecords(idb);
    vi.resetModules();
    api = await import("../utils/dataBackup");
    const again = await replace(backup);
    expect(storedRecords(idb)).toEqual(once);
    expect(again.changed).toBe(false);
    expect(again.added).toEqual([]);
  });

  it("stay when an old install still keeps them outside the database", async () => {
    const whole = JSON.stringify(mine);
    localStorage.setItem("vetrate_knowledge_base", whole);
    await replace(
      file(undefined, {
        vetrate_knowledge_base: JSON.stringify({
          metadata: { documentCount: 0 },
          source: "indexeddb",
        }),
      }),
    );
    expect(localStorage.getItem("vetrate_knowledge_base")).toBe(whole);
  });
});

describe("two conditions denied in one letter", () => {
  it("both stay when the backup holds only one", async () => {
    const denied = (...names) =>
      base({
        vaClaimsHistory: {
          claims: names.map((name) => ({
            claimNumber: null,
            filedDate: null,
            status: "denied",
            decision: "denied",
            decisionDate: "2021-03-04",
            conditions: [name],
            source: "letter.pdf",
          })),
        },
      });
    await seedStores(idb, {
      ...STORES,
      knowledge_base: [denied("Knee", "Back")],
    });
    const backup = file({ ...EMPTY, knowledge_base: [denied("Knee")] });
    for (let time = 0; time < 2; time += 1) {
      vi.resetModules();
      api = await import("../utils/dataBackup");
      const result = await replace(backup);
      expect(
        knowledge().vaClaimsHistory.claims.map((row) => row.conditions[0]),
      ).toEqual(["Knee", "Back"]);
      expect(result.stayed).toContain("Knowledge base entries (1)");
    }
  });
});
