/**
 * A stand-in browser profile for the veteran switch engine's unit tests.
 *
 * `createSiloDevice()` is one device: localStorage, IndexedDB, Web Locks and
 * BroadcastChannel that outlive any page. `device.openPage()` is one page
 * load: it installs fresh storage objects over the same data and imports fresh
 * copies of the modules, because nativeStorage.js and siloDb.js both capture
 * state when they are evaluated. `device.reloadPage(page)` kills the old page
 * the way a browser does on unload (its locks are released, its listeners are
 * gone, its code can no longer touch storage) and opens the next one with the
 * same sessionStorage.
 *
 * `page.fault` may be set to `(op, key, area) => void`, where area is "local"
 * or "session"; throwing from it makes that one storage call fail, which is
 * how a crash between two writes is staged. `page.readFault` does the same
 * for getItem.
 */
import { vi } from "vitest";
import { createFakeIndexedDB } from "./fakeIndexedDB";
import { createFakeLocks } from "./fakeWebLocks";

function makeStorage(data, page, area) {
  const write = (op, key, apply) => {
    if (!page.alive) return;
    page.fault?.(op, key, area);
    apply();
    if (area === "local") page.writes.push([op, key, data.get(key) ?? null]);
  };
  return {
    getItem: (key) => {
      page.readFault?.(key, area);
      if (area === "local") page.reads.push(key);
      return data.has(key) ? data.get(key) : null;
    },
    setItem: (key, value) =>
      write("setItem", String(key), () => data.set(String(key), String(value))),
    removeItem: (key) =>
      write("removeItem", String(key), () => data.delete(String(key))),
    clear: () => write("clear", null, () => data.clear()),
    key: (index) => Array.from(data.keys())[index] ?? null,
    get length() {
      return data.size;
    },
  };
}

function createChannelBus() {
  const instances = new Set();
  const posted = [];

  class FakeBroadcastChannel {
    constructor(name) {
      this.name = name;
      this.listeners = new Set();
      instances.add(this);
    }

    addEventListener(type, listener) {
      if (type === "message") this.listeners.add(listener);
    }

    postMessage(data) {
      posted.push({ name: this.name, data });
      for (const other of instances) {
        if (other !== this && other.name === this.name) other.receive(data);
      }
    }

    receive(data) {
      queueMicrotask(() => {
        for (const listener of this.listeners) listener({ data });
      });
    }

    close() {
      instances.delete(this);
    }
  }

  return {
    FakeBroadcastChannel,
    posted,
    // A message arriving from a tab this test does not model.
    deliver(name, data) {
      for (const instance of instances) {
        if (instance.name === name) instance.receive(data);
      }
    },
    closeAll() {
      instances.clear();
    },
  };
}

function setGlobal(name, value) {
  Object.defineProperty(globalThis, name, {
    value,
    writable: true,
    configurable: true,
  });
}

function captureOriginals() {
  return {
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
    BroadcastChannel: globalThis.BroadcastChannel,
    addEventListener: window.addEventListener,
  };
}

function restoreOriginals(original) {
  window.addEventListener = original.addEventListener;
  setGlobal("localStorage", original.localStorage);
  setGlobal("sessionStorage", original.sessionStorage);
  setGlobal("BroadcastChannel", original.BroadcastChannel);
  delete window.indexedDB;
  delete navigator.locks;
  document.body.replaceChildren();
}

// Points every global a page reads at this page's own objects.
function installPage(page, device, { webLocks, storage }) {
  const { disk, idb, locks, bus, original } = device;
  document.body.replaceChildren();
  bus.closeAll();
  setGlobal(
    "localStorage",
    storage ? makeStorage(disk, page, "local") : undefined,
  );
  setGlobal(
    "sessionStorage",
    storage ? makeStorage(page.session, page, "session") : undefined,
  );
  setGlobal("BroadcastChannel", bus.FakeBroadcastChannel);
  window.indexedDB = idb.indexedDB;
  Object.defineProperty(navigator, "locks", {
    value: webLocks ? locks.manager(page.id) : undefined,
    configurable: true,
  });
  window.addEventListener = (type, listener, options) => {
    page.listeners.push([type, listener, options]);
    original.addEventListener.call(window, type, listener, options);
  };
}

async function loadPageModules(page) {
  vi.resetModules();
  page.engine = await import("../../utils/siloSwitch");
  page.siloDb = await import("../../utils/siloDb");
  page.registry = await import("../../utils/vsoRegistry");
  page.autoBackup = await import("../../utils/autoBackup");

  // What vsoPreboot.js does on every page load.
  page.boot = (options = {}) => {
    page.engine.installWriteGuard();
    page.engine.watchOtherTabs({ reload: page.reload });
    return page.engine.bootSilo({ reload: page.reload, ...options });
  };
  // A switch ends by holding the lock until the page unloads; the fake clock
  // stands in for the unload.
  page.switchTo = async (toId, options = {}) => {
    const settled = page.engine
      .switchSilo(toId, { reload: page.reload, ...options })
      .then(
        (value) => ({ value }),
        (error) => ({ error }),
      );
    await vi.advanceTimersByTimeAsync(page.engine.UNLOAD_GRACE_MS);
    const outcome = await settled;
    if (outcome.error) throw outcome.error;
    return outcome.value;
  };
}

function killPage(page, locks) {
  if (!page?.alive) return;
  page.alive = false;
  for (const [type, listener, options] of page.listeners) {
    window.removeEventListener(type, listener, options);
  }
  locks.releaseOwner(page.id);
}

export function createSiloDevice() {
  const device = {
    disk: new Map(),
    idb: createFakeIndexedDB(),
    locks: createFakeLocks(),
    bus: createChannelBus(),
    original: captureOriginals(),
  };
  let pageCount = 0;
  let current = null;

  async function openPage({
    session = new Map(),
    webLocks = true,
    storage = true,
  } = {}) {
    killPage(current, device.locks);
    pageCount += 1;
    const page = {
      id: pageCount,
      alive: true,
      session,
      fault: null,
      readFault: null,
      reads: [],
      writes: [],
      listeners: [],
      reload: vi.fn(),
    };
    current = page;
    installPage(page, device, { webLocks, storage });
    await loadPageModules(page);
    return page;
  }

  return {
    disk: device.disk,
    idb: device.idb,
    locks: device.locks,
    bus: device.bus,
    openPage,
    reloadPage: (page, options = {}) =>
      openPage({ session: page.session, ...options }),
    dispose() {
      killPage(current, device.locks);
      device.bus.closeAll();
      restoreOriginals(device.original);
    },
  };
}
