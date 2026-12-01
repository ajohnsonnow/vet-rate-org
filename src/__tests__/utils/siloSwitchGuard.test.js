/**
 * Veteran switch engine: the write guard and what a tab does when another tab
 * switches (docs/VSO_SILOS_SPEC.md section 3.5).
 *
 * All veteran data here is invented.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSiloDevice } from "../helpers/siloTestPage";
import {
  A_DATA,
  A_FIELDS,
  B_FIELDS,
  DEVICE_DATA,
  NOTICE_SELECTOR,
  bootNext,
  deviceWithTwoVeterans,
  plant,
  plantJournal,
  veteranData,
} from "../helpers/siloScenario";
import {
  ACTIVE_SILO_KEY,
  SILO_SWITCH_JOURNAL_KEY,
  VSO_REGISTRY_KEY,
} from "../../utils/siloScope";

const PROFILE = "vet_rate_veteran_profile";
const NEW_PROFILE = '{"branch":"Marines","note":"written late"}';
const WIPE_KEYS = [
  "vetrate_data_wipe_broadcast",
  "vetrate_data_wipe_pending_broadcast",
];

let device;

beforeEach(() => {
  vi.useFakeTimers();
  device = createSiloDevice();
});

afterEach(() => {
  device.dispose();
  vi.useRealTimers();
});

const flush = () => vi.advanceTimersByTimeAsync(0);
const notices = () => document.querySelectorAll(NOTICE_SELECTOR);

function holdSwitchLockElsewhere() {
  let release;
  device.locks.manager("another tab").request(
    "vetrate_silo_switch",
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  return () => release();
}

async function bootedAsA() {
  const scenario = await deviceWithTwoVeterans(device);
  scenario.page.reload.mockClear();
  return scenario;
}

describe("the write guard with no veteran registry", () => {
  it("lets every write and removal through", async () => {
    const page = await device.openPage();
    expect(page.engine.installWriteGuard()).toBe(true);

    localStorage.setItem(PROFILE, NEW_PROFILE);
    localStorage.setItem("vet-rate-theme", "dark");
    expect(device.disk.get(PROFILE)).toBe(NEW_PROFILE);
    expect(device.disk.get("vet-rate-theme")).toBe("dark");

    localStorage.removeItem(PROFILE);
    expect(device.disk.has(PROFILE)).toBe(false);
    expect(notices()).toHaveLength(0);
  });

  it("is not switched on by a stray journal or active-veteran key", async () => {
    plant(device, {
      [SILO_SWITCH_JOURNAL_KEY]: JSON.stringify({ phase: "begin" }),
      [ACTIVE_SILO_KEY]: "ffffffffffff",
    });
    const page = await device.openPage();
    page.engine.installWriteGuard();

    localStorage.setItem(PROFILE, NEW_PROFILE);

    expect(device.disk.get(PROFILE)).toBe(NEW_PROFILE);
  });

  it("is installed once, however often it is asked for", async () => {
    const page = await device.openPage();
    page.engine.installWriteGuard();
    const { setItem, removeItem } = localStorage;

    expect(page.engine.installWriteGuard()).toBe(true);

    expect(localStorage.setItem).toBe(setItem);
    expect(localStorage.removeItem).toBe(removeItem);
  });

  it("turns non-string keys into strings the way storage itself does", async () => {
    const page = await device.openPage();
    page.engine.installWriteGuard();
    localStorage.setItem(42, "x");
    expect(device.disk.get("42")).toBe("x");
  });
});

describe("the write guard while a switch journal exists", () => {
  async function withJournal() {
    const scenario = await deviceWithTwoVeterans(device);
    plantJournal(device, {
      phase: "begin",
      from: scenario.a.id,
      to: scenario.b.id,
    });
    return scenario;
  }

  it("drops a veteran write and a veteran removal", async () => {
    await withJournal();

    expect(localStorage.setItem(PROFILE, NEW_PROFILE)).toBeUndefined();
    localStorage.setItem("vet_rate_future_x", "never seen before");
    localStorage.removeItem("vet_rate_my_ratings");
    localStorage.setItem(42, "x");

    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("lets device keys through", async () => {
    await withJournal();

    localStorage.setItem("vet-rate-theme", "light");
    localStorage.setItem("vet_rate_wrapped_key_vso_new", "wrapped");
    localStorage.removeItem("vetrate_language");

    expect(device.disk.get("vet-rate-theme")).toBe("light");
    expect(device.disk.get("vet_rate_wrapped_key_vso_new")).toBe("wrapped");
    expect(device.disk.has("vetrate_language")).toBe(false);
  });

  it.each(WIPE_KEYS)(
    "never drops the cross-tab wipe signal %s",
    async (key) => {
      const { page } = await withJournal();
      page.writes.length = 0;

      localStorage.setItem(key, "1700000000000");
      localStorage.removeItem(key);

      expect(page.writes).toEqual([
        ["setItem", key, "1700000000000"],
        ["removeItem", key, null],
      ]);
    },
  );

  it("never drops clear(): the full data wipe goes through", async () => {
    await withJournal();

    localStorage.clear();

    expect(device.disk.size).toBe(0);
  });

  it("only guards localStorage, not other storage that shares the method", async () => {
    const { page } = await withJournal();

    // The stand-in ignores `this`, so a call for another object reaching it
    // at all shows the guard passed it on instead of dropping it.
    localStorage.setItem.call(sessionStorage, PROFILE, NEW_PROFILE);

    expect(device.disk.get(PROFILE)).toBe(NEW_PROFILE);
    expect(page.session.has(PROFILE)).toBe(false);
  });

  it("stays in place under the auto-backup patch and after it is removed", async () => {
    const { page } = await withJournal();

    page.autoBackup.startAutoBackup();
    localStorage.setItem(PROFILE, NEW_PROFILE);
    expect(veteranData(device)).toEqual(A_DATA);

    page.autoBackup.stopAutoBackup();
    localStorage.setItem(PROFILE, NEW_PROFILE);
    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("tells the tab and reloads it, since the journal is not this tab's own", async () => {
    const { page } = await withJournal();

    localStorage.setItem(PROFILE, NEW_PROFILE);
    await flush();

    expect(notices()).toHaveLength(1);
    expect(notices()[0].textContent).toBe(page.engine.OTHER_TAB_NOTICE);
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it("passes the write on rather than throw if storage cannot be read", async () => {
    const { page } = await withJournal();
    page.readFault = () => {
      throw new Error("storage unavailable");
    };

    expect(() => localStorage.setItem(PROFILE, NEW_PROFILE)).not.toThrow();

    page.readFault = null;
    expect(device.disk.get(PROFILE)).toBe(NEW_PROFILE);
  });
});

describe("the write guard once another tab has made a different veteran active", () => {
  it("drops veteran writes from the tab that was left behind", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);

    localStorage.setItem("vet_rate_saved_claims", "[]");
    expect(device.disk.get("vet_rate_saved_claims")).toBe("[]");

    plant(device, { [ACTIVE_SILO_KEY]: b.id });
    localStorage.setItem(PROFILE, NEW_PROFILE);
    localStorage.removeItem("vet_rate_saved_claims");
    await flush();

    expect(device.disk.get(PROFILE)).toBe(A_DATA[PROFILE]);
    expect(device.disk.get("vet_rate_saved_claims")).toBe("[]");
    expect(notices()).toHaveLength(1);
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it("drops veteran writes from a page whose scope was unresolved when it loaded", async () => {
    await deviceWithTwoVeterans(device);
    plant(device, { [ACTIVE_SILO_KEY]: "ffffffffffff" });
    const page = await device.openPage();
    page.engine.installWriteGuard();
    page.engine.watchOtherTabs({ reload: page.reload });

    localStorage.setItem(PROFILE, NEW_PROFILE);

    expect(device.disk.get(PROFILE)).toBe(A_DATA[PROFILE]);
  });

  it("treats a page that loaded before VSO mode was turned on as the legacy veteran", async () => {
    plant(device, { ...DEVICE_DATA, ...A_DATA });
    const page = await device.openPage();
    await page.boot();
    await page.engine.createSilo(A_FIELDS);
    const b = await page.engine.createSilo(B_FIELDS);

    // Legacy veteran active: this page's unsuffixed names and live keys are
    // that veteran's, so its writes are still correct.
    localStorage.setItem(PROFILE, NEW_PROFILE);
    localStorage.removeItem("vetrate_ai_consent");
    expect(device.disk.get(PROFILE)).toBe(NEW_PROFILE);
    expect(device.disk.has("vetrate_ai_consent")).toBe(false);

    // Another veteran active: they would land in the wrong workspace.
    plant(device, { [ACTIVE_SILO_KEY]: b.id });
    localStorage.setItem(PROFILE, "late write");
    expect(device.disk.get(PROFILE)).toBe(NEW_PROFILE);
  });

  it("drops when the registry turned unreadable under a page that loaded without one", async () => {
    const page = await device.openPage();
    page.engine.installWriteGuard();
    page.engine.watchOtherTabs({ reload: page.reload });
    plant(device, { [VSO_REGISTRY_KEY]: "{not json" });

    localStorage.setItem(PROFILE, NEW_PROFILE);

    expect(device.disk.has(PROFILE)).toBe(false);
  });
});

describe("a tab that learns another tab is switching", () => {
  it("on the switch-begin broadcast: shows the notice, drops its writes and reloads at once", async () => {
    const { page } = await bootedAsA();
    page.session.set("vet_rate_va_raw_data", "session data for A");
    page.autoBackup.startAutoBackup();
    page.autoBackup.triggerBackup();
    // The other tab is still in the middle of its switch.
    holdSwitchLockElsewhere();
    await flush();

    device.bus.deliver("vetrate-silo", { type: "switch-begin" });
    await flush();

    expect(notices()).toHaveLength(1);
    expect(notices()[0].textContent).toBe(
      "Another tab is switching veterans. This tab will reload.",
    );
    expect(notices()[0].getAttribute("role")).toBe("alert");
    // The notice sits below the Quick Exit button's layer.
    expect(Number(notices()[0].style.zIndex)).toBeLessThan(9999);

    // It does not wait for the other tab: the sooner this page is gone, the
    // sooner the page lock it holds is free.
    expect(page.reload).toHaveBeenCalledTimes(1);
    // Its own sessionStorage goes too: after a lock, boot would keep it.
    expect(page.session.size).toBe(0);

    // Storage still looks like this tab's veteran, yet the write is dropped.
    localStorage.setItem(PROFILE, NEW_PROFILE);
    expect(veteranData(device)).toEqual(A_DATA);

    // The pending backup was stopped along with the patch.
    await vi.advanceTimersByTimeAsync(5000);
    expect(device.idb.names()).not.toContain("VetRateAutoBackup");
  });

  it("ignores other messages on the channel", async () => {
    const { page } = await bootedAsA();
    device.bus.deliver("vetrate-silo", { type: "something-else" });
    device.bus.deliver("vetrate-silo", null);
    await flush();
    expect(notices()).toHaveLength(0);
    expect(page.reload).not.toHaveBeenCalled();
  });
});

describe("a tab that sees another tab's switch in storage events", () => {
  it.each([
    [
      "the journal being written",
      (a, b) => ({
        key: SILO_SWITCH_JOURNAL_KEY,
        newValue: JSON.stringify({ phase: "begin", from: a.id, to: b.id }),
      }),
    ],
    [
      "the active veteran changing",
      (a, b) => ({ key: ACTIVE_SILO_KEY, oldValue: a.id, newValue: b.id }),
    ],
  ])("on a storage event for %s: the same", async (_label, makeEvent) => {
    const { page, a, b } = await bootedAsA();

    window.dispatchEvent(new StorageEvent("storage", makeEvent(a, b)));
    await flush();

    expect(notices()).toHaveLength(1);
    expect(page.reload).toHaveBeenCalledTimes(1);
    localStorage.setItem(PROFILE, NEW_PROFILE);
    expect(veteranData(device)).toEqual(A_DATA);
  });

  it.each([
    [
      "the journal being removed",
      { key: SILO_SWITCH_JOURNAL_KEY, newValue: null },
    ],
    ["an unrelated key", { key: PROFILE, newValue: "x" }],
    ["storage being cleared", { key: null, newValue: null }],
  ])("does nothing on a storage event for %s", async (_label, init) => {
    const { page } = await bootedAsA();

    window.dispatchEvent(new StorageEvent("storage", init));
    await flush();

    expect(notices()).toHaveLength(0);
    expect(page.reload).not.toHaveBeenCalled();
  });
});

describe("a tab told more than once, or missing a browser feature", () => {
  it("reacts once, however many signals arrive", async () => {
    const { page, a, b } = await bootedAsA();

    device.bus.deliver("vetrate-silo", { type: "switch-begin" });
    window.dispatchEvent(
      new StorageEvent("storage", { key: ACTIVE_SILO_KEY, newValue: b.id }),
    );
    device.bus.deliver("vetrate-silo", { type: "switch-begin" });
    localStorage.setItem(PROFILE, NEW_PROFILE);
    await flush();

    expect(notices()).toHaveLength(1);
    expect(page.reload).toHaveBeenCalledTimes(1);
    expect(a.id).not.toBe(b.id);
  });

  it("listens once, however often watching is started", async () => {
    const { page } = await bootedAsA();
    page.engine.watchOtherTabs({ reload: page.reload });
    page.engine.watchOtherTabs({ reload: page.reload });

    device.bus.deliver("vetrate-silo", { type: "switch-begin" });
    await flush();

    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it("reloads in a browser without Web Locks", async () => {
    const { page } = await deviceWithTwoVeterans(device);
    const next = await device.reloadPage(page, { webLocks: false });
    await next.boot();

    device.bus.deliver("vetrate-silo", { type: "switch-begin" });
    await flush();

    expect(next.reload).toHaveBeenCalledTimes(1);
  });

  it("still hears the storage event when no BroadcastChannel can be made", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    const next = await device.reloadPage(page);
    globalThis.BroadcastChannel = class {
      constructor() {
        throw new Error("blocked");
      }
    };
    await next.boot();

    window.dispatchEvent(
      new StorageEvent("storage", { key: ACTIVE_SILO_KEY, newValue: b.id }),
    );
    await flush();

    expect(next.reload).toHaveBeenCalledTimes(1);
  });

  it("can still switch when the browser has no BroadcastChannel at all", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    const next = await device.reloadPage(page);
    globalThis.BroadcastChannel = undefined;
    await next.boot();

    await next.switchTo(b.id);

    expect(device.disk.get(ACTIVE_SILO_KEY)).toBe(b.id);
    expect(device.bus.posted).toEqual([]);
  });
});

describe("a page that is still booting", () => {
  // Until boot lets the app load there is no app to stop, and boot reads
  // everything again under the switch lock. Reloading on each signal would
  // only restart it, once for every step of the other tab's switch.
  it("is not reloaded by switch signals, and is not left dropping writes", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    const next = await device.reloadPage(page);
    let finishUnlock;
    const unlock = () =>
      new Promise((resolve) => {
        finishUnlock = () => resolve(next.engine.IDENTITY_CODEC);
      });
    const booting = next.boot({ unlock });
    await flush();

    device.bus.deliver("vetrate-silo", { type: "switch-begin" });
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: SILO_SWITCH_JOURNAL_KEY,
        newValue: JSON.stringify({ phase: "begin", from: a.id, to: b.id }),
      }),
    );
    await flush();
    expect(next.reload).not.toHaveBeenCalled();
    expect(notices()).toHaveLength(0);

    finishUnlock();
    expect(await booting).toMatchObject({ mode: "vso", siloId: a.id });
    localStorage.setItem("vet_rate_saved_claims", "[]");
    expect(device.disk.get("vet_rate_saved_claims")).toBe("[]");

    // Once the app is running, the same signal does reload it.
    device.bus.deliver("vetrate-silo", { type: "switch-begin" });
    await flush();
    expect(next.reload).toHaveBeenCalledTimes(1);
  });

  it("still drops a veteran write made while a journal exists", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    const next = await device.reloadPage(page);
    next.engine.installWriteGuard();
    next.engine.watchOtherTabs({ reload: next.reload });
    plantJournal(device, { phase: "begin", from: a.id, to: b.id });

    localStorage.setItem(PROFILE, NEW_PROFILE);
    await flush();

    expect(veteranData(device)).toEqual(A_DATA);
    expect(next.reload).not.toHaveBeenCalled();
  });
});

describe("a page that booted before VSO mode existed", () => {
  it("reloads when another tab turns VSO mode on", async () => {
    plant(device, { ...DEVICE_DATA, ...A_DATA });
    const page = await device.openPage();
    expect(await page.boot()).toEqual({ mode: "single" });

    // What the other tab's createSilo leaves in storage.
    const a = page.registry.addSilo({ ...A_FIELDS, legacy: true });
    plant(device, { [ACTIVE_SILO_KEY]: a.id });
    window.dispatchEvent(
      new StorageEvent("storage", { key: ACTIVE_SILO_KEY, newValue: a.id }),
    );
    await flush();

    expect(page.reload).toHaveBeenCalledTimes(1);
    expect(notices()).toHaveLength(1);
  });
});

describe("after the panic key has fired", () => {
  // A reload started after the redirect would cancel it and bring the app
  // back on screen.
  it("a switch in another tab no longer reloads this one", async () => {
    const { page } = await bootedAsA();
    window.dispatchEvent(new CustomEvent("vetrate:panic-triggered"));

    device.bus.deliver("vetrate-silo", { type: "switch-begin" });
    await flush();

    expect(page.reload).not.toHaveBeenCalled();
  });

  it("this tab's own switch finishes in storage without reloading", async () => {
    const { page, b } = await bootedAsA();
    window.dispatchEvent(new CustomEvent("vetrate:panic-triggered"));

    await page.switchTo(b.id);

    expect(page.reload).not.toHaveBeenCalled();
    // The journal is there for the next boot to finish from.
    expect(JSON.parse(device.disk.get(SILO_SWITCH_JOURNAL_KEY))).toEqual({
      phase: "unparking",
      silo: b.id,
    });
  });
});

describe("a page brought back from the back/forward cache", () => {
  const restore = (persisted) => {
    const event = new Event("pageshow");
    Object.defineProperty(event, "persisted", { value: persisted });
    window.dispatchEvent(event);
  };

  it("reloads if the active veteran changed while it was away", async () => {
    const { page, b } = await bootedAsA();
    plant(device, { [ACTIVE_SILO_KEY]: b.id });

    restore(true);

    expect(page.reload).toHaveBeenCalledTimes(1);
    expect(notices()).toHaveLength(1);
  });

  it("carries on if nothing changed", async () => {
    const { page } = await bootedAsA();
    restore(true);
    expect(page.reload).not.toHaveBeenCalled();
  });

  it("ignores an ordinary first show of the page", async () => {
    const { page, b } = await bootedAsA();
    plant(device, { [ACTIVE_SILO_KEY]: b.id });
    restore(false);
    expect(page.reload).not.toHaveBeenCalled();
  });

  it("does nothing, and does not throw, if storage cannot be read", async () => {
    const { page } = await bootedAsA();
    page.readFault = () => {
      throw new Error("storage unavailable");
    };
    expect(() => restore(true)).not.toThrow();
    expect(page.reload).not.toHaveBeenCalled();
  });
});

describe("a tab reloading because another tab switched", () => {
  // jsdom cannot navigate (it prints "Not implemented: navigation" for the
  // reload this ends in), so the reload itself is asserted in the browser
  // tests; what is checked here is that nothing is left to block it.
  it("by default disarms the unsaved-changes prompt before it reloads the page", async () => {
    const { page } = await deviceWithTwoVeterans(device);
    const next = await device.reloadPage(page, { webLocks: false });
    await next.boot();
    // Back to the engine's own reload instead of the test's stand-in.
    next.engine.watchOtherTabs();
    const { setBeforeUnloadRemover } =
      await import("../../utils/beforeUnloadGuard");
    const removePrompt = vi.fn();
    setBeforeUnloadRemover(removePrompt);
    window.onbeforeunload = () => "stay?";

    device.bus.deliver("vetrate-silo", { type: "switch-begin" });
    await flush();

    expect(removePrompt).toHaveBeenCalledTimes(1);
    expect(window.onbeforeunload).toBeNull();
    setBeforeUnloadRemover(null);
  });

  it("the tab doing the switch is not treated as another tab", async () => {
    const { page, b } = await bootedAsA();

    await page.switchTo(b.id);
    // Its own journal makes its own late writes drop, without a notice.
    localStorage.setItem(PROFILE, NEW_PROFILE);
    await flush();

    expect(veteranData(device)).toEqual({});
    expect(notices()).toHaveLength(0);
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it("after the reload the tab comes up on the veteran now active", async () => {
    const { page, b } = await bootedAsA();
    // Another tab completes a switch to B.
    const other = await device.openPage();
    await other.boot();
    await other.switchTo(b.id);

    const { state } = await bootNext(device, page);

    expect(state).toMatchObject({ mode: "vso", siloId: b.id });
    expect(veteranData(device)).toEqual({});
  });
});

describe("the write guard on a real Storage object", () => {
  // The other tests run on a plain-object stand-in. jsdom's sessionStorage is
  // a genuine Storage, whose methods live on Storage.prototype: the only place
  // they can be replaced in every browser.
  let real;
  let proto;
  let saved;
  let originalLocal;

  beforeEach(() => {
    vi.useRealTimers();
    device.dispose();
    real = globalThis.sessionStorage;
    real.clear();
    proto = Object.getPrototypeOf(real);
    saved = {
      setItem: Object.getOwnPropertyDescriptor(proto, "setItem"),
      removeItem: Object.getOwnPropertyDescriptor(proto, "removeItem"),
    };
    originalLocal = globalThis.localStorage;
    Object.defineProperty(globalThis, "localStorage", {
      value: real,
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(proto, "setItem", saved.setItem);
    Object.defineProperty(proto, "removeItem", saved.removeItem);
    real.clear();
    Object.defineProperty(globalThis, "localStorage", {
      value: originalLocal,
      writable: true,
      configurable: true,
    });
    device = createSiloDevice();
  });

  it("replaces the prototype methods, keeps their attributes, and drops only what it should", async () => {
    vi.resetModules();
    const registry = await import("../../utils/vsoRegistry");
    const a = registry.addSilo({ ...A_FIELDS, legacy: true });
    real.setItem(ACTIVE_SILO_KEY, a.id);
    real.setItem(PROFILE, "original");

    vi.resetModules();
    const engine = await import("../../utils/siloSwitch");
    expect(engine.installWriteGuard()).toBe(true);
    engine.watchOtherTabs({ reload: () => {} });

    expect(proto.setItem).not.toBe(saved.setItem.value);
    expect(Object.getOwnPropertyDescriptor(proto, "setItem")).toMatchObject({
      enumerable: saved.setItem.enumerable,
      writable: saved.setItem.writable,
      configurable: saved.setItem.configurable,
    });
    expect(Object.hasOwn(real, "setItem")).toBe(false);

    real.setItem(PROFILE, "written normally");
    expect(real.getItem(PROFILE)).toBe("written normally");

    saved.setItem.value.call(
      real,
      SILO_SWITCH_JOURNAL_KEY,
      JSON.stringify({ phase: "begin", from: a.id, to: a.id }),
    );
    real.setItem(PROFILE, "written during a switch");
    real.removeItem(PROFILE);
    real.setItem("vet-rate-theme", "dark");

    expect(real.getItem(PROFILE)).toBe("written normally");
    expect(real.getItem("vet-rate-theme")).toBe("dark");
    expect(real.getItem("setItem")).toBeNull();

    // A call for anything that is not this storage goes to the real method,
    // which rejects a receiver that is not a Storage. jsdom throws its own
    // realm's TypeError, so the check is by name, not by `instanceof`.
    let rejection;
    try {
      proto.setItem.call({}, PROFILE, "x");
    } catch (err) {
      rejection = err;
    }
    expect(rejection?.name).toBe("TypeError");
  });
});
