/**
 * Vet-Rate.org - Data Persistence Protection Utility
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Tracks unsaved changes and manages the "Bunker Backup" warning system
 * Prevents data loss from cache clearing or accidental tab closure
 */

import { isChangeToWork, isEmptyValue } from "./backupRegistry";
import { checkHasUnsavedChanges } from "./persistentStorage";
import { setBeforeUnloadRemover } from "./beforeUnloadGuard";

const LAST_BACKUP_KEY = "vetrate_last_backup_timestamp";
const DATA_HASH_KEY = "vetrate_data_hash";

function readWork() {
  const work = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key === null || !isChangeToWork(key)) continue;
    const value = localStorage.getItem(key);
    if (!isEmptyValue(value)) work.push(`${key}=${value}`);
  }
  return work.sort((a, b) => (a < b ? -1 : 1));
}

/**
 * A short fingerprint of the veteran's work, to tell whether it changed since
 * the last backup. Take it together with the backup, before any waiting.
 */
export function getDataHash(work = readWork()) {
  let hash = 0;
  for (const item of work) {
    for (let i = 0; i < item.length; i++) {
      hash = ((hash << 5) - hash + item.charCodeAt(i)) | 0;
    }
  }
  return hash.toString();
}

/**
 * Mark that a backup was just created
 * @param {string} [hash] - getDataHash() from when the backup was read, so a
 *   change made while it was uploading still counts as unsaved
 */
export function markBackupCreated(hash = getDataHash()) {
  localStorage.setItem(LAST_BACKUP_KEY, Date.now().toString());
  localStorage.setItem(DATA_HASH_KEY, hash);
}

/**
 * Check if there are unsaved changes since last backup
 * Returns true if data has changed and needs backup
 */
export function hasUnsavedChanges() {
  const lastBackupHash = localStorage.getItem(DATA_HASH_KEY);
  const work = readWork();
  if (!lastBackupHash) return work.length > 0;
  return lastBackupHash !== getDataHash(work);
}

function daysAgo(time) {
  const days = Math.floor((Date.now() - time) / (24 * 60 * 60 * 1000));
  if (days < 1) return "today";
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

/** One line for the backup screens. */
export function describeLastBackup() {
  const time = Number(localStorage.getItem(LAST_BACKUP_KEY));
  if (!time) return "No backup yet on this device.";
  const made = `Last backup: ${new Date(time).toLocaleDateString()} (${daysAgo(time)}).`;
  return hasUnsavedChanges() ? `${made} You have changed things since.` : made;
}

// The single `beforeunload` listener this module has ever registered, kept
// so the panic-redirect path (safetyRedirect.js) can remove it again before
// navigating away. A `beforeunload` handler that calls preventDefault()
// shows the browser's native "Leave site?" prompt, which blocks
// location.replace() the same as any other navigation - the panic key must
// never be blockable, so it disables this (and persistentStorage.js's
// file-handle guard, folded in below) before ever redirecting.
let beforeUnloadHandler = null;

// Consolidated check: this module's own localStorage-hash-based "Bunker
// Backup" comparison, OR persistentStorage.js's File-System-Access-API /
// IndexedDB file-handle flag. Two separate `beforeunload` listeners used to
// be registered (one per module) purely to gate the same native dialog -
// folding them into one registration here means there is only ever one
// listener reference for the panic path to remove (see
// persistentStorage.js's initUnsavedChangesWarning, now a no-op that defers
// to this).
function shouldWarnBeforeUnload() {
  return hasUnsavedChanges() || checkHasUnsavedChanges();
}

/**
 * Setup the beforeunload listener to warn about unsaved changes
 * Should be called once when the app loads
 */
export function setupBeforeUnloadWarning() {
  if (beforeUnloadHandler) return; // already registered - idempotent

  beforeUnloadHandler = (event) => {
    if (shouldWarnBeforeUnload()) {
      const message =
        "You have unsaved changes in your session. Please download your Bunker Backup file before leaving, or your work may be lost.";
      event.preventDefault();
      event.returnValue = message; // For legacy browsers
      return message;
    }
  };
  window.addEventListener("beforeunload", beforeUnloadHandler);
  setBeforeUnloadRemover(removeBeforeUnloadWarning);
}

/**
 * Remove the beforeunload warning so a navigation the veteran deliberately
 * chose (the panic redirect) can never be blocked by it. Safe to call even
 * if setupBeforeUnloadWarning() was never called.
 */
export function removeBeforeUnloadWarning() {
  if (!beforeUnloadHandler) return;
  window.removeEventListener("beforeunload", beforeUnloadHandler);
  beforeUnloadHandler = null;
}
