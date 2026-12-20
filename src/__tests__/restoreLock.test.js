/** Starting the app waits for a restore in another tab, and for nothing else. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createFakeIndexedDB } from "./helpers/fakeIndexedDB";
import { createFakeLocks } from "./helpers/fakeWebLocks";

vi.mock("idb-keyval", () => import("./helpers/fakeKeyval"));

const locks = createFakeLocks();
let openTab;

beforeEach(() => {
  window.indexedDB = createFakeIndexedDB().indexedDB;
  openTab = async (name) => {
    vi.resetModules();
    const tab = await import("../utils/restorePoint");
    const use = () =>
      Object.defineProperty(navigator, "locks", {
        configurable: true,
        value: locks.manager(name),
      });
    return {
      start: (onWait) => (use(), tab.findUnfinishedRestore(onWait)),
      restore: (run) => (use(), tab.runOneRestore(run)),
    };
  };
});

afterEach(() => {
  delete navigator.locks;
  delete window.indexedDB;
});

it("two tabs opened together do not wait for each other", async () => {
  const [first, second] = [await openTab("one"), await openTab("two")];
  const onWait = vi.fn();
  const starts = [first.start(onWait), second.start(onWait)];
  expect(await Promise.all(starts)).toEqual([null, null]);
  expect(onWait).not.toHaveBeenCalled();
});

it("a tab opened during a restore waits until it is done, and says so", async () => {
  const [first, second] = [await openTab("one"), await openTab("two")];
  let finish;
  const restoring = first.restore(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const onWait = vi.fn();
  let started = false;
  const starting = second.start(onWait).then(() => (started = true));
  await vi.waitFor(() => expect(onWait).toHaveBeenCalledTimes(1));
  expect(started).toBe(false);
  finish();
  await restoring;
  await starting;
  expect(started).toBe(true);
});
