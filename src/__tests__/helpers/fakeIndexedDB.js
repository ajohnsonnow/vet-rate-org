/**
 * Minimal in-memory IndexedDB for fault-injection tests: real keyed storage
 * (put/get/getAll per object store, transactions that fire oncomplete once
 * their requests settle), plus switches that reproduce the two ways a real
 * browser leaves a caller waiting forever - a write transaction that never
 * completes, and an open that is blocked and never settles.
 *
 * Stores take both key styles: put(value) keys on value.id (an "id" keyPath),
 * put(value, key) keys out of line, which is what idb-keyval uses.
 *
 * control.onConnection, if set, is handed each new connection before the
 * caller sees it, so a test can watch or replace one of its methods.
 */

// A full device: the write request itself succeeds, then the commit fails and
// the transaction aborts with QuotaExceededError, the way a browser reports it.
function finishTransaction(tx, control) {
  if (tx.wrote && control.quotaFull) {
    tx.error = new DOMException(
      "The quota has been exceeded.",
      "QuotaExceededError",
    );
    for (const [records, before] of tx.before) {
      records.clear();
      for (const [key, value] of before) records.set(key, value);
    }
    tx.onabort?.();
    return;
  }
  tx.oncomplete?.();
}

function makeRequest(run, tx, stalls, control) {
  const request = {};
  tx.pending++;
  queueMicrotask(() => {
    if (stalls()) return;
    request.result = run();
    request.onsuccess?.();
    tx.pending--;
    if (tx.pending === 0) queueMicrotask(() => finishTransaction(tx, control));
  });
  return request;
}

// An aborted transaction leaves every store as it was.
function rememberBefore(tx, records) {
  if (!tx.before.has(records)) tx.before.set(records, [...records]);
}

function makeStore(records, tx, control) {
  const writes = () => control.stallWrites;
  const reads = () => false;
  return {
    transaction: tx,
    get: (key) =>
      makeRequest(() => structuredClone(records.get(key)), tx, reads, control),
    getAllKeys: () =>
      makeRequest(() => [...records.keys()], tx, reads, control),
    // A range up to Infinity means numbered records only: in IndexedDB every
    // number sorts before every string.
    getAll: (range) =>
      makeRequest(
        () =>
          [...records]
            .filter(([key]) => range?.upper !== Infinity || key <= Infinity)
            .map(([, value]) => structuredClone(value)),
        tx,
        reads,
        control,
      ),
    put: (value, key) =>
      makeRequest(
        () => {
          rememberBefore(tx, records);
          tx.wrote = true;
          const recordKey = key ?? value.id;
          if (!control.quotaFull) {
            records.set(recordKey, structuredClone(value));
          }
          return recordKey;
        },
        tx,
        writes,
        control,
      ),
    add: (value) =>
      makeRequest(
        () => {
          rememberBefore(tx, records);
          tx.wrote = true;
          const numbers = [...records.keys()].filter(Number.isInteger);
          const id = value.id ?? Math.max(0, ...numbers) + 1;
          if (!control.quotaFull) {
            records.set(id, structuredClone({ ...value, id }));
          }
          return id;
        },
        tx,
        writes,
        control,
      ),
    delete: (key) =>
      makeRequest(
        () => {
          rememberBefore(tx, records);
          records.delete(key);
        },
        tx,
        writes,
        control,
      ),
    clear: () =>
      makeRequest(
        () => {
          rememberBefore(tx, records);
          records.clear();
        },
        tx,
        writes,
        control,
      ),
  };
}

function makeConnection(name, stores, control) {
  return {
    objectStoreNames: { contains: (name) => stores.has(name) },
    createObjectStore: (name) => {
      stores.set(name, new Map());
      return { createIndex: () => {} };
    },
    transaction: (names) => {
      const tx = { pending: 0, before: new Map() };
      const inScope = Array.isArray(names) ? names : [names];
      tx.objectStore = (name) => {
        if (!inScope.includes(name)) throw new Error("store not in scope");
        return makeStore(stores.get(name), tx, control);
      };
      return tx;
    },
    close: () => {
      control.closed.push(name);
    },
  };
}

export function createFakeIndexedDB() {
  const databases = new Map();
  const control = {
    stallWrites: false,
    blockOpen: false,
    quotaFull: false,
    failOpen: false,
    onConnection: null,
    opened: [],
    closed: [],
  };

  const indexedDB = {
    open: (name) => {
      const request = {};
      queueMicrotask(() => {
        if (control.blockOpen) {
          request.onblocked?.();
          return;
        }
        if (control.failOpen) {
          request.error = new DOMException("The open failed.", "UnknownError");
          request.onerror?.();
          return;
        }
        control.opened.push(name);
        const isNew = !databases.has(name);
        if (isNew) databases.set(name, new Map());
        request.result = makeConnection(name, databases.get(name), control);
        control.onConnection?.(request.result, name);
        if (isNew) {
          let aborted = false;
          request.transaction = { abort: () => (aborted = true) };
          request.onupgradeneeded?.({ target: request });
          if (aborted) {
            databases.delete(name);
            request.error = new DOMException("Aborted.", "AbortError");
            request.onerror?.({ preventDefault() {} });
            return;
          }
        }
        request.onsuccess?.();
      });
      return request;
    },
    databases: async () => [...databases.keys()].map((name) => ({ name })),
    deleteDatabase: (name) => {
      const request = {};
      queueMicrotask(() => {
        databases.delete(name);
        request.onsuccess?.();
      });
      return request;
    },
  };

  return {
    indexedDB,
    IDBKeyRange: { upperBound: (upper) => ({ upper }) },
    seed: (database, store, rows) => {
      if (!databases.has(database)) databases.set(database, new Map());
      databases
        .get(database)
        .set(store, new Map(rows.map((row) => [row.id, structuredClone(row)])));
    },
    control,
    records: (database, store) => [
      ...(databases.get(database)?.get(store)?.values() ?? []),
    ],
    entries: (database, store) => [
      ...(databases.get(database)?.get(store)?.entries() ?? []),
    ],
    names: () => [...databases.keys()],
    stores: (database) => [...(databases.get(database)?.keys() ?? [])],
  };
}
