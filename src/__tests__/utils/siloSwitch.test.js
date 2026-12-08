/**
 * Veteran switch engine (docs/VSO_SILOS_SPEC.md section 3.4): the create path
 * (SPEC-DEFECT-1), park, the encryption seam, and the boot sequence. Crash
 * recovery is in siloSwitchRecovery.test.js; the write guard and the
 * other-tab behaviour are in siloSwitchGuard.test.js.
 *
 * All veteran data here is invented.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSiloDevice } from "../helpers/siloTestPage";
import {
  A_DATA,
  A_FIELDS,
  B_DATA,
  B_FIELDS,
  DEVICE_DATA,
  KEYVAL_DB,
  MARKER,
  NOTICE_SELECTOR,
  SNAPSHOT_DB,
  bootNext,
  deleteRecord,
  deviceWithTwoVeterans,
  journal,
  journalPhases,
  plant,
  plantJournal,
  snapshotOf,
  veteranData,
} from "../helpers/siloScenario";
import {
  ACTIVE_SILO_KEY,
  VSO_REGISTRY_KEY,
  isDeviceKey,
} from "../../utils/siloScope";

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

// A stand-in for a real seal: what is stored is not the payload itself.
const wrap = (payload) => ({ wrapped: JSON.stringify(payload) });
const unwrap = (sealed) => JSON.parse(sealed.wrapped);
const makeCodec = () => ({
  seal: vi.fn(async (payload) => wrap(payload)),
  open: vi.fn(async (sealed) => unwrap(sealed)),
});

describe("with no veteran registry", () => {
  it("boots as a single-user app and touches nothing", async () => {
    plant(device, { ...DEVICE_DATA, ...A_DATA });
    const before = new Map(device.disk);
    const page = await device.openPage();
    page.session.set("vet_rate_va_raw_data", "kept");

    const state = await page.boot();

    expect(state).toEqual({ mode: "single" });
    expect(page.engine.getSiloBootState()).toEqual({ mode: "single" });
    expect(device.disk).toEqual(before);
    expect(page.writes).toEqual([]);
    expect(page.session.get("vet_rate_va_raw_data")).toBe("kept");
    expect(device.idb.control.opened).toEqual([]);
    expect(device.locks.held("vetrate_silo_switch")).toBe(false);
    expect(device.locks.held("vetrate_silo_page")).toBe(false);
    expect(page.reload).not.toHaveBeenCalled();
    expect(document.body.children).toHaveLength(0);
  });

  it("boots as a single-user app when storage cannot be read at all", async () => {
    const page = await device.openPage({ storage: false });
    expect(page.engine.installWriteGuard()).toBe(false);
    expect(await page.boot()).toEqual({ mode: "single" });
  });

  it("boots as a single-user app when reading the registry throws", async () => {
    const page = await device.openPage();
    page.readFault = () => {
      throw new Error("storage unavailable");
    };
    expect(await page.boot()).toEqual({ mode: "single" });
  });

  it("refuses to switch", async () => {
    const page = await device.openPage();
    page.engine.installWriteGuard();
    await expect(page.switchTo("aaaaaaaaaaaa")).rejects.toMatchObject({
      code: "REGISTRY_UNAVAILABLE",
    });
  });
});

describe("createSilo", () => {
  it("makes the first veteran the legacy one, active where it stands", async () => {
    plant(device, { ...DEVICE_DATA, ...A_DATA });
    const page = await device.openPage();
    page.engine.installWriteGuard();

    const a = await page.engine.createSilo(A_FIELDS);

    expect(a.legacy).toBe(true);
    expect(device.disk.get(ACTIVE_SILO_KEY)).toBe(a.id);
    expect(page.registry.readRegistry().registry.silos).toEqual([a]);
    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("ignores a legacy flag passed in: only the first veteran is legacy", async () => {
    const page = await device.openPage();
    page.engine.installWriteGuard();
    const a = await page.engine.createSilo({ ...A_FIELDS, legacy: false });
    const b = await page.engine.createSilo({ ...B_FIELDS, legacy: true });
    expect([a.legacy, b.legacy]).toEqual([true, false]);
    expect(device.disk.get(ACTIVE_SILO_KEY)).toBe(a.id);
  });

  it("writes the migrated marker into each new veteran's own keyval store (SPEC-DEFECT-1)", async () => {
    const page = await device.openPage();
    page.engine.installWriteGuard();
    const a = await page.engine.createSilo(A_FIELDS);
    const b = await page.engine.createSilo(B_FIELDS);

    expect(device.idb.entries(KEYVAL_DB, "keyval")).toEqual([[MARKER, "true"]]);
    expect(device.idb.entries(`${KEYVAL_DB}__s_${b.id}`, "keyval")).toEqual([
      [MARKER, "true"],
    ]);
    expect(a.id).not.toBe(b.id);
    // Each write used its own connection and closed it.
    expect(device.idb.control.closed).toEqual(device.idb.control.opened);
  });
});

describe("createSilo: failures and refusals", () => {
  it("puts the registry back exactly when the marker cannot be written", async () => {
    const page = await device.openPage();
    page.engine.installWriteGuard();
    await page.engine.createSilo(A_FIELDS);
    const registryBefore = device.disk.get(VSO_REGISTRY_KEY);
    const activeBefore = device.disk.get(ACTIVE_SILO_KEY);

    device.idb.control.quotaFull = true;
    await expect(page.engine.createSilo(B_FIELDS)).rejects.toMatchObject({
      code: "CREATE_FAILED",
    });

    expect(device.disk.get(VSO_REGISTRY_KEY)).toBe(registryBefore);
    expect(device.disk.get(ACTIVE_SILO_KEY)).toBe(activeBefore);
  });

  it("leaves no registry behind when the first veteran's marker cannot be written", async () => {
    const page = await device.openPage();
    page.engine.installWriteGuard();
    device.idb.control.failOpen = true;

    await expect(page.engine.createSilo(A_FIELDS)).rejects.toMatchObject({
      code: "CREATE_FAILED",
    });

    expect(device.disk.has(VSO_REGISTRY_KEY)).toBe(false);
    expect(device.disk.has(ACTIVE_SILO_KEY)).toBe(false);
  });

  it("gives up, and undoes the registry entry, if the marker write never finishes", async () => {
    const page = await device.openPage();
    page.engine.installWriteGuard();
    device.idb.control.stallWrites = true;

    const outcome = page.engine.createSilo(A_FIELDS).catch((error) => error);
    await vi.advanceTimersByTimeAsync(page.engine.STORE_TIMEOUT_MS);

    expect(await outcome).toMatchObject({ code: "CREATE_FAILED" });
    expect(device.disk.has(VSO_REGISTRY_KEY)).toBe(false);
  });

  it("passes the registry's own refusals through and changes nothing", async () => {
    const page = await device.openPage();
    page.engine.installWriteGuard();

    await expect(
      page.engine.createSilo({ ...A_FIELDS, authorizationAcknowledged: false }),
    ).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
    await expect(
      page.engine.createSilo({ ...A_FIELDS, caseRef: "123-45-6789" }),
    ).rejects.toMatchObject({ code: "INVALID" });

    expect(device.disk.size).toBe(0);
    expect(device.idb.control.opened).toEqual([]);
  });

  it("refuses while a switch journal exists", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    plantJournal(device, { phase: "begin", from: a.id, to: b.id });
    await expect(
      page.engine.createSilo({ ...B_FIELDS, caseRef: "CASE-3" }),
    ).rejects.toMatchObject({ code: "SWITCH_IN_PROGRESS" });
  });

  it("needs the write guard and Web Locks", async () => {
    const unguarded = await device.openPage();
    await expect(unguarded.engine.createSilo(A_FIELDS)).rejects.toMatchObject({
      code: "ENGINE_UNAVAILABLE",
    });

    const noLocks = await device.openPage({ webLocks: false });
    noLocks.engine.installWriteGuard();
    await expect(noLocks.engine.createSilo(A_FIELDS)).rejects.toMatchObject({
      code: "LOCKS_UNAVAILABLE",
    });
    expect(device.disk.size).toBe(0);
  });
});

describe("SPEC-DEFECT-1: a new veteran's boot migration", () => {
  // storage.js copies the whole of localStorage into the keyval store unless
  // that store already holds the migrated marker. Device keys such as the
  // last-seen version are always present, so without the marker a new
  // veteran's store would receive the registry and the keystore material.
  it("is not needed once the veteran has been created", async () => {
    plant(device, { ...DEVICE_DATA, vet_rate_last_seen_version: "9.9.9" });
    const setup = await device.openPage();
    setup.engine.installWriteGuard();
    await setup.engine.createSilo(A_FIELDS);
    const b = await setup.engine.createSilo(B_FIELDS);
    plant(device, { [ACTIVE_SILO_KEY]: b.id });

    await device.openPage();
    const storage = await import("../../utils/storage");

    expect(await storage.needsMigration()).toBe(false);
    expect(device.idb.entries(`${KEYVAL_DB}__s_${b.id}`, "keyval")).toEqual([
      [MARKER, "true"],
    ]);
  });

  it("control: without the marker the same veteran would be migrated", async () => {
    plant(device, { ...DEVICE_DATA, vet_rate_last_seen_version: "9.9.9" });
    const setup = await device.openPage();
    setup.registry.addSilo({ ...A_FIELDS, legacy: true });
    const b = setup.registry.addSilo(B_FIELDS);
    plant(device, { [ACTIVE_SILO_KEY]: b.id });

    await device.openPage();
    const storage = await import("../../utils/storage");

    expect(await storage.needsMigration()).toBe(true);
  });

  // A veteran whose creation was cut short between the registry entry and
  // the marker must still never be migrated: every VSO boot writes the marker
  // again before the app loads.
  it("is repaired at boot if the marker is missing", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    const keyvalOfB = `${KEYVAL_DB}__s_${b.id}`;
    await deleteRecord(device, keyvalOfB, "keyval", MARKER);
    expect(device.idb.entries(keyvalOfB, "keyval")).toEqual([]);

    await page.switchTo(b.id);
    const { state } = await bootNext(device, page);

    expect(state).toMatchObject({ mode: "vso", siloId: b.id });
    expect(device.idb.entries(keyvalOfB, "keyval")).toEqual([[MARKER, "true"]]);
  });
});

describe("switchSilo", () => {
  it("parks the outgoing veteran, empties localStorage and hands over to the incoming one", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    page.session.set("vet_rate_va_raw_data", "session data for A");
    page.writes.length = 0;

    const result = await page.switchTo(b.id);

    expect(result).toEqual({ from: a.id, to: b.id });
    expect(journalPhases(page)).toEqual(["begin", "parked", "unparking"]);
    expect(journal(device)).toEqual({ phase: "unparking", silo: b.id });
    expect(snapshotOf(device, a)).toEqual(A_DATA);
    expect(veteranData(device)).toEqual({});
    expect(device.disk.get(ACTIVE_SILO_KEY)).toBe(b.id);
    for (const [key, value] of Object.entries(DEVICE_DATA)) {
      expect(device.disk.get(key)).toBe(value);
    }
    expect(page.session.size).toBe(0);
    expect(page.reload).toHaveBeenCalledTimes(1);
    expect(device.bus.posted).toEqual([
      { name: "vetrate-silo", data: { type: "switch-begin" } },
    ]);
    // The switching tab is not told that "another tab" is switching.
    expect(document.querySelector(NOTICE_SELECTOR)).toBeNull();
  });

  it("never parks a device key", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    await page.switchTo(b.id);
    const parked = Object.keys(snapshotOf(device, a));
    expect(parked.filter(isDeviceKey)).toEqual([]);
    expect(parked).not.toContain(VSO_REGISTRY_KEY);
  });

  it("locks when the target is the active veteran: same sequence, same veteran", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    page.writes.length = 0;

    await page.switchTo(a.id);

    expect(journalPhases(page)).toEqual(["begin", "parked", "unparking"]);
    expect(journal(device)).toEqual({ phase: "unparking", silo: a.id });
    expect(snapshotOf(device, a)).toEqual(A_DATA);
    expect(veteranData(device)).toEqual({});
    expect(device.disk.get(ACTIVE_SILO_KEY)).toBe(a.id);

    const { state } = await bootNext(device, page);
    expect(state).toMatchObject({ mode: "vso", siloId: a.id, unparked: true });
    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("overwrites the single snapshot record on each park", async () => {
    const scenario = await deviceWithTwoVeterans(device);
    const { a, b } = scenario;
    let { page } = scenario;
    await page.switchTo(b.id);
    ({ page } = await bootNext(device, page));
    await page.switchTo(a.id);
    ({ page } = await bootNext(device, page));
    localStorage.setItem(
      "vet_rate_my_ratings",
      '[{"name":"Back","rating":20}]',
    );
    await page.switchTo(b.id);

    expect(device.idb.records(SNAPSHOT_DB, "snapshot")).toHaveLength(1);
    expect(snapshotOf(device, a)).toEqual({
      ...A_DATA,
      vet_rate_my_ratings: '[{"name":"Back","rating":20}]',
    });
  });
});

describe("switchSilo: a pending auto-backup", () => {
  it("cancels a backup that was already scheduled", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    page.autoBackup.triggerBackup();

    await page.switchTo(b.id);
    await vi.advanceTimersByTimeAsync(5000);

    expect(device.idb.names()).not.toContain("VetRateAutoBackup");
  });

  it("cancels it before parking, however long the park takes", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    page.autoBackup.triggerBackup();
    let backedUpDuringPark = null;
    const slow = {
      seal: async (payload) => {
        // Longer than the backup debounce.
        await new Promise((resolve) => setTimeout(resolve, 3000));
        backedUpDuringPark = device.idb.names().includes("VetRateAutoBackup");
        return payload;
      },
      open: async (sealed) => sealed,
    };

    const switching = page.engine.switchSilo(b.id, {
      reload: page.reload,
      codec: slow,
    });
    await vi.advanceTimersByTimeAsync(3000);
    await switching;

    expect(backedUpDuringPark).toBe(false);
  });

  it("cancels a backup that a late write scheduled during the park", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    page.autoBackup.startAutoBackup();
    const lateWrite = {
      seal: async (payload) => {
        // Dropped by the guard, but the auto-backup patch still schedules.
        localStorage.setItem("vet_rate_my_ratings", "[]");
        return payload;
      },
      open: async (sealed) => sealed,
    };

    await page.switchTo(b.id, { codec: lateWrite });
    await vi.advanceTimersByTimeAsync(5000);

    expect(device.idb.names()).not.toContain("VetRateAutoBackup");
    page.autoBackup.stopAutoBackup();
  });
});

describe("switchSilo: calling the switch off", () => {
  it("calls the switch off, with nothing changed, when the park cannot be written", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    device.idb.control.quotaFull = true;

    await expect(page.switchTo(b.id)).rejects.toMatchObject({
      code: "PARK_FAILED",
    });

    expect(journal(device)).toBeNull();
    expect(veteranData(device)).toEqual(A_DATA);
    expect(device.disk.get(ACTIVE_SILO_KEY)).toBe(a.id);
    expect(page.reload).not.toHaveBeenCalled();

    // The tab carries on: its writes are no longer dropped.
    localStorage.setItem("vet_rate_saved_claims", "[]");
    expect(device.disk.get("vet_rate_saved_claims")).toBe("[]");
  });

  it("calls the switch off when the snapshot does not read back as written", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    const lossy = {
      seal: async (payload) => payload,
      open: async (sealed) => ({
        ...sealed,
        entries: sealed.entries.slice(1),
      }),
    };

    await expect(page.switchTo(b.id, { codec: lossy })).rejects.toMatchObject({
      code: "PARK_VERIFY_FAILED",
    });

    expect(journal(device)).toBeNull();
    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("calls the switch off when a value comes back changed", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    const altering = {
      seal: async (payload) => payload,
      open: async (sealed) => ({
        ...sealed,
        entries: sealed.entries.map(([key]) => [key, "changed"]),
      }),
    };
    await expect(
      page.switchTo(b.id, { codec: altering }),
    ).rejects.toMatchObject({ code: "PARK_VERIFY_FAILED" });
    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("calls the switch off when the snapshot store does not answer in time", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    device.idb.control.stallWrites = true;

    const outcome = page.engine
      .switchSilo(b.id, { reload: page.reload })
      .catch((error) => error);
    await vi.advanceTimersByTimeAsync(page.engine.STORE_TIMEOUT_MS);

    expect(await outcome).toMatchObject({ code: "STORAGE_TIMEOUT" });
    expect(journal(device)).toBeNull();
    expect(veteranData(device)).toEqual(A_DATA);
  });
});

describe("switchSilo: a full data wipe during the switch", () => {
  it("writes nothing more if a full data wipe removed the registry mid-switch", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    const wipeDuringSeal = {
      seal: async (payload) => {
        device.disk.clear();
        return payload;
      },
      open: async (sealed) => sealed,
    };

    await expect(
      page.switchTo(b.id, { codec: wipeDuringSeal }),
    ).rejects.toMatchObject({ code: "REGISTRY_UNAVAILABLE" });

    expect(device.disk.size).toBe(0);
  });

  it("writes nothing more if the wipe lands just after the park was confirmed", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    // The wipe in another tab arrives between the journal reaching "parked"
    // and the first step of the handover.
    page.readFault = (key, area) => {
      if (
        area === "local" &&
        key === VSO_REGISTRY_KEY &&
        journal(device)?.phase === "parked"
      ) {
        device.disk.clear();
      }
    };

    await page.switchTo(b.id);

    expect(device.disk.size).toBe(0);
    expect(page.reload).toHaveBeenCalledTimes(1);
  });
});

describe("switchSilo: refusals", () => {
  it.each([
    ["an unknown veteran", "ffffffffffff"],
    ["no veteran at all", undefined],
  ])("refuses %s", async (_label, target) => {
    const { page } = await deviceWithTwoVeterans(device);
    await expect(page.switchTo(target)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(journal(device)).toBeNull();
    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("refuses a veteran that is being deleted", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    page.registry.updateSilo(b.id, { deleting: true });
    await expect(page.switchTo(b.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("refuses with its own error type and a message that names nobody", async () => {
    const { page } = await deviceWithTwoVeterans(device);
    const error = await page.switchTo("ffffffffffff").catch((thrown) => thrown);
    expect(error).toBeInstanceOf(page.engine.SiloSwitchError);
    expect(error.name).toBe("SiloSwitchError");
    expect(error.message).not.toMatch(/AB|CD|CASE-|ffffffffffff/);
  });

  it("refuses while a journal exists, and from a tab another tab has left behind", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);

    plantJournal(device, { phase: "begin", from: a.id, to: b.id });
    await expect(page.switchTo(b.id)).rejects.toMatchObject({
      code: "SWITCH_IN_PROGRESS",
    });

    device.disk.delete("vetrate_silo_switch_journal");
    plant(device, { [ACTIVE_SILO_KEY]: b.id });
    await expect(page.switchTo(a.id)).rejects.toMatchObject({
      code: "STALE_TAB",
    });
    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("refuses when the registry is unreadable or was unresolved when the page loaded", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    const registry = device.disk.get(VSO_REGISTRY_KEY);

    plant(device, { [VSO_REGISTRY_KEY]: "{not json" });
    await expect(page.switchTo(b.id)).rejects.toMatchObject({
      code: "REGISTRY_UNAVAILABLE",
    });

    plant(device, {
      [VSO_REGISTRY_KEY]: registry,
      [ACTIVE_SILO_KEY]: "ffffffffffff",
    });
    const unresolved = await device.openPage();
    unresolved.engine.installWriteGuard();
    await expect(unresolved.switchTo(b.id)).rejects.toMatchObject({
      code: "STALE_TAB",
    });
  });

  it("refuses when the registry no longer lists the veteran this tab is on", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    const registry = JSON.parse(device.disk.get(VSO_REGISTRY_KEY));
    registry.silos = registry.silos.filter((entry) => entry.id !== a.id);
    plant(device, { [VSO_REGISTRY_KEY]: JSON.stringify(registry) });

    await expect(page.switchTo(b.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(veteranData(device)).toEqual(A_DATA);
  });
});

describe("switchSilo: from the page that turned VSO mode on", () => {
  it("can switch straight after VSO mode is turned on, without a reload first", async () => {
    plant(device, { ...DEVICE_DATA, ...A_DATA });
    const page = await device.openPage();
    await page.boot();
    const a = await page.engine.createSilo(A_FIELDS);
    const b = await page.engine.createSilo(B_FIELDS);

    await page.switchTo(b.id);

    expect(snapshotOf(device, a)).toEqual(A_DATA);
    expect(device.disk.get(ACTIVE_SILO_KEY)).toBe(b.id);
  });
});

describe("the encryption seam", () => {
  it("parks what seal returns and loads what open returns, bound to the veteran and store", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    const codec = makeCodec();

    await page.switchTo(b.id, { codec });

    const context = {
      siloId: a.id,
      dbBase: SNAPSHOT_DB,
      store: "snapshot",
      key: a.id,
    };
    expect(codec.seal).toHaveBeenCalledTimes(1);
    expect(codec.seal.mock.calls[0][1]).toEqual(context);
    expect(codec.open.mock.calls[0][1]).toEqual(context);
    const [record] = device.idb.records(SNAPSHOT_DB, "snapshot");
    // The park's number sits beside the sealed value, readable without it.
    expect(Object.keys(record)).toEqual(["id", "sealed", "generation"]);
    expect(record.id).toBe(a.id);
    expect(record.generation).toBe(1);
    expect(record.sealed).toEqual({ wrapped: expect.any(String) });

    // Back to A through boot's unlock step, which supplies the pair.
    const unlock = async () => codec;
    const { page: asB } = await bootNext(device, page, { unlock });
    await asB.switchTo(a.id);
    await bootNext(device, asB, { unlock });
    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("uses the pair the unlock step resolved for later parks in the same session", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    await page.switchTo(b.id);
    const codec = makeCodec();
    const { page: asB } = await bootNext(device, page, {
      unlock: async () => codec,
    });
    localStorage.setItem(
      "vet_rate_veteran_profile",
      B_DATA.vet_rate_veteran_profile,
    );

    await asB.switchTo(b.id);

    // Once for the migrated marker at boot, once for the park.
    expect(codec.seal.mock.calls.map(([, context]) => context.store)).toEqual([
      "keyval",
      "snapshot",
    ]);
    const [record] = device.idb.records(
      `${SNAPSHOT_DB}__s_${b.id}`,
      "snapshot",
    );
    expect(record.sealed).toEqual({ wrapped: expect.any(String) });
  });

  it("is the identity by default", async () => {
    const page = await device.openPage();
    const { IDENTITY_CODEC } = page.engine;
    const payload = { v: 1, entries: [["k", "v"]] };
    expect(await IDENTITY_CODEC.seal(payload)).toBe(payload);
    expect(await IDENTITY_CODEC.open(payload)).toBe(payload);
  });
});

describe("the encryption seam: the migrated marker", () => {
  const markerContext = (silo) => ({
    siloId: silo.id,
    dbBase: KEYVAL_DB,
    store: "keyval",
    key: MARKER,
  });
  const SEALED_MARKER = [[MARKER, { wrapped: '"true"' }]];

  it("is sealed at boot with the pair the unlock step resolved", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    await page.switchTo(b.id);
    const codec = makeCodec();

    await bootNext(device, page, { unlock: async () => codec });

    expect(codec.seal).toHaveBeenCalledWith("true", markerContext(b));
    expect(device.idb.entries(`${KEYVAL_DB}__s_${b.id}`, "keyval")).toEqual(
      SEALED_MARKER,
    );
  });

  it("is sealed for a new veteran with the pair the same hook resolves for that veteran", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    const codecs = new Map();
    const unlock = vi.fn(async (silo) => {
      codecs.set(silo.id, makeCodec());
      return codecs.get(silo.id);
    });
    const { page: next } = await bootNext(device, page, { unlock });

    const added = await next.engine.createSilo({
      initials: "EF",
      caseRef: "CASE-3",
      authorizationAcknowledged: true,
    });

    expect(unlock).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: added.id, legacy: false }),
    );
    expect(codecs.get(added.id).seal).toHaveBeenCalledWith(
      "true",
      markerContext(added),
    );
    expect(device.idb.entries(`${KEYVAL_DB}__s_${added.id}`, "keyval")).toEqual(
      SEALED_MARKER,
    );

    // The page is still veteran A's: a park seals with A's pair, not with the
    // pair of the veteran just added.
    await next.switchTo(added.id);
    const storesSealedFor = (silo) =>
      codecs.get(silo.id).seal.mock.calls.map(([, context]) => context.store);
    expect(storesSealedFor(a)).toEqual(["keyval", "snapshot"]);
    expect(storesSealedFor(added)).toEqual(["keyval"]);
  });

  it("puts the registry back when the pair for a new veteran cannot be resolved", async () => {
    const { page } = await deviceWithTwoVeterans(device);
    const unlock = vi
      .fn()
      .mockResolvedValueOnce(page.engine.IDENTITY_CODEC)
      .mockRejectedValue(new Error("no key"));
    const { page: next } = await bootNext(device, page, { unlock });
    const before = device.disk.get(VSO_REGISTRY_KEY);

    await expect(
      next.engine.createSilo({
        initials: "EF",
        caseRef: "CASE-3",
        authorizationAcknowledged: true,
      }),
    ).rejects.toMatchObject({ code: "CREATE_FAILED" });

    expect(device.disk.get(VSO_REGISTRY_KEY)).toBe(before);
  });
});

describe("the encryption seam: a page that turns VSO mode on", () => {
  it("gives the first veteran's pair to a park made before the next reload", async () => {
    plant(device, { ...DEVICE_DATA, ...A_DATA });
    const page = await device.openPage();
    const codec = makeCodec();
    expect(await page.boot({ unlock: async () => codec })).toEqual({
      mode: "single",
    });
    const a = await page.engine.createSilo(A_FIELDS);
    const b = await page.engine.createSilo(B_FIELDS);

    await page.switchTo(b.id);

    expect(
      codec.seal.mock.calls.map(
        ([, context]) =>
          `${context.store} of ${context.siloId === a.id ? "A" : "B"}`,
      ),
    ).toEqual(["keyval of A", "keyval of B", "snapshot of A"]);
    const [record] = device.idb.records(SNAPSHOT_DB, "snapshot");
    expect(record.sealed).toEqual({ wrapped: expect.any(String) });
  });
});

describe("lastOpenedAt", () => {
  const CREATED = "2026-03-01T10:00:00.000Z";
  const SWITCHED = "2026-03-02T11:30:00.000Z";
  const openedAt = (silo) =>
    JSON.parse(device.disk.get(VSO_REGISTRY_KEY)).silos.find(
      (entry) => entry.id === silo.id,
    ).lastOpenedAt;

  async function twoVeteransCreatedEarlier() {
    vi.setSystemTime(new Date(CREATED));
    const scenario = await deviceWithTwoVeterans(device);
    vi.setSystemTime(new Date(SWITCHED));
    return scenario;
  }

  it("is set on the veteran a switch opens, and on no one else", async () => {
    const { page, a, b } = await twoVeteransCreatedEarlier();

    await page.switchTo(b.id);

    expect(openedAt(b)).toBe(SWITCHED);
    expect(openedAt(a)).toBe(CREATED);
  });

  it("is left alone by a lock, which opens nobody", async () => {
    const { page, a, b } = await twoVeteransCreatedEarlier();

    await page.switchTo(a.id);

    expect(openedAt(a)).toBe(CREATED);
    expect(openedAt(b)).toBe(CREATED);
  });

  it("is set when boot finishes a switch that stopped part-way", async () => {
    const { page, a, b } = await twoVeteransCreatedEarlier();
    page.fault = (op, key, area) => {
      if (area === "local" && op === "removeItem" && !isDeviceKey(key)) {
        throw new Error("crash");
      }
    };
    await expect(page.switchTo(b.id)).rejects.toThrow("crash");
    expect(journal(device)).toMatchObject({ phase: "parked" });
    expect(openedAt(b)).toBe(CREATED);

    const recovering = await device.reloadPage(page);
    expect(await recovering.boot()).toEqual({ mode: "reloading" });

    expect(openedAt(b)).toBe(SWITCHED);
    expect(openedAt(a)).toBe(CREATED);
  });

  it("does not hold up a switch when the registry will not take the update", async () => {
    const { page, b } = await twoVeteransCreatedEarlier();
    device.idb.control.onConnection = (_connection, name) => {
      if (name === SNAPSHOT_DB) device.disk.set(VSO_REGISTRY_KEY, "{not json");
    };

    await page.switchTo(b.id);

    expect(journal(device)).toEqual({ phase: "unparking", silo: b.id });
    expect(device.disk.get(ACTIVE_SILO_KEY)).toBe(b.id);
    expect(veteranData(device)).toEqual({});
    expect(page.reload).toHaveBeenCalledTimes(1);
  });
});

describe("boot: unpark", () => {
  it("loads the incoming veteran's snapshot and clears the journal", async () => {
    const scenario = await deviceWithTwoVeterans(device);
    const { a, b } = scenario;
    let { page } = scenario;
    await page.switchTo(b.id);

    let state;
    ({ page, state } = await bootNext(device, page));
    expect(state).toEqual({
      mode: "vso",
      siloId: b.id,
      unparked: false,
      lastSessionUnlocked: false,
      lastSessionReplaced: false,
    });
    expect(journal(device)).toBeNull();
    expect(veteranData(device)).toEqual({});

    for (const [key, value] of Object.entries(B_DATA)) {
      localStorage.setItem(key, value);
    }
    await page.switchTo(a.id);
    ({ page, state } = await bootNext(device, page));
    expect(state).toMatchObject({ siloId: a.id, unparked: true });
    expect(veteranData(device)).toEqual(A_DATA);

    await page.switchTo(b.id);
    ({ page, state } = await bootNext(device, page));
    expect(state).toMatchObject({ siloId: b.id, unparked: true });
    expect(veteranData(device)).toEqual(B_DATA);
    expect(page.engine.getSiloBootState()).toBe(state);
  });

  it("keeps the palette, AI consent and schema version with their veteran (AC5)", async () => {
    const scenario = await deviceWithTwoVeterans(device);
    const { a, b } = scenario;
    let { page } = scenario;
    await page.switchTo(b.id);
    ({ page } = await bootNext(device, page));

    expect(localStorage.getItem("vet-rate-palette")).toBeNull();
    expect(localStorage.getItem("vetrate_ai_consent")).toBeNull();
    expect(localStorage.getItem("vet_rate_data_schema_version")).toBeNull();
    expect(localStorage.getItem("vetrate_language")).toBe("es");

    await page.switchTo(a.id);
    await bootNext(device, page);
    expect(localStorage.getItem("vet-rate-palette")).toBe("pride");
    expect(localStorage.getItem("vetrate_ai_consent")).toBe("true");
    expect(localStorage.getItem("vet_rate_data_schema_version")).toBe("2.0.0");
  });

  it("keeps live keys when the last session closed without parking, and says so", async () => {
    const scenario = await deviceWithTwoVeterans(device);
    const { a, b } = scenario;
    let { page } = scenario;
    await page.switchTo(b.id);
    ({ page } = await bootNext(device, page));
    await page.switchTo(a.id);
    ({ page } = await bootNext(device, page));

    // A's snapshot is now older than what the live session goes on to write.
    localStorage.setItem(
      "vet_rate_my_ratings",
      '[{"name":"Back","rating":40}]',
    );
    const live = veteranData(device);

    const { state } = await bootNext(device, page);

    expect(state).toEqual({
      mode: "vso",
      siloId: a.id,
      unparked: false,
      lastSessionUnlocked: true,
      lastSessionReplaced: false,
    });
    expect(veteranData(device)).toEqual(live);
    expect(snapshotOf(device, a)).toEqual(A_DATA);
    expect(journal(device)).toBeNull();
  });
});

describe("boot: a workspace with no journal", () => {
  // Two tabs opening a new workspace at once: a journal written by one would
  // tell the other that a switch had begun, and they would reload each other.
  it("writes no journal for a workspace that was never parked", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    await page.switchTo(b.id);
    const { page: first } = await bootNext(device, page);

    const second = await device.reloadPage(first);
    const state = await second.boot();

    expect(state).toEqual({
      mode: "vso",
      siloId: b.id,
      unparked: false,
      lastSessionUnlocked: false,
      lastSessionReplaced: false,
    });
    expect(journalPhases(second)).toEqual([]);
    expect(veteranData(device)).toEqual({});
  });

  // Spec 3.4 step 4 deletes the journal; a state left that way still unparks.
  it("loads the snapshot when the keys are parked and no journal says so", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    await page.switchTo(a.id);
    device.disk.delete("vetrate_silo_switch_journal");

    const next = await device.reloadPage(page);
    const state = await next.boot();

    expect(state).toMatchObject({ unparked: true, lastSessionUnlocked: false });
    expect(journalPhases(next)).toEqual(["unparking"]);
    expect(journal(device)).toBeNull();
    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("keeps a key another tab wrote while the snapshot was being read", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    await page.switchTo(a.id);
    device.disk.delete("vetrate_silo_switch_journal");
    const next = await device.reloadPage(page);
    device.idb.control.onConnection = (_connection, name) => {
      if (name === SNAPSHOT_DB) {
        plant(device, { vet_rate_future_x: "written meanwhile" });
      }
    };

    const state = await next.boot();

    expect(state).toMatchObject({ unparked: false, lastSessionUnlocked: true });
    expect(veteranData(device)).toEqual({
      vet_rate_future_x: "written meanwhile",
    });
    expect(journalPhases(next)).toEqual([]);
    expect(snapshotOf(device, a)).toEqual(A_DATA);
  });
});

const PAGE_LOCK = "vetrate_silo_page";

// A page in another tab whose app is still running: it holds the page lock
// until the returned function is called, which is that page going away.
function pageStillOpenElsewhere() {
  let close;
  device.locks.manager("page in another tab").request(
    PAGE_LOCK,
    { mode: "shared" },
    () =>
      new Promise((resolve) => {
        close = resolve;
      }),
  );
  return () => close();
}

describe("the page lock: who holds it", () => {
  it("is held, shared, by a page that booted in VSO mode, until that page is gone", async () => {
    const { page } = await deviceWithTwoVeterans(device);
    expect(device.locks.holders(PAGE_LOCK)).toEqual([
      { owner: page.id, mode: "shared" },
    ]);

    const next = await device.reloadPage(page);
    expect(device.locks.holders(PAGE_LOCK)).toEqual([]);

    await next.boot();
    expect(device.locks.holders(PAGE_LOCK)).toEqual([
      { owner: next.id, mode: "shared" },
    ]);
  });

  it("is not taken by a single-user page", async () => {
    const page = await device.openPage();
    await page.boot();
    expect(device.locks.holders(PAGE_LOCK)).toEqual([]);
  });

  it("is taken by the page that turns VSO mode on, without a reload", async () => {
    const page = await device.openPage();
    await page.boot();
    await page.engine.createSilo(A_FIELDS);
    expect(device.locks.holders(PAGE_LOCK)).toEqual([
      { owner: page.id, mode: "shared" },
    ]);
  });

  // A page that loaded before VSO mode was turned on in another tab never
  // booted in VSO mode. If it is the one that switches, it must still be
  // waited for while it unloads.
  it("is taken by a page that switches without ever having booted in VSO mode", async () => {
    plant(device, { ...DEVICE_DATA, ...A_DATA });
    const page = await device.openPage();
    await page.boot();
    page.registry.addSilo({ ...A_FIELDS, legacy: true });
    const b = page.registry.addSilo(B_FIELDS);
    const [a] = page.registry.readRegistry().registry.silos;
    plant(device, { [ACTIVE_SILO_KEY]: a.id });
    expect(device.locks.holders(PAGE_LOCK)).toEqual([]);

    await page.switchTo(b.id);

    expect(device.locks.holders(PAGE_LOCK)).toEqual([
      { owner: page.id, mode: "shared" },
    ]);
  });

  it("is not taken by a boot that could not open the workspace", async () => {
    const { page } = await deviceWithTwoVeterans(device);
    plant(device, { [VSO_REGISTRY_KEY]: "{not json" });
    const next = await device.reloadPage(page);
    await next.boot();
    expect(device.locks.holders(PAGE_LOCK)).toEqual([]);
  });

  it("lets two pages on the same veteran run side by side", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    pageStillOpenElsewhere();
    await flush();

    const next = await device.reloadPage(page);
    const state = await next.boot();

    expect(state).toMatchObject({ mode: "vso", siloId: a.id });
    expect(device.locks.holders(PAGE_LOCK)).toHaveLength(2);
  });
});

describe("the page lock: no keys are loaded while an old page is alive", () => {
  it("waits for a page on the previous veteran before loading the snapshot", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    const closeOtherPage = pageStillOpenElsewhere();
    await page.switchTo(a.id);
    const next = await device.reloadPage(page);

    const booting = next.boot();
    await vi.advanceTimersByTimeAsync(next.engine.LOCK_WAIT_NOTICE_MS);

    expect(veteranData(device)).toEqual({});
    expect(journal(device)).toEqual({ phase: "unparking", silo: a.id });
    expect(document.querySelector(NOTICE_SELECTOR).textContent).toBe(
      next.engine.PAGE_WAIT_NOTICE,
    );

    closeOtherPage();
    expect(await booting).toMatchObject({ mode: "vso", unparked: true });
    expect(veteranData(device)).toEqual(A_DATA);
    expect(document.querySelector(NOTICE_SELECTOR)).toBeNull();
    expect(device.locks.holders(PAGE_LOCK)).toEqual([
      { owner: next.id, mode: "shared" },
    ]);
  });

  it("removes what that page wrote before it went", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    const closeOtherPage = pageStillOpenElsewhere();
    await page.switchTo(a.id);
    const next = await device.reloadPage(page);

    const booting = next.boot();
    await flush();
    // A page that had not yet heard of the switch gets one last write in.
    plant(device, { vet_rate_veteran_profile: "written by the old page" });
    closeOtherPage();
    await booting;

    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("waits the same way before opening a workspace that has nothing parked", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    const closeOtherPage = pageStillOpenElsewhere();
    await page.switchTo(b.id);
    const first = await device.reloadPage(page);
    const settled = vi.fn();

    const booting = first.boot();
    booting.then(settled);
    await vi.advanceTimersByTimeAsync(5000);
    expect(settled).not.toHaveBeenCalled();
    plant(device, {
      vet_rate_veteran_profile: A_DATA.vet_rate_veteran_profile,
    });

    closeOtherPage();
    expect(await booting).toMatchObject({ siloId: b.id, unparked: false });
    expect(veteranData(device)).toEqual({});
  });
});

describe("boot: live keys and an older snapshot", () => {
  // The live keys are the newer copy, so the older snapshot is read for its
  // park number and no further: one that can no longer be opened must not
  // stop the workspace.
  it("does not open the snapshot when live keys are present", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    await page.switchTo(a.id);
    const { page: unparked } = await bootNext(device, page);
    const next = await device.reloadPage(unparked);
    const open = vi.fn(async () => {
      throw new Error("bad tag");
    });

    const state = await next.boot({
      unlock: async () => ({ seal: async (payload) => payload, open }),
    });

    expect(state).toMatchObject({ mode: "vso", lastSessionUnlocked: true });
    expect(open).not.toHaveBeenCalled();
    expect(veteranData(device)).toEqual(A_DATA);
  });
});

describe("boot: what unpark must not do", () => {
  it("never restores a device key out of a snapshot", async () => {
    const scenario = await deviceWithTwoVeterans(device);
    const { a, b } = scenario;
    let { page } = scenario;
    await page.switchTo(b.id);
    const poisoned = {
      seal: async (payload) => payload,
      open: async (sealed) => ({
        ...sealed,
        entries: [
          ...sealed.entries,
          [ACTIVE_SILO_KEY, "ffffffffffff"],
          ["vet_rate_wrapped_key_vso_test", "replaced"],
        ],
      }),
    };
    ({ page } = await bootNext(device, page));
    await page.switchTo(a.id);

    await bootNext(device, page, { unlock: async () => poisoned });

    expect(device.disk.get(ACTIVE_SILO_KEY)).toBe(a.id);
    expect(device.disk.get("vet_rate_wrapped_key_vso_test")).toBe(
      "wrapped-key-material",
    );
    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("does not run the storage swap through the auto-backup patch", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    await page.switchTo(a.id);

    const next = await device.reloadPage(page);
    next.engine.installWriteGuard();
    next.autoBackup.startAutoBackup();
    await next.boot();
    await vi.advanceTimersByTimeAsync(5000);

    expect(veteranData(device)).toEqual(A_DATA);
    expect(device.idb.names()).not.toContain("VetRateAutoBackup");

    // Control: the patch is live, so the same key written by the app does
    // schedule a backup.
    localStorage.setItem("vet_rate_my_ratings", A_DATA.vet_rate_my_ratings);
    await vi.advanceTimersByTimeAsync(5000);
    expect(device.idb.names()).toContain("VetRateAutoBackup");
    next.autoBackup.stopAutoBackup();
  });
});

describe("boot: the unlock step and the session marker", () => {
  it("runs unlock after recovery and before any veteran database is opened", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    await page.switchTo(b.id);
    await bootNext(device, page);
    const next = await device.reloadPage(page);
    device.idb.control.opened.length = 0;
    const seen = {};
    const unlock = vi.fn(async (silo) => {
      seen.silo = silo;
      seen.opened = [...device.idb.control.opened];
      seen.journal = journal(device);
      return next.engine.IDENTITY_CODEC;
    });

    await next.boot({ unlock });

    expect(unlock).toHaveBeenCalledTimes(1);
    expect(seen.silo).toMatchObject({ id: b.id, legacy: false });
    expect(seen.opened).toEqual([]);
    expect(seen.journal).toBeNull();
  });

  it("does not unpark until unlock resolves, and does not hold the lock while it waits", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    await page.switchTo(a.id);
    const next = await device.reloadPage(page);
    let release;
    const unlock = () =>
      new Promise((resolve) => {
        release = () => resolve(next.engine.IDENTITY_CODEC);
      });

    const booting = next.boot({ unlock });
    await flush();

    expect(veteranData(device)).toEqual({});
    expect(journal(device)).toEqual({ phase: "unparking", silo: a.id });
    expect(device.locks.held("vetrate_silo_switch")).toBe(false);

    release();
    expect(await booting).toMatchObject({ mode: "vso", unparked: true });
    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("removes half-loaded keys before it waits to unlock, not after", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    await page.switchTo(a.id);
    plant(device, {
      vet_rate_veteran_profile: A_DATA.vet_rate_veteran_profile,
    });
    const next = await device.reloadPage(page);

    next.boot({ unlock: () => new Promise(() => {}) });
    await flush();

    expect(veteranData(device)).toEqual({});
    expect(journal(device)).toEqual({ phase: "unparking", silo: a.id });
  });

  it("removes a key that slipped in while it waited to unlock", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    await page.switchTo(a.id);
    const next = await device.reloadPage(page);
    const unlock = async () => {
      plant(device, { vet_rate_future_x: "written by a tab left behind" });
      return next.engine.IDENTITY_CODEC;
    };

    expect(await next.boot({ unlock })).toMatchObject({ unparked: true });

    expect(veteranData(device)).toEqual(A_DATA);
  });
});

describe("boot: the session marker and the switch lock", () => {
  it("clears sessionStorage left over from another veteran and marks the session", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    expect(page.session.get("vetrate_session_silo")).toBe(a.id);

    // A reload on the same veteran keeps the tab's session storage.
    page.session.set("vet_rate_va_raw_data", "session data for A");
    const same = await device.reloadPage(page);
    await same.boot();
    expect(same.session.get("vet_rate_va_raw_data")).toBe("session data for A");

    // A tab whose session belongs to another veteran loses it.
    const stale = new Map([
      ["vetrate_session_silo", b.id],
      ["vet_rate_va_raw_data", "session data for B"],
    ]);
    const other = await device.openPage({ session: stale });
    await other.boot();
    expect([...stale]).toEqual([["vetrate_session_silo", a.id]]);
  });

  it("shows a notice if another tab holds the switch lock, then carries on", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    const next = await device.reloadPage(page);
    let releaseOther;
    device.locks.manager("another tab").request(
      "vetrate_silo_switch",
      () =>
        new Promise((resolve) => {
          releaseOther = resolve;
        }),
    );

    const booting = next.boot();
    await vi.advanceTimersByTimeAsync(next.engine.LOCK_WAIT_NOTICE_MS);
    const notice = document.querySelector(NOTICE_SELECTOR);
    expect(notice.textContent).toBe(next.engine.SWITCH_WAIT_NOTICE);
    expect(notice.getAttribute("role")).toBe("alert");

    releaseOther();
    expect(await booting).toMatchObject({ mode: "vso", siloId: a.id });
    expect(document.querySelector(NOTICE_SELECTOR)).toBeNull();
  });

  it("boots without Web Locks when the browser has none", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    const next = await device.reloadPage(page, { webLocks: false });
    expect(await next.boot()).toMatchObject({ mode: "vso", siloId: a.id });
  });
});
