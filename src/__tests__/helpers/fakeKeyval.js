/**
 * idb-keyval over whatever window.indexedDB holds right now. The real package
 * keeps its first connection for the life of the test process, so a fresh
 * fakeIndexedDB per test would never be used.
 */
function run(mode, action, name = "keyval-store") {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(name);
    request.onupgradeneeded = () => request.result.createObjectStore("keyval");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const tx = request.result.transaction("keyval", mode);
      const inner = action(tx.objectStore("keyval"));
      tx.oncomplete = () => resolve(inner.result);
      tx.onabort = () => reject(tx.error);
    };
  });
}

export const createStore = (name) => name;
export const get = (key, name) => run("readonly", (s) => s.get(key), name);
export const set = (key, value, name) =>
  run("readwrite", (s) => s.put(value, key), name);
export const del = (key, name) => run("readwrite", (s) => s.delete(key), name);
export const keys = (name) => run("readonly", (s) => s.getAllKeys(), name);
export const clear = (name) => run("readwrite", (s) => s.clear(), name);
