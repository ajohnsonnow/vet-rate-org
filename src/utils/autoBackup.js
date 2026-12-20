/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Auto-Backup System - "Zero Data Loss Protocol"
 *
 * Automatically backs up ALL user data after every action to ensure
 * no veteran ever loses their claim information.
 *
 * Features:
 * - Snapshot about 2 seconds after a change to anything in backupRegistry.js
 * - IndexedDB for persistent browser storage
 * - Asks the browser to keep this site's data after the first save
 * - Auto-download backups to user's device (configurable)
 * - The Bunker lists the copies, restores one or deletes them all
 * - Multi-version history (keep last 10 backups)
 * - Backup status indicator in UI
 */

import {
  BACKUP_SCHEMA_VERSION,
  findBackupEntry,
  isChangeToWork,
  isEmptyValue,
  isWorkKey,
} from "./backupRegistry";
import { siloDbName } from "./siloDb";

// ============================================================================
// CONFIGURATION
// ============================================================================

const CONFIG = {
  DB_NAME: "VetRateAutoBackup",
  DB_VERSION: 1,
  BACKUP_STORE: "backups",
  MAX_BACKUPS: 10, // Keep last 10 backups
  AUTO_DOWNLOAD_ENABLED_KEY: "vetrate_auto_download_backups",
  LAST_BACKUP_KEY: "vetrate_last_backup_time",
  BACKUP_INTERVAL_MS: 2000, // Debounce: backup 2s after last change
  AUTO_DOWNLOAD_INTERVAL_HOURS: 24, // Auto-download every 24 hours
  // One copy of the documents next to the snapshots, not one in each: ten
  // copies of a C-File would fill the device.
  DOCUMENTS_RECORD_ID: "documents",
  MAX_DOCUMENTS_LENGTH: 20_000_000,
  PERSIST_ASKED_KEY: "vetrate_storage_persist_asked",
  PERSIST_ASK_AGAIN_MS: 30 * 24 * 60 * 60 * 1000,
};

const STOPPED = "Backup stopped";

/** For every question that deletes a claim. */
export const AUTOMATIC_COPY_NOTE =
  "An automatic copy may stay in this browser. You can restore or delete those copies in The Bunker, under Automatic copies.";

// ============================================================================
// INTERNAL STATE
// ============================================================================

let backupTimer = null;
let backupInProgress = false;
let backupListeners = [];
let _lastBackupTime = null;
// Goes up whenever backups are stopped or cancelled, so one that is already
// running writes nothing more.
let stopCount = 0;
let documentsWork = Promise.resolve();
let documentsFingerprint = null;
let persistAsked = false;
// The real (unwrapped) localStorage.setItem, captured once by startAutoBackup
// and restored by stopAutoBackup. Also doubles as the "already patched"
// guard: without it, a second startAutoBackup() call (nothing currently
// prevents that) would capture the *already-wrapped* setItem as "original"
// and wrap it again, chaining calls to the previous wrapper on every write
// instead of replacing it.
let originalSetItem = null;

// A real `localStorage` is an instance of the `Storage` interface - a
// "legacy platform object" whose spec-defined named-property setter
// intercepts `localStorage.setItem = fn` as an *instance* assignment (per
// WebIDL, that's indistinguishable from `localStorage.setItem = fn` meaning
// "write a storage entry named 'setItem'"). Verified directly (not assumed):
// Firefox and WebKit both follow that and silently no-op the override -
// `localStorage.getItem('setItem')` afterward holds the wrapper's own source
// code, and every write still goes through the ORIGINAL, unpatched setItem.
// Chromium happens not to enforce this for own-property overrides, which is
// why the instance-assignment approach used to look correct there. Patching
// the PROTOTYPE's setItem instead - an ordinary object, not a legacy
// platform object, so `[[DefineOwnProperty]]` there is ordinary - is
// unaffected by that trap and verified identical across Chromium, Firefox,
// and WebKit.
//
// Deliberately not `localStorage instanceof Storage`: verified directly, this
// project's own vitest+jsdom test environment gives `localStorage` and the
// bare global `Storage` reference from two different realms, so `instanceof`
// (and even `sessionStorage.constructor === Storage`) reads false for a
// genuine, unpatched `Storage` instance - the check would silently fall back
// to instance assignment even where the real bug is reproducible. Walking
// the actual prototype chain sidesteps that: it never compares against the
// `Storage` global at all, so it isn't sensitive to which realm exposed it.
// Falls back to instance assignment only for something with no real
// prototype chain, e.g. this project's test shim (src/__tests__/setup.js),
// a plain object literal - `Object.getPrototypeOf` on that is
// `Object.prototype` unconditionally.
function getStoragePatchTarget() {
  const proto = Object.getPrototypeOf(localStorage);
  return proto === Object.prototype ? null : proto;
}

function patchLocalStorageSetItem(fn) {
  const target = getStoragePatchTarget();
  if (target) {
    Object.defineProperty(target, "setItem", {
      value: fn,
      writable: true,
      configurable: true,
    });
  } else {
    localStorage.setItem = fn;
  }
}

// ============================================================================
// INDEXEDDB SETUP
// ============================================================================

/**
 * Open the backup database
 * @returns {Promise<IDBDatabase>}
 */
const openBackupDB = () => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(
      siloDbName(CONFIG.DB_NAME),
      CONFIG.DB_VERSION,
    );

    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      // Otherwise this open connection holds up the deletion in a wipe.
      db.onversionchange = () => db.close();
      resolve(db);
    };

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      // Create backups store if it doesn't exist
      if (!db.objectStoreNames.contains(CONFIG.BACKUP_STORE)) {
        const store = db.createObjectStore(CONFIG.BACKUP_STORE, {
          keyPath: "id",
          autoIncrement: true,
        });
        store.createIndex("timestamp", "timestamp", { unique: false });
        store.createIndex("type", "type", { unique: false });
      }
    };
  });
};

// ============================================================================
// BACKUP OPERATIONS
// ============================================================================

/**
 * Gather every listed item from localStorage, as the raw text it is stored as
 * @returns {Object} Backup in the format dataBackup.js restores
 */
const gatherAllData = () => {
  const timestamp = new Date().toISOString();
  const backup = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    version: BACKUP_SCHEMA_VERSION,
    timestamp,
    exportDate: timestamp,
    data: {},
  };

  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key === null || !findBackupEntry(key)) continue;
    const value = localStorage.getItem(key);
    if (value !== null) backup.data[key] = value;
  }

  // Calculate backup size
  backup.sizeBytes = new Blob([JSON.stringify(backup)]).size;
  backup.sizeMB = (backup.sizeBytes / (1024 * 1024)).toFixed(2);

  return backup;
};

/**
 * Save backup to IndexedDB
 * @param {Object} backup - Backup data
 * @param {Function} stopped - Whether backups were stopped since it began
 * @returns {Promise<number>} Backup ID
 */
const saveBackupToIndexedDB = async (backup, stopped) => {
  const db = await openBackupDB();
  if (stopped()) throw new Error(STOPPED);
  const transaction = db.transaction([CONFIG.BACKUP_STORE], "readwrite");
  const store = transaction.objectStore(CONFIG.BACKUP_STORE);

  return new Promise((resolve, reject) => {
    const backupRecord = {
      timestamp: backup.timestamp,
      type: "auto",
      data: backup,
      sizeBytes: backup.sizeBytes,
    };

    const request = store.add(backupRecord);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};

/**
 * Get all backups from IndexedDB
 * @returns {Promise<Array>} Array of backups
 */
export const getAllBackups = async () => {
  try {
    const db = await openBackupDB();
    const transaction = db.transaction([CONFIG.BACKUP_STORE], "readonly");
    const store = transaction.objectStore(CONFIG.BACKUP_STORE);

    return new Promise((resolve, reject) => {
      // Snapshots have numbers for ids, which sort before the documents
      // record, so a list of snapshots never loads the documents.
      const request = store.getAll(IDBKeyRange.upperBound(Infinity));
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    console.error("Error getting backups:", error);
    return [];
  }
};

/**
 * Clean up old backups (keep only MAX_BACKUPS)
 */
const cleanupOldBackups = async () => {
  try {
    const backups = await getAllBackups();

    if (backups.length > CONFIG.MAX_BACKUPS) {
      // Sort by timestamp (oldest first)
      backups.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

      // Delete oldest backups
      const toDelete = backups.slice(0, backups.length - CONFIG.MAX_BACKUPS);
      const db = await openBackupDB();
      const transaction = db.transaction([CONFIG.BACKUP_STORE], "readwrite");
      const store = transaction.objectStore(CONFIG.BACKUP_STORE);

      for (const backup of toDelete) {
        store.delete(backup.id);
      }
    }
  } catch (error) {
    console.error("Error cleaning up backups:", error);
  }
};

const openBackupStore = async (mode) => {
  const db = await openBackupDB();
  return db
    .transaction([CONFIG.BACKUP_STORE], mode)
    .objectStore(CONFIG.BACKUP_STORE);
};

const settled = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const readRecord = async (id) =>
  settled((await openBackupStore("readonly")).get(id));

// The app updates this count when the veteran removes documents. An empty
// store next to a count means the documents were lost, not deleted.
const documentsWereLost = (documents) => {
  if (documents.length > 0) return false;
  try {
    const summary = localStorage.getItem("vetrate_my_packet_meta");
    return JSON.parse(summary)?.documentCount > 0;
  } catch {
    return false;
  }
};

/**
 * Keep the single copy of the documents and the knowledge base in step with
 * the live ones. Documents the veteran deletes leave the copy too.
 */
const copyDocuments = async (stopped) => {
  const { readBackupStores } = await import("./backupStores");
  const { document_index: index, knowledge_base: base } =
    await readBackupStores(["document_index", "knowledge_base"]);
  const fingerprint = JSON.stringify([
    index.map((row) => [row.id, row.lastUpdated]),
    base.map((row) => row.metadata?.lastUpdated ?? null),
  ]);
  documentsFingerprint ??=
    (await readRecord(CONFIG.DOCUMENTS_RECORD_ID))?.fingerprint ?? "[[],[]]";
  if (fingerprint === documentsFingerprint || documentsWereLost(index)) return;

  const stores = await readBackupStores();
  const length = JSON.stringify(stores).length;
  const keep =
    length <= CONFIG.MAX_DOCUMENTS_LENGTH &&
    stores.documents.length + stores.knowledge_base.length > 0;
  const store = await openBackupStore("readwrite");
  if (stopped()) return;
  await settled(
    keep
      ? store.put({
          id: CONFIG.DOCUMENTS_RECORD_ID,
          type: "documents",
          timestamp: new Date().toISOString(),
          fingerprint,
          stores,
        })
      : store.delete(CONFIG.DOCUMENTS_RECORD_ID),
  );
  documentsFingerprint = fingerprint;
};

const scheduleDocumentsCopy = (stopped) => {
  documentsWork = documentsWork
    .then(() => (stopped() ? undefined : copyDocuments(stopped)))
    .catch((error) => {
      console.warn("Documents were not added to the snapshot:", error?.name);
    });
};

/** Resolves once every documents copy started so far is written or given up. */
export const documentsCopied = () => documentsWork;

const newestFirst = (backups) =>
  [...backups].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

const changeableData = (data) =>
  JSON.stringify(
    Object.entries(data ?? {})
      .filter(([key]) => !findBackupEntry(key)?.rewrittenOnLoad)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );

// Opening the app rewrites some keys. Saving that as a new snapshot each time
// would push real history out of the ten that are kept.
const findIdenticalLatest = async (backup) => {
  const latest = newestFirst(await getAllBackups())[0];
  return latest &&
    changeableData(latest.data?.data) === changeableData(backup.data)
    ? latest
    : null;
};

const saveSnapshot = async (type, stopped) => {
  const backup = gatherAllData();
  backup.type = type;

  const same = type === "auto" ? await findIdenticalLatest(backup) : null;
  if (same) {
    scheduleDocumentsCopy(stopped);
    return { success: true, backupId: same.id, timestamp: same.timestamp };
  }

  const backupId = await saveBackupToIndexedDB(backup, stopped);
  if (stopped()) throw new Error(STOPPED);
  await cleanupOldBackups();
  if (stopped()) throw new Error(STOPPED);

  // Update last backup time
  _lastBackupTime = backup.timestamp;
  localStorage.setItem(CONFIG.LAST_BACKUP_KEY, backup.timestamp);
  scheduleDocumentsCopy(stopped);

  // Notify listeners
  notifyBackupListeners({
    success: true,
    type,
    timestamp: backup.timestamp,
    backupId,
    sizeBytes: backup.sizeBytes,
  });

  // Auto-download if enabled and it's been long enough
  const autoDownloadEnabled =
    localStorage.getItem(CONFIG.AUTO_DOWNLOAD_ENABLED_KEY) === "true";
  if (autoDownloadEnabled && shouldAutoDownload()) {
    await downloadBackup(backup);
  }

  return {
    success: true,
    backupId,
    timestamp: backup.timestamp,
    sizeBytes: backup.sizeBytes,
  };
};

/**
 * Perform a backup
 * @param {string} type - 'auto' or 'manual'
 * @returns {Promise<Object>} Backup result
 */
export const performBackup = async (type = "auto") => {
  if (backupInProgress) {
    return { success: false, message: "Backup already in progress" };
  }

  backupInProgress = true;
  const startedAt = stopCount;
  try {
    return await saveSnapshot(type, () => stopCount !== startedAt);
  } catch (error) {
    if (error.message !== STOPPED) console.error("Backup failed:", error);
    return { success: false, message: error.message };
  } finally {
    backupInProgress = false;
  }
};

/**
 * Check if we should auto-download a backup
 * @returns {boolean}
 */
const shouldAutoDownload = () => {
  const lastDownload = localStorage.getItem("vetrate_last_auto_download");
  if (!lastDownload) return true;

  const hoursSinceDownload =
    (Date.now() - new Date(lastDownload)) / (1000 * 60 * 60);
  return hoursSinceDownload >= CONFIG.AUTO_DOWNLOAD_INTERVAL_HOURS;
};

/**
 * Download backup as JSON file
 * @param {Object} backup - Backup data
 */
const downloadBackup = async (backup) => {
  try {
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `VetRate-Backup-${new Date().toISOString().split("T")[0]}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    // Update last download time
    localStorage.setItem(
      "vetrate_last_auto_download",
      new Date().toISOString(),
    );
  } catch (error) {
    console.error("Error downloading backup:", error);
  }
};

// ============================================================================
// RESTORE OPERATIONS
// ============================================================================

// Only fills in what the device no longer has: there is one copy of the
// documents, and it can be older than the ones still here.
const missingDocuments = async () => {
  const copy = await readRecord(CONFIG.DOCUMENTS_RECORD_ID);
  if (!copy) return {};
  const { readBackupStores } = await import("./backupStores");
  const { isBlank } = await import("./backupItems");
  const live = await readBackupStores();
  const { documents, document_index, knowledge_base } = copy.stores;
  return {
    ...(live.documents.length === 0 && { documents, document_index }),
    ...(live.knowledge_base.every(isBlank) && { knowledge_base }),
  };
};

/** What The Bunker lists: every automatic copy still here, newest first. */
export const listAutomaticCopies = async () =>
  newestFirst(await getAllBackups()).map(({ id, timestamp }) => ({
    id,
    timestamp,
  }));

/** One automatic copy in the format dataBackup.js restores. */
export const readAutomaticCopy = async (id) => {
  const record = await readRecord(id);
  if (!record) throw new Error("This copy is no longer on this device.");
  return { ...record.data, stores: await missingDocuments() };
};

/**
 * Delete every automatic copy, the one of the documents too. Throws unless
 * they are really gone. The next change to the veteran's work makes a new one.
 */
export const deleteAutomaticCopies = async () => {
  cancelPendingBackup();
  await documentsWork;
  await settled((await openBackupStore("readwrite")).clear());
  documentsFingerprint = null;
  const left = await settled((await openBackupStore("readonly")).getAllKeys());
  if (left.length > 0) throw new Error("Some copies are still here.");
};

/**
 * Export current data as backup file
 * @returns {Promise<void>}
 */
export const exportBackupFile = async () => {
  const backup = gatherAllData();
  backup.type = "manual";
  await downloadBackup(backup);
};

/**
 * Delete a backup
 * @param {number} backupId - Backup ID to delete
 * @returns {Promise<boolean>}
 */
export const deleteBackup = async (backupId) => {
  try {
    const db = await openBackupDB();
    const transaction = db.transaction([CONFIG.BACKUP_STORE], "readwrite");
    const store = transaction.objectStore(CONFIG.BACKUP_STORE);

    return new Promise((resolve, reject) => {
      const request = store.delete(backupId);
      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    console.error("Error deleting backup:", error);
    return false;
  }
};

// ============================================================================
// AUTO-BACKUP TRIGGER
// ============================================================================

/**
 * Trigger a backup (with debounce)
 */
export const triggerBackup = () => {
  // Clear existing timer
  if (backupTimer) {
    clearTimeout(backupTimer);
  }

  // Set new timer
  backupTimer = setTimeout(() => {
    // A change made while a backup is running is not in that backup.
    if (backupInProgress) triggerBackup();
    else performBackup("auto");
  }, CONFIG.BACKUP_INTERVAL_MS);
};

/**
 * Cancel a backup that triggerBackup() has scheduled, and keep one that is
 * already running from writing anything more.
 * Unlike stopAutoBackup() it leaves localStorage.setItem patched, so later
 * writes still schedule backups. A veteran switch calls it before parking: a
 * backup that fired mid-switch would snapshot storage while it is being
 * emptied.
 */
export const cancelPendingBackup = () => {
  stopCount += 1;
  if (backupTimer) {
    clearTimeout(backupTimer);
    backupTimer = null;
  }
};

/**
 * Ask the browser not to clear this site's data when the device runs low on
 * space. Some browsers show a question, so it waits for the first piece of
 * work worth keeping and, after a no, leaves it for a month.
 */
const askToKeepStorage = async () => {
  if (persistAsked || !navigator.storage?.persist) return;
  persistAsked = true;
  const startedAt = stopCount;
  try {
    if (await navigator.storage.persisted()) return;
    const lastAsked = Number(localStorage.getItem(CONFIG.PERSIST_ASKED_KEY));
    if (Date.now() - lastAsked < CONFIG.PERSIST_ASK_AGAIN_MS) return;
    if (stopCount !== startedAt) return;
    localStorage.setItem(CONFIG.PERSIST_ASKED_KEY, String(Date.now()));
    await navigator.storage.persist();
  } catch {
    // Everything still works without it; the backup screens say what is at
    // risk either way.
  }
};

/**
 * Monitor localStorage changes and trigger backups
 */
export const startAutoBackup = () => {
  if (originalSetItem) return; // already patched - see the guard comment above

  // Override localStorage.setItem to monitor changes
  originalSetItem = localStorage.setItem;
  patchLocalStorageSetItem(function (key, value) {
    // Call original method
    originalSetItem.call(this, key, value);

    if (!isWorkKey(key)) return;
    triggerBackup();
    if (isChangeToWork(key) && !isEmptyValue(value)) askToKeepStorage();
  });

  // eslint-disable-next-line no-console
  console.log("✅ Auto-backup system started");
};

/**
 * Stop the auto-backup system: cancels any pending debounced backup and
 * un-patches localStorage.setItem. Must run as part of every full data
 * delete (Atomic Wipe, Quick Exit's panic redirect) - a backup already
 * scheduled by triggerBackup() before the wipe fires ~2s later regardless of
 * how thoroughly storage was just cleared (clearing storage does not cancel
 * a pending setTimeout), and would otherwise write a fresh snapshot back
 * into IndexedDB (or, if any other in-memory state is still saved to a
 * monitored key after the wipe, back into localStorage itself) right after
 * a veteran asked for everything to be gone.
 */
export const stopAutoBackup = () => {
  cancelPendingBackup();
  if (originalSetItem) {
    patchLocalStorageSetItem(originalSetItem);
    originalSetItem = null;
  }
};

/**
 * Get last backup information
 * @returns {Object} Last backup info
 */
export const getLastBackupInfo = async () => {
  const backups = await getAllBackups();
  if (backups.length === 0) {
    return null;
  }

  const latest = newestFirst(backups)[0];
  return {
    timestamp: latest.timestamp,
    sizeBytes: latest.sizeBytes,
    type: latest.type,
    id: latest.id,
  };
};

/**
 * Get backup statistics
 * @returns {Promise<Object>} Backup stats
 */
export const getBackupStats = async () => {
  const backups = await getAllBackups();

  const totalSize = backups.reduce((sum, b) => sum + (b.sizeBytes || 0), 0);

  return {
    totalBackups: backups.length,
    totalSizeBytes: totalSize,
    totalSizeMB: (totalSize / (1024 * 1024)).toFixed(2),
    oldestBackup: backups.length > 0 ? backups.at(-1).timestamp : null,
    newestBackup: backups.length > 0 ? backups[0].timestamp : null,
  };
};

// ============================================================================
// EVENT LISTENERS
// ============================================================================

/**
 * Add backup event listener
 * @param {Function} callback - Callback function
 */
export const onBackupComplete = (callback) => {
  backupListeners.push(callback);
};

/**
 * Remove backup event listener
 * @param {Function} callback - Callback function
 */
export const removeBackupListener = (callback) => {
  backupListeners = backupListeners.filter((cb) => cb !== callback);
};

/**
 * Notify all backup listeners
 * @param {Object} event - Backup event data
 */
const notifyBackupListeners = (event) => {
  backupListeners.forEach((callback) => {
    try {
      callback(event);
    } catch (error) {
      console.error("Error in backup listener:", error);
    }
  });
};

// ============================================================================
// SETTINGS
// ============================================================================

/**
 * Enable/disable auto-download
 * @param {boolean} enabled - Whether to enable auto-download
 */
export const setAutoDownloadEnabled = (enabled) => {
  localStorage.setItem(
    CONFIG.AUTO_DOWNLOAD_ENABLED_KEY,
    enabled ? "true" : "false",
  );
};

/**
 * Check if auto-download is enabled
 * @returns {boolean}
 */
export const isAutoDownloadEnabled = () => {
  return localStorage.getItem(CONFIG.AUTO_DOWNLOAD_ENABLED_KEY) === "true";
};

// ============================================================================
// INITIALIZATION
// ============================================================================

/**
 * Initialize the auto-backup system
 */
export const initAutoBackup = async () => {
  try {
    // Start monitoring localStorage
    startAutoBackup();

    // Load last backup time
    const lastBackup = localStorage.getItem(CONFIG.LAST_BACKUP_KEY);
    if (lastBackup) {
      _lastBackupTime = lastBackup;
    }

    // Perform initial backup if none exists
    const backups = await getAllBackups();
    if (backups.length === 0) {
      await performBackup("auto");
    }

    // eslint-disable-next-line no-console
    console.log("✅ Auto-backup system initialized");
  } catch (error) {
    console.error("Error initializing auto-backup:", error);
  }
};

// ============================================================================
// EXPORTS
// ============================================================================

export default {
  initAutoBackup,
  performBackup,
  triggerBackup,
  cancelPendingBackup,
  stopAutoBackup,
  getAllBackups,
  listAutomaticCopies,
  readAutomaticCopy,
  deleteAutomaticCopies,
  exportBackupFile,
  deleteBackup,
  getLastBackupInfo,
  getBackupStats,
  onBackupComplete,
  removeBackupListener,
  setAutoDownloadEnabled,
  isAutoDownloadEnabled,
};
