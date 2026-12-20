/**
 * Back up, wipe the device, restore: everything the veteran made has to come
 * back, and nothing that is not on the shared list may get in or out.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BACKUP_ENTRIES } from "../utils/backupRegistry";
import { createFakeIndexedDB } from "./helpers/fakeIndexedDB";
import {
  LOCAL_ITEMS,
  PRIVATE_ITEMS,
  STORES,
  seedLocalItems,
  seedStores,
  storedRecords,
  toText,
  wipeDevice,
} from "./helpers/backupFixtures";

vi.mock("idb-keyval", () => import("./helpers/fakeKeyval"));

const OLD_FILE = {
  schemaVersion: "1.0.0",
  exportDate: "2026-01-02T03:04:05.000Z",
  appVersion: "1.0",
  data: {
    vet_rate_saved_claims: toText(LOCAL_ITEMS.vet_rate_saved_claims),
    vet_rate_veteran_profile: toText(LOCAL_ITEMS.vet_rate_veteran_profile),
    "vet-rate-theme": "dark",
    "vetrate_disclaimer-acknowledged": "true",
  },
  metadata: { totalKeys: 4 },
};

let idb;
let backupApi;
let storage;

const sameFile = (backup) => JSON.parse(JSON.stringify(backup));
const currentItems = (keys) =>
  Object.fromEntries(keys.map((key) => [key, localStorage.getItem(key)]));
const LOCAL_TEXT = Object.fromEntries(
  Object.entries(LOCAL_ITEMS).map(([key, value]) => [key, toText(value)]),
);

beforeEach(async () => {
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  localStorage.clear();
  idb = createFakeIndexedDB();
  window.indexedDB = idb.indexedDB;
  backupApi = await import("../utils/dataBackup");
  ({ storage } = await import("../utils/storage"));
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete window.indexedDB;
});

describe("file backup round trip", () => {
  it("has a sample for every listed item", () => {
    const missing = BACKUP_ENTRIES.filter(({ key }) => !(key in LOCAL_ITEMS));
    expect(missing).toEqual([]);
  });

  it("brings back every item and every document after a wipe", async () => {
    seedLocalItems();
    await seedStores(idb);
    const file = sameFile(await backupApi.createFullBackup());

    await wipeDevice(idb);
    expect(localStorage).toHaveLength(0);
    const result = await backupApi.restoreBackup(file);

    expect(result.success).toBe(true);
    const back = currentItems(Object.keys(LOCAL_TEXT));
    const { documentCount, byType } = JSON.parse(back.vetrate_my_packet_meta);
    expect({ documentCount, byType }).toEqual({
      documentCount: 2,
      byType: { DD214: 1, MEDICAL: 1 },
    });
    expect({ ...back, vetrate_my_packet_meta: "" }).toEqual({
      ...LOCAL_TEXT,
      vetrate_my_packet_meta: "",
    });
    expect(storedRecords(idb)).toEqual(STORES);
  });

  it("leaves no empty database behind when there are no documents", async () => {
    seedLocalItems();
    const file = await backupApi.createFullBackup();
    expect(file.stores).toEqual({
      documents: [],
      document_index: [],
      knowledge_base: [],
    });
    expect(idb.names()).not.toContain("VetRateMyPacket");
    expect(idb.names()).not.toContain("VetRateVKB");
  });

  it("makes no backup at all when the documents cannot be read", async () => {
    seedLocalItems();
    idb.control.failOpen = true;
    await expect(backupApi.createFullBackup()).rejects.toThrow(
      /documents could not be read/i,
    );
  });
});

describe("what never goes into or comes out of a backup", () => {
  it("exports no keys, sign-ins or Terms acceptance", async () => {
    seedLocalItems();
    seedLocalItems(PRIVATE_ITEMS);
    for (const [key, value] of Object.entries(PRIVATE_ITEMS)) {
      await storage.setItem(key, value);
    }
    const text = JSON.stringify(await backupApi.createFullBackup());
    expect(text).not.toContain("PRIVATE-");
  });

  it.each([true, false])(
    "imports only listed keys and says what it skipped (merge: %s)",
    async (merge) => {
      const result = await backupApi.restoreBackup(
        {
          ...OLD_FILE,
          data: {
            ...OLD_FILE.data,
            ...PRIVATE_ITEMS,
            some_other_key: "x",
            constructor: "x",
          },
        },
        { merge },
      );
      expect(result.success).toBe(true);
      for (const key of [...Object.keys(PRIVATE_ITEMS), "some_other_key"]) {
        expect(localStorage.getItem(key)).toBeNull();
      }
      expect(result.message).toMatch(/vetrate_gemini_key: a private key/);
      expect(result.message).toMatch(/some_other_key: not something/);
      expect(localStorage.getItem("vet-rate-theme")).toBe("dark");
    },
  );
});

describe("values that do not have the expected shape", () => {
  it.each([
    ["vet_rate_saved_claims", '{"not":"a list"}'],
    ["vet_rate_saved_claims", "not json"],
    ["vet_rate_veteran_profile", "[1,2]"],
    ["vet_rate_statements", '"text"'],
    ["vet-rate-theme", '"><script>'],
    ["vet_rate_itf_date", "tomorrow<b>"],
    ["vet_rate_estimated_rating", "high"],
    ["tinnitus_nexus", "maybe"],
  ])("refuses %s when it holds %s", async (key, value) => {
    const result = await backupApi.restoreBackup({
      ...OLD_FILE,
      data: { [key]: value },
    });
    expect(localStorage.getItem(key)).toBeNull();
    expect(result.message).toMatch(/not in the expected format/);
  });

  it("keeps the good rows of a list and counts the damaged ones", async () => {
    const result = await backupApi.restoreBackup({
      ...OLD_FILE,
      data: { vet_rate_saved_claims: '[null,{"id":"a"},7]' },
    });
    expect(localStorage.getItem("vet_rate_saved_claims")).toBe('[{"id":"a"}]');
    expect(result.message).toMatch(/2 damaged entries/);
  });

  it("drops a __proto__ field", async () => {
    await backupApi.restoreBackup({
      ...OLD_FILE,
      data: {
        vet_rate_veteran_profile: '{"fullName":"A","__proto__":{"admin":true}}',
      },
    });
    expect(localStorage.getItem("vet_rate_veteran_profile")).toBe(
      '{"fullName":"A"}',
    );
  });
});

describe("merge is the default and never loses the device's own work", () => {
  it("adds missing items and keeps what is here", async () => {
    localStorage.setItem(
      "vet_rate_saved_claims",
      toText([
        { id: "claim_1", conditionName: "Tinnitus", status: "Edited here" },
        { id: "claim_9", conditionName: "Back pain" },
      ]),
    );
    localStorage.setItem(
      "vet_rate_statements",
      toText({ claim_9: { statement: "mine" } }),
    );
    localStorage.setItem("vet-rate-theme", "dark");

    const result = await backupApi.restoreBackup({
      ...OLD_FILE,
      data: {
        ...OLD_FILE.data,
        vet_rate_statements: toText(LOCAL_ITEMS.vet_rate_statements),
        "vet-rate-theme": "light",
      },
    });

    const claims = JSON.parse(localStorage.getItem("vet_rate_saved_claims"));
    expect(claims.map((c) => c.id)).toEqual(["claim_1", "claim_9", "claim_2"]);
    expect(claims[0].status).toBe("Edited here");
    expect(
      Object.keys(JSON.parse(localStorage.getItem("vet_rate_statements"))),
    ).toEqual(["claim_9", "claim_1"]);
    expect(localStorage.getItem("vet-rate-theme")).toBe("dark");
    expect(result.kept).toEqual(["Saved claims"]);
  });

  it("fills an item that is only an empty shell on this device", async () => {
    localStorage.setItem("vet_rate_saved_claims", "[]");
    localStorage.setItem(
      "vet_rate_veteran_profile",
      '{"fullName":"","currentCombinedRating":0,"lastUpdated":"2026-12-01"}',
    );
    await backupApi.restoreBackup(OLD_FILE);
    expect(localStorage.getItem("vet_rate_saved_claims")).toBe(
      OLD_FILE.data.vet_rate_saved_claims,
    );
    expect(localStorage.getItem("vet_rate_veteran_profile")).toBe(
      OLD_FILE.data.vet_rate_veteran_profile,
    );
  });

  it("never replaces a value here that the app cannot read", async () => {
    localStorage.setItem("vet_rate_saved_claims", "{damaged");
    const result = await backupApi.restoreBackup(OLD_FILE);
    expect(localStorage.getItem("vet_rate_saved_claims")).toBe("{damaged");
    expect(result.kept).toContain("Saved claims");
  });
});

describe("merging documents, and replacing when asked", () => {
  it("merges documents by id and keeps the list and count in step", async () => {
    await seedStores(idb, {
      documents: [{ id: "doc_9", fileName: "mine.pdf" }],
      document_index: [{ id: "doc_9", fileName: "mine.pdf" }],
      knowledge_base: [{ id: "main", personal: { fullName: "Here" } }],
    });
    const result = await backupApi.restoreBackup({
      ...OLD_FILE,
      stores: { ...STORES, document_index: [] },
    });
    const stored = storedRecords(idb);
    const ids = (rows) => rows.map((row) => row.id).sort();
    expect(ids(stored.documents)).toEqual(["doc_1", "doc_2", "doc_9"]);
    expect(ids(stored.document_index)).toEqual(["doc_1", "doc_2", "doc_9"]);
    expect(stored.knowledge_base[0].personal.fullName).toBe("Here");
    expect(result.kept).toContain("Knowledge base");
    expect(
      JSON.parse(localStorage.getItem("vetrate_my_packet_meta")).documentCount,
    ).toBe(3);
  });

  it("replaces only when asked, and only what the backup holds", async () => {
    localStorage.setItem("vet_rate_saved_claims", '[{"id":"mine"}]');
    localStorage.setItem("vet_rate_pain_maps", '[{"id":"map"}]');
    await backupApi.restoreBackup(OLD_FILE, { merge: false });
    expect(localStorage.getItem("vet_rate_saved_claims")).toBe(
      OLD_FILE.data.vet_rate_saved_claims,
    );
    expect(localStorage.getItem("vet_rate_pain_maps")).toBe('[{"id":"map"}]');
  });
});

describe("older backups still import", () => {
  it("a file from before this change", async () => {
    const result = await backupApi.restoreBackup(OLD_FILE);
    expect(result.success).toBe(true);
    expect(localStorage.getItem("vet_rate_saved_claims")).toBe(
      OLD_FILE.data.vet_rate_saved_claims,
    );
    expect(localStorage.getItem("vetrate_disclaimer-acknowledged")).toBeNull();
  });

  it("the automatic daily download", async () => {
    const result = await backupApi.restoreBackup({
      version: "1.0.0",
      timestamp: "2026-05-01T00:00:00.000Z",
      data: {
        vet_rate_saved_claims: LOCAL_ITEMS.vet_rate_saved_claims,
        vet_rate_pain_maps: LOCAL_ITEMS.vet_rate_pain_maps,
      },
    });
    expect(result.success).toBe(true);
    expect(localStorage.getItem("vet_rate_pain_maps")).toBe(
      toText(LOCAL_ITEMS.vet_rate_pain_maps),
    );
  });

  it("a cloud backup of the old copies, using the newer packet saved with them", async () => {
    const result = await backupApi.restoreBackup({
      exportDate: "2026-06-01T00:00:00.000Z",
      version: "1.0.0",
      storageType: "IndexedDB",
      data: {
        vet_rate_migration_timestamp: "2026-01-01T00:00:00.000Z",
        vet_rate_saved_claims: '[{"id":"old","conditionName":"First"}]',
        vetrate_gemini_key: "PRIVATE-api-key",
        vetrate_complete_packet: {
          lastUpdated: "2026-05-30T00:00:00.000Z",
          claims: [
            { id: "old", conditionName: "First" },
            { id: "new", conditionName: "Second" },
          ],
          veteranProfile: {},
        },
      },
    });
    expect(result.success).toBe(true);
    expect(
      JSON.parse(localStorage.getItem("vet_rate_saved_claims")),
    ).toHaveLength(2);
    expect(localStorage.getItem("vetrate_gemini_key")).toBeNull();
  });

  it("refuses a file from a different major version and other files", async () => {
    for (const bad of [
      null,
      [],
      { hello: 1 },
      { schemaVersion: "2.0.0", data: {} },
      { schemaVersion: "1.0.0", data: [] },
      { schemaVersion: 1, data: {} },
    ]) {
      expect((await backupApi.restoreBackup(bad)).success).toBe(false);
    }
  });
});

describe("restore point", () => {
  it("is made first, and rolls back both stores exactly", async () => {
    seedLocalItems({
      vet_rate_saved_claims: [{ id: "mine" }],
      vet_rate_statements: "{unreadable",
    });
    const mine = {
      documents: [{ id: "doc_9" }],
      document_index: [{ id: "doc_9" }],
      knowledge_base: [],
    };
    await seedStores(idb, mine);
    const before = currentItems(Object.keys(LOCAL_TEXT));

    await backupApi.restoreBackup(
      { ...OLD_FILE, data: LOCAL_TEXT, stores: STORES },
      { merge: false },
    );
    expect(storedRecords(idb)).toEqual(STORES);

    const undone = await backupApi.restoreFromRestorePoint();
    expect(undone.success).toBe(true);
    expect(currentItems(Object.keys(LOCAL_TEXT))).toEqual(before);
    expect(storedRecords(idb)).toEqual(mine);
  });

  it("stops the import when the restore point cannot be saved", async () => {
    idb.control.quotaFull = true;
    const result = await backupApi.restoreBackup(OLD_FILE);
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/nothing was changed/i);
    expect(localStorage.getItem("vet_rate_saved_claims")).toBeNull();
  });

  it("says so when the save is refused, instead of reporting it as made", async () => {
    idb.control.quotaFull = true;
    expect(await backupApi.createRestorePoint()).toBe(false);
  });

  it("puts everything back when the device fills up part way", async () => {
    localStorage.setItem("vet_rate_saved_claims", '[{"id":"mine"}]');
    await seedStores(idb, { ...STORES, documents: [], document_index: [] });
    const realSetItem = localStorage.setItem;
    const setItem = vi
      .spyOn(localStorage, "setItem")
      .mockImplementation((key, value) => {
        if (key === "vet_rate_veteran_profile") {
          throw new DOMException("full", "QuotaExceededError");
        }
        realSetItem(key, value);
      });
    const result = await backupApi.restoreBackup({
      ...OLD_FILE,
      stores: STORES,
    });
    setItem.mockRestore();

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/left as it was/);
    expect(localStorage.getItem("vet_rate_saved_claims")).toBe(
      '[{"id":"mine"}]',
    );
    expect(storedRecords(idb).documents).toEqual([]);
  });

  it("does not claim success when a write is silently dropped", async () => {
    const setItem = vi
      .spyOn(localStorage, "setItem")
      .mockImplementation(() => {});
    const result = await backupApi.restoreBackup(OLD_FILE);
    setItem.mockRestore();
    expect(result.success).toBe(false);
  });
});

describe("older copies in IndexedDB", () => {
  beforeEach(async () => {
    localStorage.setItem("vet_rate_saved_claims", '[{"id":"live"}]');
    await storage.setItem(
      "vet_rate_saved_claims",
      '[{"id":"live"},{"id":"only-in-copy"}]',
    );
    await storage.setItem("vet_rate_pain_maps", '[{"id":"lost-map"}]');
    await storage.setItem("vet_rate_saved_forms", "[]");
  });

  it("travel separately, so the backup's own data is what the app shows", async () => {
    const backup = await backupApi.createFullBackup();
    expect(backup.data.vet_rate_saved_claims).toBe('[{"id":"live"}]');
    expect(Object.keys(backup.olderCopies).sort()).toEqual([
      "vet_rate_pain_maps",
      "vet_rate_saved_claims",
    ]);
    expect(backupApi.olderCopyLabels(backup).sort()).toEqual([
      "Pain maps",
      "Saved claims",
    ]);
  });

  it("are mentioned but not used unless asked for", async () => {
    const file = sameFile(await backupApi.createFullBackup());
    await wipeDevice(idb);
    const quiet = await backupApi.restoreBackup(file);
    expect(quiet.message).toMatch(/Pain maps \(an older copy/);
    expect(localStorage.getItem("vet_rate_pain_maps")).toBeNull();

    const asked = await backupApi.restoreBackup(file, {
      withOlderCopies: true,
    });
    expect(asked.success).toBe(true);
    expect(
      JSON.parse(localStorage.getItem("vet_rate_saved_claims")),
    ).toHaveLength(2);
    expect(localStorage.getItem("vet_rate_pain_maps")).toBe(
      '[{"id":"lost-map"}]',
    );
  });
});
