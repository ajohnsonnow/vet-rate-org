import {
  clear as idbClear,
  createStore,
  del as idbDel,
  get as idbGet,
  keys as idbKeys,
  set as idbSet,
} from "idb-keyval";
import { dbNameForSilo, siloDbName } from "./siloDb";

const KEYVAL_DB_NAME = "keyval-store";
const KEYVAL_STORE_NAME = "keyval";

export const MIGRATED_MARKER_KEY = "vet_rate_migrated_to_indexeddb";

let activeStore = null;

// "keyval-store"/"keyval" is idb-keyval's own default store. With no registry,
// and for the legacy veteran, the library is called with no store argument at
// all, so those paths run exactly as they did before silos existed.
function storeArgs() {
  const name = siloDbName(KEYVAL_DB_NAME);
  if (name === KEYVAL_DB_NAME) return [];
  activeStore ??= createStore(name, KEYVAL_STORE_NAME);
  return [activeStore];
}

export async function get(key) {
  return idbGet(key, ...storeArgs());
}

export async function set(key, value) {
  return idbSet(key, value, ...storeArgs());
}

export async function del(key) {
  return idbDel(key, ...storeArgs());
}

export async function keys() {
  return idbKeys(...storeArgs());
}

export async function clear() {
  return idbClear(...storeArgs());
}

/**
 * The fields per-veteran encryption binds a sealed keyval value to (brief B
 * section 3.2: veteran, database, store and record key), in the shape
 * snapshotContext gives for the snapshot record.
 */
export function keyvalContext(silo, key) {
  return {
    siloId: silo.id,
    dbBase: KEYVAL_DB_NAME,
    store: KEYVAL_STORE_NAME,
    key,
  };
}

/**
 * Marks a veteran's keyval store as already migrated (spec SPEC-DEFECT-1).
 * Without the marker the boot migration in storage.js would copy the whole of
 * localStorage, registry and keystore material included, into that store.
 *
 * The value goes through `codec.seal`, the same `{seal, open}` pair the
 * snapshot uses, so every record the switch engine writes into a veteran's
 * databases passes one hook. The pair is the identity until per-veteran
 * encryption supplies a real one.
 *
 * Uses its own short-lived connection, with the schema idb-keyval creates, so
 * no handle to another veteran's database stays open in this page.
 */
export async function markSiloMigrated(silo, codec) {
  const value = await codec.seal(
    "true",
    keyvalContext(silo, MIGRATED_MARKER_KEY),
  );
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbNameForSilo(KEYVAL_DB_NAME, silo));
    request.onupgradeneeded = () => {
      request.result.createObjectStore(KEYVAL_STORE_NAME);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction(KEYVAL_STORE_NAME, "readwrite");
        tx.objectStore(KEYVAL_STORE_NAME).put(value, MIGRATED_MARKER_KEY);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      } catch (error) {
        db.close();
        reject(error);
      }
    };
  });
}
