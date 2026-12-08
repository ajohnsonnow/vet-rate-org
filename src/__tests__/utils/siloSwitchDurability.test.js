/**
 * Veteran switch engine: a lock must survive the browser dying straight after
 * it (docs/VSO_SILOS_SPEC.md section 3.4 step 8, amended 2026-10-11).
 *
 * A browser writes localStorage to disk some time after the page asked, and a
 * snapshot at once. Killed in between, it starts again with localStorage as
 * it was earlier: here that is staged by putting an earlier copy of the
 * device's localStorage back and opening a new page with a new session, which
 * is all a restarted browser has. Every park is numbered so that boot can tell
 * that state from a session that simply closed without locking.
 *
 * All veteran data here is invented.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSiloDevice } from "../helpers/siloTestPage";
import {
  A_DATA,
  B_DATA,
  GENERATION_KEY,
  SNAPSHOT_DB,
  bootNext,
  deviceWithTwoVeterans,
  journal,
  journalPhases,
  plant,
  restartBrowser,
  rollBackStorage,
  snapshotGeneration,
  snapshotOf,
  veteranData,
} from "../helpers/siloScenario";
import { ACTIVE_SILO_KEY } from "../../utils/siloScope";

let device;

beforeEach(() => {
  vi.useFakeTimers();
  device = createSiloDevice();
});

afterEach(() => {
  device.dispose();
  vi.useRealTimers();
});

const EDIT_KEY = "vet_rate_my_ratings";
const EDITED = '[{"name":"Knee","rating":30},{"name":"Back","rating":40}]';
const EDITED_DATA = { ...A_DATA, [EDIT_KEY]: EDITED };

const REPLACED = {
  unparked: true,
  lastSessionUnlocked: false,
  lastSessionReplaced: true,
};
const KEPT_AS_UNLOCKED = {
  unparked: false,
  lastSessionUnlocked: true,
  lastSessionReplaced: false,
};
const ALREADY_IN_PLACE = {
  unparked: false,
  lastSessionUnlocked: false,
  lastSessionReplaced: false,
};

// Veteran A edits, then locks; `saved` is localStorage as it stood before the
// edit, which is what the disk still holds if the browser dies soon after.
async function editThenLock() {
  const { page, a, b } = await deviceWithTwoVeterans(device);
  const saved = new Map(device.disk);
  localStorage.setItem(EDIT_KEY, EDITED);
  await page.switchTo(a.id);
  return { page, a, b, saved };
}

describe("a lock, then the browser dies before localStorage is saved", () => {
  it("loads the locked state in place of the older keys, and says so", async () => {
    const { a, saved } = await editThenLock();
    expect(snapshotOf(device, a)).toEqual(EDITED_DATA);

    rollBackStorage(device, saved);
    expect(veteranData(device)).toEqual(A_DATA);
    expect(journal(device)).toBeNull();
    const { state } = await restartBrowser(device);

    expect(state).toEqual({ mode: "vso", siloId: a.id, ...REPLACED });
    expect(veteranData(device)).toEqual(EDITED_DATA);
    expect(journal(device)).toBeNull();
    expect(device.disk.get(GENERATION_KEY)).toBe("1");
  });

  it("does not park the older keys over the edit at the next lock", async () => {
    const { a, saved } = await editThenLock();
    rollBackStorage(device, saved);
    const { page } = await restartBrowser(device);

    await page.switchTo(a.id);

    expect(snapshotOf(device, a)).toEqual(EDITED_DATA);
    expect(snapshotGeneration(device, a)).toBe(2);
    const { state } = await bootNext(device, page);
    expect(state).toMatchObject({ unparked: true, lastSessionReplaced: false });
    expect(veteranData(device)).toEqual(EDITED_DATA);
  });

  it("keeps the keys untouched when localStorage saved the edit but not the lock", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    localStorage.setItem(EDIT_KEY, EDITED);
    const saved = new Map(device.disk);
    await page.switchTo(a.id);

    rollBackStorage(device, saved);
    const { page: restarted, state } = await restartBrowser(device);

    expect(state).toEqual({ mode: "vso", siloId: a.id, ...ALREADY_IN_PLACE });
    expect(veteranData(device)).toEqual(EDITED_DATA);
    // Nothing was removed and put back, so no other tab was told of a switch.
    expect(journalPhases(restarted)).toEqual([]);
    // localStorage now knows of that park: the next start has nothing to do.
    expect(device.disk.get(GENERATION_KEY)).toBe("1");
    const again = await restartBrowser(device);
    expect(again.state).toEqual({
      mode: "vso",
      siloId: a.id,
      ...KEPT_AS_UNLOCKED,
    });
  });

  it("does the same after a switch: the veteran who was left gets their edit back", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    const saved = new Map(device.disk);
    localStorage.setItem(EDIT_KEY, EDITED);
    await page.switchTo(b.id);

    rollBackStorage(device, saved);
    const { page: restarted, state } = await restartBrowser(device);

    // Storage went back to before the switch, so A is the active veteran.
    expect(state).toEqual({ mode: "vso", siloId: a.id, ...REPLACED });
    expect(veteranData(device)).toEqual(EDITED_DATA);
    await restarted.switchTo(b.id);
    await bootNext(device, restarted);
    expect(veteranData(device)).toEqual({});
  });
});

describe("what replacing the older keys does and does not cover", () => {
  it("honours an edit that removed a key: the older copy of it does not come back", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    const saved = new Map(device.disk);
    localStorage.removeItem("vetrate_ai_consent");
    const withoutConsent = veteranData(device);
    await page.switchTo(a.id);

    rollBackStorage(device, saved);
    expect(veteranData(device)).toHaveProperty("vetrate_ai_consent", "true");
    const { state } = await restartBrowser(device);

    expect(state).toEqual({ mode: "vso", siloId: a.id, ...REPLACED });
    expect(veteranData(device)).toEqual(withoutConsent);
  });

  // With a journal the keys in place are leftovers of an unfinished switch,
  // not a session's work: clearing them is not "replacing" anything.
  it("does not report a load that a journal asked for as replacing a session", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    await page.switchTo(a.id);
    const unlock = async () => {
      plant(device, { vet_rate_future_x: "a stray late write" });
      return page.engine.IDENTITY_CODEC;
    };

    const { state } = await bootNext(device, page, { unlock });

    expect(state).toEqual({
      mode: "vso",
      siloId: a.id,
      unparked: true,
      lastSessionUnlocked: false,
      lastSessionReplaced: false,
    });
    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("stops rather than keep the older keys when the newer snapshot cannot be opened", async () => {
    const { a, saved } = await editThenLock();
    rollBackStorage(device, saved);

    const { state } = await restartBrowser(device, {
      unlock: async () => ({
        seal: async (payload) => payload,
        open: async () => {
          throw new Error("bad tag");
        },
      }),
    });

    expect(state).toEqual({ mode: "blocked", reason: "workspace-unreadable" });
    expect(veteranData(device)).toEqual(A_DATA);
    expect(snapshotOf(device, a)).toEqual(EDITED_DATA);
  });
});

describe("the other order: the keys left behind really are the newer ones", () => {
  // Park, come back, edit, and close the tab without locking.
  async function lockThenEdit() {
    const scenario = await deviceWithTwoVeterans(device);
    await scenario.page.switchTo(scenario.a.id);
    const { page } = await bootNext(device, scenario.page);
    localStorage.setItem(EDIT_KEY, EDITED);
    return { ...scenario, page };
  }

  it("keeps them over a reload, and does not open the snapshot", async () => {
    const { page, a } = await lockThenEdit();
    const open = vi.fn();

    const { state } = await bootNext(device, page, {
      unlock: async () => ({ seal: async (payload) => payload, open }),
    });

    expect(state).toEqual({ mode: "vso", siloId: a.id, ...KEPT_AS_UNLOCKED });
    expect(veteranData(device)).toEqual(EDITED_DATA);
    expect(snapshotOf(device, a)).toEqual(A_DATA);
    expect(open).not.toHaveBeenCalled();
  });

  it("keeps them when the whole browser is restarted", async () => {
    const { a } = await lockThenEdit();

    const { state } = await restartBrowser(device);

    expect(state).toEqual({ mode: "vso", siloId: a.id, ...KEPT_AS_UNLOCKED });
    expect(veteranData(device)).toEqual(EDITED_DATA);
  });

  it("keeps them when another veteran was parked after this one", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    await page.switchTo(b.id);
    const { page: asB } = await bootNext(device, page);
    plant(device, B_DATA);
    await asB.switchTo(a.id);
    await bootNext(device, asB);
    localStorage.setItem(EDIT_KEY, EDITED);
    // One number for the device: B's park is the later one, and loading A's
    // older snapshot did not take the device's number back down.
    expect(snapshotGeneration(device, a)).toBe(1);
    expect(snapshotGeneration(device, b)).toBe(2);
    expect(device.disk.get(GENERATION_KEY)).toBe("2");

    const { state } = await restartBrowser(device);

    expect(state).toEqual({ mode: "vso", siloId: a.id, ...KEPT_AS_UNLOCKED });
    expect(veteranData(device)).toEqual(EDITED_DATA);
  });

  it("keeps a key written by a tab that finished booting first", async () => {
    const { a, saved } = await editThenLock();
    rollBackStorage(device, saved);
    // While this tab opens the newer snapshot, another one has already loaded
    // it and its app has gone on to write.
    const open = async (sealed) => {
      plant(device, {
        ...EDITED_DATA,
        [GENERATION_KEY]: "1",
        vet_rate_future_x: "written by the tab that booted first",
      });
      return sealed;
    };

    const { state } = await restartBrowser(device, {
      unlock: async () => ({ seal: async (payload) => payload, open }),
    });

    expect(state).toEqual({ mode: "vso", siloId: a.id, ...KEPT_AS_UNLOCKED });
    expect(veteranData(device)).toEqual({
      ...EDITED_DATA,
      vet_rate_future_x: "written by the tab that booted first",
    });
  });
});

describe("a kill between the two writes of a park", () => {
  it("number written, snapshot not: the live keys stay and the next park is numbered past it", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    localStorage.setItem(EDIT_KEY, EDITED);
    device.idb.control.stallWrites = true;
    page.switchTo(a.id).catch(() => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(device.disk.get(GENERATION_KEY)).toBe("1");
    expect(snapshotOf(device, a)).toBeUndefined();

    device.idb.control.stallWrites = false;
    const { page: restarted, state } = await restartBrowser(device);

    expect(state).toEqual({ mode: "vso", siloId: a.id, ...KEPT_AS_UNLOCKED });
    expect(veteranData(device)).toEqual(EDITED_DATA);
    expect(journal(device)).toBeNull();

    await restarted.switchTo(a.id);
    expect(snapshotGeneration(device, a)).toBe(2);
    expect(device.disk.get(GENERATION_KEY)).toBe("2");
    expect(snapshotOf(device, a)).toEqual(EDITED_DATA);
  });

  it("snapshot written, and localStorage kept the journal but not the number: nothing is replaced", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    localStorage.setItem(EDIT_KEY, EDITED);
    let saved = null;
    page.fault = (_op, key) => {
      if (key === GENERATION_KEY) saved ??= new Map(device.disk);
    };
    await page.switchTo(a.id);
    expect(JSON.parse(saved.get("vetrate_silo_switch_journal")).phase).toBe(
      "begin",
    );
    expect(saved.has(GENERATION_KEY)).toBe(false);

    rollBackStorage(device, saved);
    const { state } = await restartBrowser(device);

    expect(state).toEqual({ mode: "vso", siloId: a.id, ...ALREADY_IN_PLACE });
    expect(veteranData(device)).toEqual(EDITED_DATA);
    expect(journal(device)).toBeNull();
    expect(device.disk.get(GENERATION_KEY)).toBe("1");
  });

  it("refuses the park when the number cannot be written, and changes nothing", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    page.fault = (_op, key) => {
      if (key === GENERATION_KEY) {
        throw new DOMException(
          "The quota has been exceeded.",
          "QuotaExceededError",
        );
      }
    };

    await expect(page.switchTo(a.id)).rejects.toMatchObject({
      code: "PARK_FAILED",
    });

    expect(veteranData(device)).toEqual(A_DATA);
    expect(journal(device)).toBeNull();
    expect(snapshotOf(device, a)).toBeUndefined();
    expect(device.disk.get(ACTIVE_SILO_KEY)).toBe(a.id);
  });

  it("refuses the park when the record does not read back with its number", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    let connections = 0;
    device.idb.control.onConnection = (_connection, name) => {
      if (name !== SNAPSHOT_DB) return;
      connections += 1;
      if (connections === 2) {
        device.idb.records(SNAPSHOT_DB, "snapshot")[0].generation = 7;
      }
    };

    await expect(page.switchTo(a.id)).rejects.toMatchObject({
      code: "PARK_VERIFY_FAILED",
    });

    expect(veteranData(device)).toEqual(A_DATA);
    expect(journal(device)).toBeNull();
  });
});

describe("park numbers", () => {
  it("go up by one with every park on the device, in the record and in the device key", async () => {
    const scenario = await deviceWithTwoVeterans(device);
    const { a, b } = scenario;
    let { page } = scenario;
    expect(device.disk.has(GENERATION_KEY)).toBe(false);

    await page.switchTo(b.id);
    expect(snapshotGeneration(device, a)).toBe(1);
    ({ page } = await bootNext(device, page));
    await page.switchTo(b.id);
    expect(snapshotGeneration(device, b)).toBe(2);
    ({ page } = await bootNext(device, page));
    await page.switchTo(a.id);
    expect(snapshotGeneration(device, b)).toBe(3);

    expect(snapshotGeneration(device, a)).toBe(1);
    expect(device.disk.get(GENERATION_KEY)).toBe("3");
  });

  it("is a device key: it is never parked with a veteran or removed with one", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    await page.switchTo(b.id);

    expect(Object.keys(snapshotOf(device, a))).not.toContain(GENERATION_KEY);
    expect(device.disk.get(GENERATION_KEY)).toBe("1");
  });

  it("reads a number it cannot parse as none, and repairs it", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    await page.switchTo(a.id);
    const { page: unparked } = await bootNext(device, page);
    device.disk.set(GENERATION_KEY, "not a number");

    const { state } = await bootNext(device, unparked);

    expect(state).toEqual({ mode: "vso", siloId: a.id, ...ALREADY_IN_PLACE });
    expect(veteranData(device)).toEqual(A_DATA);
    expect(device.disk.get(GENERATION_KEY)).toBe("1");
  });

  it("never lets a snapshot written before parks were numbered replace live keys", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    await page.switchTo(a.id);
    const { page: unparked } = await bootNext(device, page);
    delete device.idb.records(SNAPSHOT_DB, "snapshot")[0].generation;
    device.disk.delete(GENERATION_KEY);
    localStorage.setItem(EDIT_KEY, EDITED);

    const { state } = await bootNext(device, unparked);

    expect(state).toEqual({ mode: "vso", siloId: a.id, ...KEPT_AS_UNLOCKED });
    expect(veteranData(device)).toEqual(EDITED_DATA);
  });
});
