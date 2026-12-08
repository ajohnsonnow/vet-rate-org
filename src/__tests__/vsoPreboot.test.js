/**
 * src/vsoPreboot.js: what main.jsx imports first. Covers the pre-boot's own
 * job (guard, watcher, boot, the gate on loading the app) and the hard
 * requirement around it: the panic key and the cross-tab wipe are live as
 * soon as this small graph is evaluated, with no app module loaded, and
 * nothing here can drop them.
 *
 * All veteran data here is invented.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSiloDevice } from "./helpers/siloTestPage";
import {
  A_DATA,
  DEVICE_DATA,
  NOTICE_SELECTOR,
  deviceWithTwoVeterans,
  plant,
  plantJournal,
  veteranData,
} from "./helpers/siloScenario";
import {
  ACTIVE_SILO_KEY,
  VSO_REGISTRY_KEY,
  isDeviceKey,
} from "../utils/siloScope";

let device;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "log").mockImplementation(() => {});
  device = createSiloDevice();
});

afterEach(() => {
  device.dispose();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const flush = () => vi.advanceTimersByTimeAsync(0);

// A fresh page whose only loaded code is the pre-boot graph.
async function loadPreboot(options) {
  const page = await device.openPage(options);
  const { prebootReady } = await import("../vsoPreboot");
  return { page, prebootReady };
}

function pressEscapeThreeTimes() {
  for (let press = 0; press < 3; press += 1) {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  }
}

// Boots a page as veteran A, then leaves a switch journal in storage: from
// here the guard drops every veteran write this page makes.
async function loadPrebootThenStartDropping() {
  const { a, b } = await deviceWithTwoVeterans(device);
  const loaded = await loadPreboot();
  await loaded.prebootReady;
  loaded.page.engine.watchOtherTabs({ reload: loaded.page.reload });
  plantJournal(device, { phase: "begin", from: a.id, to: b.id });
  localStorage.setItem("vet_rate_veteran_profile", "dropped");
  expect(veteranData(device)).toEqual(A_DATA);
  return loaded;
}

function onPanic() {
  const fired = vi.fn();
  window.addEventListener("vetrate:panic-triggered", fired);
  return fired;
}

describe("pre-boot with no veteran registry", () => {
  it("lets the app load at once, having read only device keys and written nothing", async () => {
    plant(device, { ...DEVICE_DATA, ...A_DATA });
    const before = new Map(device.disk);

    const { page, prebootReady } = await loadPreboot();

    expect(await prebootReady).toEqual({ mode: "single" });
    expect(page.reads.length).toBeGreaterThan(0);
    expect(page.reads.filter((key) => !isDeviceKey(key))).toEqual([]);
    expect(page.writes).toEqual([]);
    expect(device.disk).toEqual(before);
    expect(device.idb.control.opened).toEqual([]);
    expect(page.session.size).toBe(0);
  });

  it("installs the write guard, which passes everything", async () => {
    const { page } = await loadPreboot();
    expect(page.engine.installWriteGuard()).toBe(true);
    localStorage.setItem("vet_rate_veteran_profile", "{}");
    expect(device.disk.get("vet_rate_veteran_profile")).toBe("{}");
  });

  it("still lets the app load when the guard cannot be installed", async () => {
    const page = await device.openPage();
    Object.freeze(globalThis.localStorage);

    const { prebootReady } = await import("../vsoPreboot");

    expect(await prebootReady).toEqual({ mode: "single" });
    expect(page.engine.installWriteGuard).toThrow(TypeError);
  });

  it("still lets the app load when storage is blocked", async () => {
    const { prebootReady } = await loadPreboot({ storage: false });
    expect(await prebootReady).toEqual({ mode: "single" });
  });
});

describe("the panic key and the cross-tab wipe, before any app module has loaded", () => {
  it("triple Escape triggers the panic redirect", async () => {
    await loadPreboot();
    const fired = onPanic();

    pressEscapeThreeTimes();

    expect(fired).toHaveBeenCalledTimes(1);
    // The redirect's own bookkeeping write went through the guard.
    expect(device.disk.get("vetrate_safety_use_count")).toBe("1");
  });

  it("triple Escape still triggers it while the guard is dropping veteran writes", async () => {
    const { page } = await loadPrebootThenStartDropping();
    page.session.set("vet_rate_va_raw_data", "session data for A");
    const fired = onPanic();

    pressEscapeThreeTimes();

    expect(fired).toHaveBeenCalledTimes(1);
    // The guard dropped the redirect's bookkeeping write, and that did not
    // stop the redirect or the session clear that goes with it.
    expect(device.disk.has("vetrate_safety_use_count")).toBe(false);
    expect(page.session.size).toBe(0);
  });

  it("a wipe in another tab reloads this one, by broadcast and by storage event", async () => {
    plant(device, { "vetrate_import_in_progress:x1": "{}" });
    await loadPreboot();

    device.bus.deliver("vetrate-data-wipe", { type: "wipe" });
    await flush();
    // reloadAfterWipe ran: it clears every import marker before reloading.
    expect(device.disk.has("vetrate_import_in_progress:x1")).toBe(false);

    plant(device, { "vetrate_import_in_progress:x2": "{}" });
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "vetrate_data_wipe_broadcast",
        newValue: "1700000000000",
      }),
    );
    expect(device.disk.has("vetrate_import_in_progress:x2")).toBe(false);
  });

  it("the wipe signal a tab sends is never dropped, even mid-switch", async () => {
    const { page } = await loadPrebootThenStartDropping();
    globalThis.BroadcastChannel = undefined;
    const { broadcastDataWipe, broadcastWipePending } =
      await import("../utils/dataWipeChannel");
    page.writes.length = 0;

    broadcastWipePending();
    broadcastDataWipe();

    expect(page.writes.map(([op, key]) => [op, key])).toEqual([
      ["setItem", "vetrate_data_wipe_pending_broadcast"],
      ["removeItem", "vetrate_data_wipe_pending_broadcast"],
      ["setItem", "vetrate_data_wipe_broadcast"],
      ["removeItem", "vetrate_data_wipe_broadcast"],
    ]);
  });

  it("a full wipe's clear() goes through while the guard is dropping", async () => {
    await loadPrebootThenStartDropping();

    localStorage.clear();

    expect(device.disk.size).toBe(0);
  });
});

describe("the loading line in index.html", () => {
  function addLoadingLine() {
    const status = document.createElement("div");
    status.id = "boot-status";
    const hint = document.createElement("p");
    hint.id = "boot-exit-hint";
    hint.hidden = true;
    status.append(hint);
    document.body.append(status);
    return hint;
  }

  afterEach(() => {
    delete document.readyState;
  });

  it("shows the sentence about the panic key once the key is installed", async () => {
    await device.openPage();
    const hint = addLoadingLine();

    await import("../vsoPreboot");

    expect(hint.hidden).toBe(false);
    const fired = onPanic();
    pressEscapeThreeTimes();
    expect(fired).toHaveBeenCalledTimes(1);
  });

  it("keeps it hidden for as long as the key is not installed", async () => {
    await device.openPage();
    const hint = addLoadingLine();
    Object.defineProperty(document, "readyState", {
      get: () => "loading",
      configurable: true,
    });

    await import("../vsoPreboot");
    const fired = onPanic();
    pressEscapeThreeTimes();

    expect(fired).not.toHaveBeenCalled();
    expect(hint.hidden).toBe(true);

    document.dispatchEvent(new Event("DOMContentLoaded"));
    pressEscapeThreeTimes();

    expect(hint.hidden).toBe(false);
    expect(fired).toHaveBeenCalledTimes(1);
  });

  it("does nothing on a page without the line", async () => {
    await device.openPage();
    const { prebootReady } = await import("../vsoPreboot");
    expect(await prebootReady).toEqual({ mode: "single" });
  });

  it("puts a Quick Exit button on the page at the moment it shows the sentence", async () => {
    await device.openPage();
    const hint = addLoadingLine();
    expect(document.getElementById("vetrate-quick-exit")).toBeNull();

    await import("../vsoPreboot");

    const button = document.getElementById("vetrate-quick-exit");
    expect(hint.hidden).toBe(false);
    expect(button).not.toBeNull();
    expect(button.parentElement).toBe(document.body);
  });

  it("the button leaves through the panic redirect, with no app module loaded", async () => {
    await device.openPage();
    addLoadingLine();
    await import("../vsoPreboot");
    const fired = onPanic();

    document.getElementById("vetrate-quick-exit").click();

    expect(fired).toHaveBeenCalledTimes(1);
  });

  it("shows neither the button nor the sentence for as long as the key is not installed", async () => {
    await device.openPage();
    const hint = addLoadingLine();
    Object.defineProperty(document, "readyState", {
      get: () => "loading",
      configurable: true,
    });

    await import("../vsoPreboot");

    expect(document.getElementById("vetrate-quick-exit")).toBeNull();
    expect(hint.hidden).toBe(true);

    document.dispatchEvent(new Event("DOMContentLoaded"));

    expect(document.getElementById("vetrate-quick-exit")).not.toBeNull();
    expect(hint.hidden).toBe(false);
  });
});

describe("pre-boot in VSO mode", () => {
  it("puts the active veteran's keys in place before it lets the app load", async () => {
    const { page: first, a } = await deviceWithTwoVeterans(device);
    await first.switchTo(a.id);
    expect(veteranData(device)).toEqual({});

    const { prebootReady } = await loadPreboot({ session: first.session });

    expect(await prebootReady).toMatchObject({
      mode: "vso",
      siloId: a.id,
      unparked: true,
    });
    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("never lets the app load when the workspace cannot be opened", async () => {
    await deviceWithTwoVeterans(device);
    plant(device, { [VSO_REGISTRY_KEY]: "{not json" });

    const { prebootReady } = await loadPreboot();
    const settled = vi.fn();
    prebootReady.then(settled, settled);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(settled).not.toHaveBeenCalled();
    expect(document.querySelector(NOTICE_SELECTOR)).not.toBeNull();
  });

  it("never lets the app load in VSO mode without the write guard", async () => {
    await deviceWithTwoVeterans(device);
    const page = await device.openPage();
    Object.freeze(globalThis.localStorage);

    const { prebootReady } = await import("../vsoPreboot");
    const settled = vi.fn();
    prebootReady.then(settled, settled);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(settled).not.toHaveBeenCalled();
    expect(page.engine.getSiloBootState()).toEqual({
      mode: "blocked",
      reason: "guard-unavailable",
    });
  });

  it("never lets the app load on a page that is reloading", async () => {
    const { b } = await deviceWithTwoVeterans(device);
    const page = await device.openPage();
    plant(device, { [ACTIVE_SILO_KEY]: b.id });
    // The real reload: jsdom cannot navigate, so the page stays, as it would
    // for the instant before a real navigation.
    const { prebootReady } = await import("../vsoPreboot");
    const settled = vi.fn();
    prebootReady.then(settled, settled);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(settled).not.toHaveBeenCalled();
    expect(page.engine.getSiloBootState()).toEqual({ mode: "reloading" });
  });
});
