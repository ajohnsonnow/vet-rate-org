/**
 * Veteran switch engine: recovery from a crash at each journal phase
 * (docs/VSO_SILOS_SPEC.md section 3.4 step 5, AC6), and the boot states that
 * must not load the app.
 *
 * A crash is staged two ways. Where the engine is waiting on something (the
 * seal, the read-back), that thing never answers and the page is replaced,
 * exactly as if the tab had died. Where the engine is between two storage
 * writes, the next write throws; nothing after it in that sequence writes
 * again, so storage is left as a dead tab would leave it.
 *
 * All veteran data here is invented.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSiloDevice } from "../helpers/siloTestPage";
import {
  A_DATA,
  NOTICE_SELECTOR,
  bootNext,
  deviceWithTwoVeterans,
  expectBothVeteransIntact,
  journal,
  plant,
  plantJournal,
  snapshotOf,
  veteranData,
} from "../helpers/siloScenario";
import {
  ACTIVE_SILO_KEY,
  SILO_SWITCH_JOURNAL_KEY,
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
const hang = () => new Promise(() => {});
const identity = async (value) => value;

// Makes one storage write throw, but only once the journal has reached
// `phase`, so the write fails in the step under test.
function crashOnce(page, phase, isTheWrite) {
  page.fault = (op, key, area) => {
    if (area !== "local") return;
    if (journal(device)?.phase === phase && isTheWrite(op, key)) {
      throw new Error("crash");
    }
  };
}

function notice() {
  return document.querySelector(NOTICE_SELECTOR)?.textContent;
}

describe("a crash at begin", () => {
  it.each([
    ["before the snapshot was written", { seal: hang, open: identity }],
    [
      "after the snapshot was written, before it was checked",
      { seal: identity, open: hang },
    ],
  ])(
    "%s: throws the journal away and stays on the outgoing veteran",
    async (_label, codec) => {
      const { page, a, b } = await deviceWithTwoVeterans(device);
      // Never settles while this page lives; the page is about to be replaced.
      page.engine
        .switchSilo(b.id, { reload: page.reload, codec })
        .catch(() => {});
      await flush();
      expect(journal(device)).toEqual({ phase: "begin", from: a.id, to: b.id });

      const { page: next, state } = await bootNext(device, page);

      expect(state).toMatchObject({ mode: "vso", siloId: a.id });
      expect(journal(device)).toBeNull();
      expect(veteranData(device)).toEqual(A_DATA);
      expect(device.disk.get(ACTIVE_SILO_KEY)).toBe(a.id);
      expect(next.reload).not.toHaveBeenCalled();
      await expectBothVeteransIntact(device, next, a, b);
    },
  );

  it("does the same for a lock that crashed", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    plantJournal(device, { phase: "begin", from: a.id, to: a.id });

    const { state } = await bootNext(device, page);

    expect(state).toMatchObject({ mode: "vso", siloId: a.id });
    expect(journal(device)).toBeNull();
    expect(veteranData(device)).toEqual(A_DATA);
  });
});

describe("a crash at parked", () => {
  const partWay = () => {
    let removed = 0;
    return (op, key) => {
      if (op !== "removeItem" || isDeviceKey(key)) return false;
      removed += 1;
      return removed > 2;
    };
  };

  it.each([
    [
      "before any key was removed",
      () => (op, key) => op === "removeItem" && !isDeviceKey(key),
    ],
    ["part-way through removing the keys", partWay],
    [
      "after the keys were removed, before the journal moved on",
      () => (op, key) => op === "setItem" && key === SILO_SWITCH_JOURNAL_KEY,
    ],
  ])("%s: finishes the switch", async (_label, makeCrash) => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    crashOnce(page, "parked", makeCrash());

    await expect(page.switchTo(b.id)).rejects.toThrow("crash");
    expect(journal(device)).toEqual({ phase: "parked", from: a.id, to: b.id });
    expect(device.disk.get(ACTIVE_SILO_KEY)).toBe(a.id);
    expect(snapshotOf(device, a)).toEqual(A_DATA);

    const recovering = await device.reloadPage(page);
    recovering.session.set("vet_rate_va_raw_data", "session data for A");
    expect(await recovering.boot()).toEqual({ mode: "reloading" });
    expect(recovering.reload).toHaveBeenCalledTimes(1);
    expect(journal(device)).toEqual({ phase: "unparking", silo: b.id });
    expect(device.disk.get(ACTIVE_SILO_KEY)).toBe(b.id);
    expect(veteranData(device)).toEqual({});
    expect(recovering.session.size).toBe(0);

    const { page: next, state } = await bootNext(device, recovering);
    expect(state).toMatchObject({ mode: "vso", siloId: b.id });
    expect(journal(device)).toBeNull();
    await expectBothVeteransIntact(device, next, a, b);
  });

  it("finishes a switch whose active veteran was already moved (the order spec 3.4 step 4 gives)", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    await page.switchTo(b.id);
    plantJournal(device, { phase: "parked", from: a.id, to: b.id });

    const { page: next, state } = await bootNext(device, page);

    expect(state).toMatchObject({ mode: "vso", siloId: b.id });
    await expectBothVeteransIntact(device, next, a, b);
  });

  it("redoing it a second time changes nothing (idempotent)", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    await page.switchTo(b.id);
    const parked = { phase: "parked", from: a.id, to: b.id };

    plantJournal(device, parked);
    plant(device, { [ACTIVE_SILO_KEY]: a.id });
    const first = await device.reloadPage(page);
    expect(await first.boot()).toEqual({ mode: "reloading" });
    const afterFirst = new Map(device.disk);

    plantJournal(device, parked);
    plant(device, { [ACTIVE_SILO_KEY]: a.id });
    const second = await device.reloadPage(first);
    expect(await second.boot()).toEqual({ mode: "reloading" });

    expect(device.disk).toEqual(afterFirst);
    expect(snapshotOf(device, a)).toEqual(A_DATA);
    const { page: next } = await bootNext(device, second);
    await expectBothVeteransIntact(device, next, a, b);
  });
});

describe("a crash at unparking", () => {
  it("after the journal moved on, before the active veteran was set: sets it and reloads", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    crashOnce(
      page,
      "unparking",
      (op, key) => op === "setItem" && key === ACTIVE_SILO_KEY,
    );

    await expect(page.switchTo(b.id)).rejects.toThrow("crash");
    expect(journal(device)).toEqual({ phase: "unparking", silo: b.id });
    expect(device.disk.get(ACTIVE_SILO_KEY)).toBe(a.id);

    const recovering = await device.reloadPage(page);
    recovering.session.set("vet_rate_va_raw_data", "session data for A");
    expect(await recovering.boot()).toEqual({ mode: "reloading" });
    expect(device.disk.get(ACTIVE_SILO_KEY)).toBe(b.id);
    expect(recovering.session.size).toBe(0);

    const { page: next, state } = await bootNext(device, recovering);
    expect(state).toMatchObject({ mode: "vso", siloId: b.id });
    await expectBothVeteransIntact(device, next, a, b);
  });

  it("part-way through loading the keys: removes what was loaded and loads all of it again", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    await page.switchTo(a.id);

    const crashing = await device.reloadPage(page);
    let loaded = 0;
    crashing.fault = (op, key, area) => {
      if (area !== "local" || op !== "setItem" || isDeviceKey(key)) return;
      loaded += 1;
      if (loaded > 2) throw new Error("crash");
    };
    expect(await crashing.boot()).toEqual({
      mode: "blocked",
      reason: "workspace-unreadable",
    });
    expect(Object.keys(veteranData(device))).toHaveLength(2);
    expect(journal(device)).toEqual({ phase: "unparking", silo: a.id });

    const { state } = await bootNext(device, crashing);

    expect(state).toMatchObject({ mode: "vso", siloId: a.id, unparked: true });
    expect(veteranData(device)).toEqual(A_DATA);
    expect(journal(device)).toBeNull();
  });

  it("after the keys were loaded, before the journal was deleted: loads them again", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    await page.switchTo(a.id);

    const crashing = await device.reloadPage(page);
    crashing.fault = (op, key, area) => {
      if (area !== "local") return;
      if (op === "removeItem" && key === SILO_SWITCH_JOURNAL_KEY) {
        throw new Error("crash");
      }
    };
    expect((await crashing.boot()).mode).toBe("blocked");
    expect(veteranData(device)).toEqual(A_DATA);
    expect(journal(device)).toEqual({ phase: "unparking", silo: a.id });

    const { state } = await bootNext(device, crashing);

    expect(state).toMatchObject({ mode: "vso", unparked: true });
    expect(veteranData(device)).toEqual(A_DATA);
    expect(journal(device)).toBeNull();
  });
});

describe("unparking: stray keys and repeating it", () => {
  it("removes a stray key another tab wrote before loading the snapshot", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    await page.switchTo(b.id);
    plant(device, {
      vet_rate_veteran_profile: A_DATA.vet_rate_veteran_profile,
    });

    const { state } = await bootNext(device, page);

    expect(state).toMatchObject({ mode: "vso", siloId: b.id });
    expect(veteranData(device)).toEqual({});
    expect(snapshotOf(device, a)).toEqual(A_DATA);
  });

  it("redoing it a second time changes nothing (idempotent)", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    await page.switchTo(a.id);

    const first = await device.reloadPage(page);
    expect(await first.boot()).toMatchObject({ mode: "vso", unparked: true });
    const afterFirst = new Map(device.disk);

    plantJournal(device, { phase: "unparking", silo: a.id });
    const second = await device.reloadPage(first);
    expect(await second.boot()).toMatchObject({ mode: "vso", unparked: true });

    expect(device.disk).toEqual(afterFirst);
  });
});

describe("boot states that must not load the app", () => {
  it("blocks on an unreadable registry and says so", async () => {
    const { page } = await deviceWithTwoVeterans(device);
    plant(device, { [VSO_REGISTRY_KEY]: "{not json" });
    const next = await device.reloadPage(page);

    expect(await next.boot()).toEqual({
      mode: "blocked",
      reason: "registry-unreadable",
    });
    expect(notice()).toBe(
      `${next.engine.BOOT_BLOCKED_NOTICE} (registry-unreadable)`,
    );
    expect(document.querySelector(NOTICE_SELECTOR).getAttribute("role")).toBe(
      "alert",
    );
    expect(veteranData(device)).toEqual(A_DATA);
    expect(next.engine.getSiloBootState().mode).toBe("blocked");
  });

  it("never puts a veteran's label in the notice", async () => {
    const { page } = await deviceWithTwoVeterans(device);
    device.disk.delete(ACTIVE_SILO_KEY);
    const next = await device.reloadPage(page);
    await next.boot();
    expect(notice()).not.toMatch(/AB|CD|CASE-/);
  });

  it("blocks when no listed veteran is active", async () => {
    const { page } = await deviceWithTwoVeterans(device);
    device.disk.delete(ACTIVE_SILO_KEY);
    const next = await device.reloadPage(page);
    expect(await next.boot()).toEqual({
      mode: "blocked",
      reason: "no-active-veteran",
    });
  });
});

describe("boot with a journal it cannot trust", () => {
  it.each([
    ["unparseable", "{not json"],
    ["missing its phase", JSON.stringify({ from: "a", to: "b" })],
    ["with an unknown phase", JSON.stringify({ phase: "done", silo: "a" })],
    ["begin without a target", JSON.stringify({ phase: "begin", from: "a" })],
    ["unparking without a veteran", JSON.stringify({ phase: "unparking" })],
    ["not an object", "null"],
  ])(
    "blocks on a journal that is %s, and leaves storage alone",
    async (_label, raw) => {
      const { page } = await deviceWithTwoVeterans(device);
      plant(device, { [SILO_SWITCH_JOURNAL_KEY]: raw });
      const before = new Map(device.disk);
      const next = await device.reloadPage(page);

      expect(await next.boot()).toEqual({
        mode: "blocked",
        reason: "journal-unreadable",
      });
      expect(device.disk).toEqual(before);
    },
  );

  it.each([
    [
      "begin from an unknown veteran",
      (a) => ({ phase: "begin", from: "ffffffffffff", to: a.id }),
    ],
    [
      "begin from a veteran that is not active",
      (a, b) => ({ phase: "begin", from: b.id, to: a.id }),
    ],
    [
      "parked to an unknown veteran",
      (a) => ({ phase: "parked", from: a.id, to: "ffffffffffff" }),
    ],
    [
      "parked between veterans neither of which is active",
      (a, b) => ({ phase: "parked", from: b.id, to: b.id }),
    ],
    [
      "unparking an unknown veteran",
      () => ({ phase: "unparking", silo: "ffffffffffff" }),
    ],
  ])(
    "blocks on a journal that does not fit the registry: %s",
    async (_label, make) => {
      const { page, a, b } = await deviceWithTwoVeterans(device);
      plantJournal(device, make(a, b));
      const before = new Map(device.disk);
      const next = await device.reloadPage(page);

      expect(await next.boot()).toEqual({
        mode: "blocked",
        reason: "journal-inconsistent",
      });
      expect(device.disk).toEqual(before);
    },
  );
});

describe("boot when the workspace cannot be read", () => {
  it.each([
    [
      "the snapshot cannot be opened",
      async () => {
        throw new Error("bad tag");
      },
    ],
    [
      "the snapshot is not in the expected shape",
      async () => ({ entries: "nope" }),
    ],
    [
      "a snapshot value is not a string",
      async () => ({ v: 1, entries: [["k", 1]] }),
    ],
  ])("blocks, with the journal kept, when %s", async (_label, open) => {
    const { page, a } = await deviceWithTwoVeterans(device);
    await page.switchTo(a.id);
    const next = await device.reloadPage(page);
    const unlock = async () => ({ seal: identity, open });

    expect(await next.boot({ unlock })).toEqual({
      mode: "blocked",
      reason: "workspace-unreadable",
    });
    expect(veteranData(device)).toEqual({});
    expect(journal(device)).toEqual({ phase: "unparking", silo: a.id });
    expect(snapshotOf(device, a)).toEqual(A_DATA);

    // A later boot that can read it recovers everything.
    const { state } = await bootNext(device, next);
    expect(state).toMatchObject({ mode: "vso", unparked: true });
    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("blocks when the snapshot store does not answer in time", async () => {
    const { page, a } = await deviceWithTwoVeterans(device);
    await page.switchTo(a.id);
    const next = await device.reloadPage(page);
    device.idb.control.blockOpen = true;

    const booting = next.boot();
    await vi.advanceTimersByTimeAsync(next.engine.STORE_TIMEOUT_MS);

    expect(await booting).toMatchObject({ mode: "blocked" });
    expect(journal(device)).toEqual({ phase: "unparking", silo: a.id });
  });

  it("blocks when the migrated marker cannot be written", async () => {
    const { page } = await deviceWithTwoVeterans(device);
    const next = await device.reloadPage(page);
    device.idb.control.quotaFull = true;
    expect(await next.boot()).toMatchObject({ mode: "blocked" });
  });

  it("blocks when the write guard is not installed", async () => {
    const { page } = await deviceWithTwoVeterans(device);
    const next = await device.reloadPage(page);
    expect(await next.engine.bootSilo({ reload: next.reload })).toEqual({
      mode: "blocked",
      reason: "guard-unavailable",
    });
  });
});

describe("boot when another tab changed things meanwhile", () => {
  it("reloads when the active veteran changed after this page's database names were fixed", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    const next = await device.reloadPage(page);
    plant(device, { [ACTIVE_SILO_KEY]: b.id });

    expect(await next.boot()).toEqual({ mode: "reloading" });
    expect(next.reload).toHaveBeenCalledTimes(1);
    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("reloads when another tab began a switch while this one waited to unlock", async () => {
    const { page, a, b } = await deviceWithTwoVeterans(device);
    const next = await device.reloadPage(page);
    const unlock = async () => {
      plantJournal(device, { phase: "begin", from: a.id, to: b.id });
      return next.engine.IDENTITY_CODEC;
    };

    expect(await next.boot({ unlock })).toEqual({ mode: "reloading" });
    expect(veteranData(device)).toEqual(A_DATA);
  });

  it("reloads when the active veteran changed while this one waited to unlock", async () => {
    const { page, b } = await deviceWithTwoVeterans(device);
    const next = await device.reloadPage(page);
    const unlock = async () => {
      plant(device, { [ACTIVE_SILO_KEY]: b.id });
      return next.engine.IDENTITY_CODEC;
    };
    expect(await next.boot({ unlock })).toEqual({ mode: "reloading" });
  });

  it("blocks if the journal became unreadable while this one waited to unlock", async () => {
    const { page } = await deviceWithTwoVeterans(device);
    const next = await device.reloadPage(page);
    const unlock = async () => {
      plant(device, { [SILO_SWITCH_JOURNAL_KEY]: "{not json" });
      return next.engine.IDENTITY_CODEC;
    };
    expect(await next.boot({ unlock })).toEqual({
      mode: "blocked",
      reason: "journal-unreadable",
    });
  });

  it("goes back to single-user boot if a wipe removed the registry while it waited for the lock", async () => {
    const { page } = await deviceWithTwoVeterans(device);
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
    await flush();
    device.disk.clear();
    releaseOther();

    expect(await booting).toEqual({ mode: "single" });
  });
});
