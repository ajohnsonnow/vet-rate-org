// Leaf module with no imports. src/vsoPreboot.js imports it before anything
// else, so the methods captured here are the browser's own. autoBackup.js later
// replaces Storage.prototype.setItem, and the veteran swap and the write guard
// (siloSwitch.js) must never run through that wrapper: a swap would schedule
// backups, and a guard built on top of it could be unpatched from underneath.

function capture(readStorage) {
  try {
    const storage = readStorage();
    const proto = Object.getPrototypeOf(storage);
    // A plain-object stand-in carries its methods itself; a real Storage keeps
    // them on its prototype, which is also the only place they can be replaced
    // in every browser (see getStoragePatchTarget in autoBackup.js).
    const owner = proto === Object.prototype ? storage : proto;
    const { getItem, setItem, removeItem, clear, key } = owner;
    const methods = [getItem, setItem, removeItem, clear, key];
    if (methods.some((method) => typeof method !== "function")) return null;

    return Object.freeze({
      storage,
      owner,
      methods: Object.freeze({ setItem, removeItem }),
      getItem: (name) => getItem.call(storage, name),
      setItem: (name, value) => {
        setItem.call(storage, name, value);
      },
      removeItem: (name) => {
        removeItem.call(storage, name);
      },
      clear: () => {
        clear.call(storage);
      },
      keys: () => {
        const names = [];
        for (let index = 0; index < storage.length; index += 1) {
          const name = key.call(storage, index);
          if (name !== null) names.push(name);
        }
        return names;
      },
    });
  } catch {
    // Storage blocked by the browser, or no storage at all (a non-browser
    // loader). Nothing here may throw: this module is evaluated ahead of the
    // panic key, so a throw would stop the boot graph before it installs.
    return null;
  }
}

export const nativeLocal = capture(() => globalThis.localStorage);
export const nativeSession = capture(() => globalThis.sessionStorage);
