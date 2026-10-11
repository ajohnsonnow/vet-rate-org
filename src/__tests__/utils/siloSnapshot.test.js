import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDB";
import {
  readSnapshot,
  snapshotContext,
  writeSnapshot,
} from "../../utils/siloSnapshot";

const LEGACY = { id: "aaaaaaaaaaaa", legacy: true };
const OTHER = { id: "bbbbbbbbbbbb", legacy: false };
const LEGACY_DB = "VetRate_SiloSnapshot";
const OTHER_DB = `VetRate_SiloSnapshot__s_${OTHER.id}`;
const PAYLOAD = { v: 1, entries: [["vet_rate_veteran_profile", "{}"]] };

let fake;

beforeEach(() => {
  fake = createFakeIndexedDB();
  window.indexedDB = fake.indexedDB;
});

afterEach(() => {
  delete window.indexedDB;
});

describe("siloSnapshot", () => {
  it("keeps the legacy veteran's snapshot under the unsuffixed name and others under their own", async () => {
    await writeSnapshot(LEGACY, PAYLOAD, 3);
    await writeSnapshot(OTHER, { v: 1, entries: [] }, 4);

    expect(fake.names().sort()).toEqual([LEGACY_DB, OTHER_DB].sort());
    expect(fake.records(LEGACY_DB, "snapshot")).toEqual([
      { id: LEGACY.id, sealed: PAYLOAD, generation: 3 },
    ]);
    expect(fake.records(OTHER_DB, "snapshot")).toEqual([
      { id: OTHER.id, sealed: { v: 1, entries: [] }, generation: 4 },
    ]);
  });

  it("reads back what was written, per veteran", async () => {
    await writeSnapshot(LEGACY, PAYLOAD, 1);
    await writeSnapshot(OTHER, { v: 1, entries: [["k", "other"]] }, 2);

    expect(await readSnapshot(LEGACY)).toEqual({
      sealed: PAYLOAD,
      generation: 1,
    });
    expect(await readSnapshot(OTHER)).toEqual({
      sealed: { v: 1, entries: [["k", "other"]] },
      generation: 2,
    });
  });

  it("reads a record written before parks were numbered as generation 0", async () => {
    await writeSnapshot(LEGACY, PAYLOAD);
    delete fake.records(LEGACY_DB, "snapshot")[0].generation;
    await writeSnapshot(OTHER, PAYLOAD, "7");

    expect(await readSnapshot(LEGACY)).toEqual({
      sealed: PAYLOAD,
      generation: 0,
    });
    expect((await readSnapshot(OTHER)).generation).toBe(0);
  });

  it("resolves undefined for a veteran that was never parked", async () => {
    expect(await readSnapshot(OTHER)).toBeUndefined();
  });

  it("holds one record, overwritten by each park", async () => {
    await writeSnapshot(LEGACY, PAYLOAD, 1);
    await writeSnapshot(LEGACY, { v: 1, entries: [["k", "newer"]] }, 2);

    expect(fake.records(LEGACY_DB, "snapshot")).toHaveLength(1);
    expect(await readSnapshot(LEGACY)).toEqual({
      sealed: { v: 1, entries: [["k", "newer"]] },
      generation: 2,
    });
  });

  it("stores whatever the seal produced, binary included", async () => {
    const sealed = { iv: new Uint8Array([1, 2, 3]), ct: new ArrayBuffer(4) };
    await writeSnapshot(OTHER, sealed, 1);
    const { sealed: back } = await readSnapshot(OTHER);
    expect(Array.from(back.iv)).toEqual([1, 2, 3]);
    expect(back.ct.byteLength).toBe(4);
  });

  it("closes its connection after every call", async () => {
    await writeSnapshot(LEGACY, PAYLOAD);
    await readSnapshot(LEGACY);
    await readSnapshot(OTHER);
    expect(fake.control.closed).toEqual(fake.control.opened);
    expect(fake.control.opened).toHaveLength(3);
  });
});

describe("siloSnapshot: connections and failures", () => {
  it("creates the store keyed by veteran id, and asks for a flushed write", async () => {
    const seen = { stores: [], transactions: [] };
    fake.control.onConnection = (connection) => {
      const { createObjectStore, transaction } = connection;
      connection.createObjectStore = (...args) => {
        seen.stores.push(args);
        return createObjectStore(...args);
      };
      connection.transaction = (...args) => {
        seen.transactions.push(args);
        return transaction(...args);
      };
    };

    await writeSnapshot(LEGACY, PAYLOAD);

    expect(seen.stores).toEqual([["snapshot", { keyPath: "id" }]]);
    expect(seen.transactions).toEqual([
      ["snapshot", "readwrite", { durability: "strict" }],
    ]);
  });

  it("rejects, and still closes, when the write is aborted", async () => {
    fake.control.quotaFull = true;
    await expect(writeSnapshot(LEGACY, PAYLOAD)).rejects.toMatchObject({
      name: "QuotaExceededError",
    });
    expect(fake.control.closed).toEqual(fake.control.opened);
  });

  it("rejects when the database cannot be opened", async () => {
    fake.control.failOpen = true;
    await expect(readSnapshot(LEGACY)).rejects.toMatchObject({
      name: "UnknownError",
    });
    await expect(writeSnapshot(LEGACY, PAYLOAD)).rejects.toBeDefined();
  });

  it("rejects, and still closes, when the transaction cannot be started", async () => {
    fake.control.onConnection = (connection) => {
      connection.transaction = () => {
        throw new DOMException("No such store.", "NotFoundError");
      };
    };
    await expect(readSnapshot(LEGACY)).rejects.toMatchObject({
      name: "NotFoundError",
    });
    expect(fake.control.closed).toEqual(fake.control.opened);
  });

  it("describes the record for the seal: veteran, database, store and key", () => {
    expect(snapshotContext(OTHER)).toEqual({
      siloId: OTHER.id,
      dbBase: "VetRate_SiloSnapshot",
      store: "snapshot",
      key: OTHER.id,
    });
  });
});
