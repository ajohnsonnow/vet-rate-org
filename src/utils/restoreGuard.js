/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * After a restore, every page that loaded before it still holds the old data
 * in memory: in React state, in the knowledge base cache, in half-filled
 * forms. The next save from such a page would write the old data over the
 * restored data. So each restore raises a number in localStorage, and a page
 * that started with a different number saves nothing more and reloads.
 *
 * The page that ran the restore also saves nothing more, but it waits for the
 * veteran to read the result before it reloads.
 */

import { stopAutoBackup } from "./autoBackup";
import { findBackupEntry } from "./backupRegistry";
import { clearBeforeUnloadWarning } from "./beforeUnloadGuard";

const COUNT_KEY = "vetrate_restore_count";

export const STALE_PAGE_MESSAGE =
  "A backup was just restored, so this page still shows the old data and cannot save. Reload the page, then try again.";

let watching = false;
let countAtStart = null;
let restoredHere = false;
let restoreIsWriting = false;
// A reload begun after the panic redirect would cancel it.
let leaving = false;

/** Raised by every restore; null where there was none, or storage is closed. */
export const readCount = () => {
  try {
    return localStorage.getItem(COUNT_KEY);
  } catch {
    return null;
  }
};

/** True once this page's copies of the data are from before a restore. */
export function isPageStale() {
  if (restoredHere) return true;
  if (!watching) return false;
  const count = readCount();
  return count !== null && count !== countAtStart;
}

function reloadIfStale() {
  if (restoredHere || leaving || !isPageStale()) return;
  leaving = true;
  stopAutoBackup();
  clearBeforeUnloadWarning();
  window.onbeforeunload = null;
  window.location.reload();
}

/** Call before the app reads any of the data it will work with. */
export function watchForRestores() {
  countAtStart = readCount();
  if (watching) return;
  watching = true;
  window.addEventListener("storage", (event) => {
    if (event.key === COUNT_KEY) reloadIfStale();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) reloadIfStale();
  });
  window.addEventListener("vetrate:panic-triggered", () => {
    leaving = true;
  });
}

/** For the write guard in siloSwitch.js. */
export function dropsStaleWrite(key) {
  if (restoreIsWriting || !isPageStale() || !findBackupEntry(key)) return false;
  reloadIfStale();
  return true;
}

/**
 * Run the one synchronous step that puts restored items into localStorage.
 * The number goes in last, and only if there is room: data comes first.
 */
export function writeRestoredItems(write) {
  restoreIsWriting = true;
  restoredHere = true;
  const count = (Number(readCount()) || 0) + 1;
  try {
    localStorage.removeItem(COUNT_KEY);
    write();
  } finally {
    restoreIsWriting = false;
    try {
      localStorage.setItem(COUNT_KEY, String(count));
    } catch {
      // Full to the last character. Other tabs are not told, but the restored
      // data is in place.
    }
  }
}
