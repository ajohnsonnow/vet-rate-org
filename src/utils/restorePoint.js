/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * The copy of the veteran's data that is made before a restore changes it.
 *
 * There are two slots, so a new copy never overwrites the last good one: a
 * restore writes to the spare slot, marks it unfinished, changes the data, and
 * only then makes that slot the current one. A mark that is still there when
 * the app starts means the restore was cut off, and the copy it names holds
 * the data from before.
 *
 * The browser writes localStorage to disk a few seconds after the app does. If
 * it dies in between, localStorage comes back as it was before the restore,
 * next to the restored documents. So a finished restore that changed work in
 * localStorage also leaves the restore count here. When the count is another
 * one at the next start, and all work is exactly what the copy holds, the
 * restore is taken for unfinished after all.
 */

import { findBackupEntry, isChangeToWork } from "./backupRegistry";
import { readCount } from "./restoreGuard";
import { del, get, set } from "./siloKeyval";

const SLOTS = [
  "vetrate_import_restore_point",
  "vetrate_import_restore_point_b",
];
const STATE_KEY = "vetrate_import_restore_state";
const RESTORE_LOCK = "vetrate_restore";

const otherSlot = (slot) => SLOTS.find((candidate) => candidate !== slot);

async function readState() {
  const state = await get(STATE_KEY);
  return {
    current: SLOTS.includes(state?.current) ? state.current : SLOTS[0],
    unfinished: SLOTS.includes(state?.unfinished) ? state.unfinished : null,
    count: typeof state?.count === "string" ? state.count : null,
  };
}

async function writeState(state) {
  await set(STATE_KEY, state);
  const stored = await readState();
  if (
    stored.current !== state.current ||
    stored.unfinished !== state.unfinished
  ) {
    throw new Error("The restore point could not be marked.");
  }
}

/**
 * Save a copy in the spare slot and read it back.
 * @returns {Promise<string|null>} The slot, or null when it was not saved
 */
export async function saveRestorePoint(backup) {
  try {
    const slot = otherSlot((await readState()).current);
    const record = JSON.stringify({
      savedAt: new Date().toISOString(),
      backup,
    });
    await del(slot);
    await set(slot, record);
    if ((await get(slot)) === record) return slot;
  } catch (error) {
    console.error("Failed to save a restore point:", error?.name);
  }
  return null;
}

/** From here until finishRestore or dropRestorePoint, `slot` is needed. */
export async function markUnfinished(slot) {
  await writeState({ ...(await readState()), unfinished: slot });
}

// Without the summaries the app works out from the documents.
const isOwnWork = (key) => isChangeToWork(key) && !findBackupEntry(key).summary;

/**
 * The data was changed and checked: `slot` is what Undo goes back to.
 * @param {string} slot
 * @param {string[]} [changedKeys] - What the restore changed in localStorage
 */
export async function finishRestore(slot, changedKeys = []) {
  const count = changedKeys.some(isOwnWork) ? readCount() : null;
  await writeState({ current: slot, unfinished: null, count });
  await del(otherSlot(slot)).catch(() => {});
}

/** The data is as `slot` has it, so the last good copy stays the current one. */
export async function dropRestorePoint(slot) {
  const { current } = await readState();
  await writeState({ current, unfinished: null });
  if (slot !== current) await del(slot).catch(() => {});
}

/**
 * What Undo goes back to: an unfinished restore's copy first.
 * @returns {Promise<{slot: string, unfinished: boolean, savedAt: string, backup: Object}|null>}
 */
export async function readRestorePoint() {
  const { current, unfinished } = await readState();
  const slot = unfinished ?? current;
  const raw = await get(slot);
  return raw
    ? { ...JSON.parse(raw), slot, unfinished: unfinished !== null }
    : null;
}

let running = false;

export const isRestoreRunning = () => running;

const hasLocks = () => typeof navigator?.locks?.request === "function";

/**
 * One restore at a time, across every open tab. The browser lets go of the
 * lock by itself when a tab closes or crashes.
 */
export async function runOneRestore(run) {
  if (running) throw new Error("A restore is already running.");
  running = true;
  try {
    return hasLocks()
      ? await navigator.locks.request(RESTORE_LOCK, run)
      : await run();
  } finally {
    running = false;
  }
}

function readWork(read, keys) {
  return keys
    .filter(isOwnWork)
    .sort((a, b) => (a < b ? -1 : 1))
    .map((key) => [key, read(key)]);
}

async function cameBackOld({ count }) {
  if (count === null || readCount() === count) return false;
  const { data = {} } = (await readRestorePoint())?.backup ?? {};
  const before = readWork((key) => data[key], Object.keys(data));
  const keys = Array.from(localStorage, (_, i) => localStorage.key(i));
  const now = readWork((key) => localStorage.getItem(key), keys);
  return before.length > 0 && JSON.stringify(before) === JSON.stringify(now);
}

/**
 * For the start of the app: the copy from a restore that was cut off, or null.
 * Waits for a restore that another tab is still running, but not for other tabs
 * that are starting too.
 * @param {() => void} [onWait] - Called when there is one to wait for
 */
export async function findUnfinishedRestore(onWait) {
  const read = async () => {
    const state = await readState();
    const { current } = state;
    if (!state.unfinished) {
      if (!(await cameBackOld(state))) return null;
      await markUnfinished(current);
    }
    const point = await readRestorePoint();
    if (point) return { savedAt: point.savedAt };
    await writeState({ current, unfinished: null });
    return null;
  };
  if (!hasLocks()) return read();
  const BUSY = Symbol("busy");
  const result = await navigator.locks.request(
    RESTORE_LOCK,
    { mode: "shared", ifAvailable: true },
    (lock) => (lock ? read() : BUSY),
  );
  if (result !== BUSY) return result;
  onWait?.();
  return navigator.locks.request(RESTORE_LOCK, { mode: "shared" }, read);
}
