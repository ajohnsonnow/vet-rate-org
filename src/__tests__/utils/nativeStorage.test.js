import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// nativeStorage captures when it is evaluated, so each case installs its
// storage first and then imports a fresh copy.
async function load() {
  vi.resetModules();
  return import("../../utils/nativeStorage");
}

function setGlobal(name, value) {
  Object.defineProperty(globalThis, name, {
    value,
    writable: true,
    configurable: true,
  });
}

function makeStandIn(data = new Map()) {
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(String(key), String(value)),
    removeItem: (key) => data.delete(key),
    clear: () => data.clear(),
    key: (index) => Array.from(data.keys())[index] ?? null,
    get length() {
      return data.size;
    },
  };
}

let originalLocal;
let originalSession;

beforeEach(() => {
  originalLocal = globalThis.localStorage;
  originalSession = globalThis.sessionStorage;
});

afterEach(() => {
  setGlobal("localStorage", originalLocal);
  setGlobal("sessionStorage", originalSession);
});

describe("nativeStorage on a plain-object stand-in", () => {
  it("reads, writes, removes, lists and clears through the captured methods", async () => {
    const data = new Map([["kept", "1"]]);
    setGlobal("localStorage", makeStandIn(data));
    const { nativeLocal } = await load();

    nativeLocal.setItem("added", "2");
    expect(nativeLocal.getItem("added")).toBe("2");
    expect(nativeLocal.getItem("missing")).toBeNull();
    expect(nativeLocal.keys()).toEqual(["kept", "added"]);

    nativeLocal.removeItem("kept");
    expect([...data]).toEqual([["added", "2"]]);

    nativeLocal.clear();
    expect(data.size).toBe(0);
    expect(nativeLocal.owner).toBe(globalThis.localStorage);
    expect(nativeLocal.storage).toBe(globalThis.localStorage);
  });

  it("keeps using the original methods after something replaces them", async () => {
    const data = new Map();
    setGlobal("localStorage", makeStandIn(data));
    const { nativeLocal } = await load();

    const wrapper = vi.fn();
    localStorage.setItem = wrapper;
    localStorage.removeItem = wrapper;
    nativeLocal.setItem("written", "natively");
    nativeLocal.removeItem("written");

    expect(wrapper).not.toHaveBeenCalled();
    expect(data.size).toBe(0);
    expect(nativeLocal.methods.setItem).not.toBe(wrapper);
  });

  it("skips an index the storage reports no key for", async () => {
    const standIn = makeStandIn(new Map([["a", "1"]]));
    Object.defineProperty(standIn, "length", { get: () => 2 });
    setGlobal("localStorage", standIn);
    const { nativeLocal } = await load();
    expect(nativeLocal.keys()).toEqual(["a"]);
  });

  it("captures sessionStorage separately", async () => {
    const local = new Map();
    const session = new Map();
    setGlobal("localStorage", makeStandIn(local));
    setGlobal("sessionStorage", makeStandIn(session));
    const { nativeLocal, nativeSession } = await load();

    nativeSession.setItem("marker", "s");
    nativeLocal.setItem("marker", "l");

    expect(session.get("marker")).toBe("s");
    expect(local.get("marker")).toBe("l");
  });
});

describe("nativeStorage on a real Storage object", () => {
  // jsdom's sessionStorage is a genuine Storage: its methods are on the
  // prototype, which is where autoBackup.js replaces setItem.
  it("captures from the prototype and is unaffected by a later patch there", async () => {
    const real = originalSession;
    real.clear();
    setGlobal("localStorage", real);
    const proto = Object.getPrototypeOf(real);
    const saved = Object.getOwnPropertyDescriptor(proto, "setItem");
    const { nativeLocal } = await load();

    expect(nativeLocal.owner).toBe(proto);
    const wrapper = vi.fn();
    Object.defineProperty(proto, "setItem", { ...saved, value: wrapper });
    try {
      nativeLocal.setItem("written", "natively");
      expect(wrapper).not.toHaveBeenCalled();
      expect(nativeLocal.getItem("written")).toBe("natively");
      expect(nativeLocal.keys()).toEqual(["written"]);
    } finally {
      Object.defineProperty(proto, "setItem", saved);
      real.clear();
    }
  });
});

describe("nativeStorage when storage is not available", () => {
  it("is null when there is no storage object", async () => {
    setGlobal("localStorage", undefined);
    setGlobal("sessionStorage", undefined);
    const { nativeLocal, nativeSession } = await load();
    expect(nativeLocal).toBeNull();
    expect(nativeSession).toBeNull();
  });

  it("is null, and evaluating the module does not throw, when the browser blocks storage", async () => {
    Object.defineProperty(globalThis, "localStorage", {
      get() {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
      configurable: true,
    });
    const { nativeLocal } = await load();
    expect(nativeLocal).toBeNull();
  });

  it("is null for an object that does not have the Storage methods", async () => {
    setGlobal("localStorage", {});
    const { nativeLocal } = await load();
    expect(nativeLocal).toBeNull();
  });
});
