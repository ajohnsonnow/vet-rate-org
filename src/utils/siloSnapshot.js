import { dbNameForSilo } from "./siloDb";

const SNAPSHOT_DB_NAME = "VetRate_SiloSnapshot";
const SNAPSHOT_DB_VERSION = 1;
const SNAPSHOT_STORE = "snapshot";

/**
 * The fields per-veteran encryption binds a sealed snapshot to (brief B
 * section 3.2: veteran, database, store and record key). Passed to the seal
 * and open functions; unused while they are the identity.
 */
export function snapshotContext(silo) {
  return {
    siloId: silo.id,
    dbBase: SNAPSHOT_DB_NAME,
    store: SNAPSHOT_STORE,
    key: silo.id,
  };
}

function openSnapshotDb(silo) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(
      dbNameForSilo(SNAPSHOT_DB_NAME, silo),
      SNAPSHOT_DB_VERSION,
    );
    request.onupgradeneeded = () => {
      request.result.createObjectStore(SNAPSHOT_STORE, { keyPath: "id" });
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

// One short-lived connection per call: the page holds no open handle to a
// veteran's snapshot between a park and the reload that follows it.
async function withSnapshotStore(silo, mode, run) {
  const db = await openSnapshotDb(silo);
  try {
    return await new Promise((resolve, reject) => {
      // "strict" asks the browser to flush before reporting success. The
      // switch removes the live keys as soon as this write is confirmed, so a
      // power loss must not be able to keep the removal and lose the snapshot.
      const tx = db.transaction(SNAPSHOT_STORE, mode, { durability: "strict" });
      const request = run(tx.objectStore(SNAPSHOT_STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/**
 * Overwrites the veteran's single parked-storage record. `generation` is the
 * number of the park that wrote it (siloSwitch.js, "Park generations"); it is
 * stored beside the sealed value, in the clear, so it can be read without
 * opening the value.
 */
export async function writeSnapshot(silo, sealed, generation) {
  await withSnapshotStore(silo, "readwrite", (store) =>
    store.put({ id: silo.id, sealed, generation }),
  );
}

/**
 * Resolves `{sealed, generation}`, or undefined when the veteran was never
 * parked. A record written before parks were numbered reads as generation 0.
 */
export async function readSnapshot(silo) {
  const record = await withSnapshotStore(silo, "readonly", (store) =>
    store.get(silo.id),
  );
  if (record === undefined) return undefined;
  return {
    sealed: record.sealed,
    generation: Number.isSafeInteger(record.generation) ? record.generation : 0,
  };
}
