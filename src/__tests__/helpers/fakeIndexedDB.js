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

function makeStore(records, tx, control) {
  const writes = () => control.stallWrites;
  const reads = () => false;
  return {
    transaction: tx,
    get: (key) =>
      makeRequest(() => structuredClone(records.get(key)), tx, reads, control),
    getAllKeys: () =>
      makeRequest(() => [...records.keys()], tx, reads, control),
    getAll: () =>
      makeRequest(
        () => [...records.values()].map((v) => structuredClone(v)),
        tx,
        reads,
        control,
      ),
    put: (value, key) =>
      makeRequest(
        () => {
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
    delete: (key) =>
      makeRequest(() => records.delete(key) && undefined, tx, writes, control),
    clear: () => makeRequest(() => records.clear(), tx, writes, control),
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
      const tx = { pending: 0 };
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
        if (isNew) request.onupgradeneeded?.({ target: request });
        request.onsuccess?.();
      });
      return request;
    },
  };

  return {
    indexedDB,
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
