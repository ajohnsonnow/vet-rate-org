/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Unauthorized copying, use, or distribution is strictly prohibited.
 * See src/COPYRIGHT.js for full license terms.
 *
 * Data Backup Utility - "The Bunker"
 * Collects and puts back everything listed in backupRegistry.js. The file
 * backup, the restore point, the automatic snapshots and the cloud backup all
 * go through here.
 */

import {
  NOT_BACKED_UP_REASONS,
  excludedReason,
  findBackupEntry,
} from "./backupRegistry";
import { checkShape, isRecord, mergeText, parseJson } from "./backupItems";
import {
  checkStores,
  packetSummary,
  planStores,
  prepareBackupStores,
  readBackupStores,
  writeBackupStores,
} from "./backupStores";
import { storage } from "./storage";

// 1.1.0 added documents, the knowledge base and the rest of the listed keys.
// The major number stays at 1 so 1.0.0 files still import.
const SCHEMA_VERSION = "1.1.0";

// IndexedDB key for the pre-import restore point (one slot, overwritten each import)
const RESTORE_POINT_KEY = "vetrate_import_restore_point";

const MIGRATION_TIMESTAMP_KEY = "vet_rate_migration_timestamp";
const PACKET_KEY = "vetrate_complete_packet";
const PACKET_META_KEY = "vetrate_my_packet_meta";

// persistentStorage.js keeps its own copy of these after every save.
const PACKET_FIELDS = {
  claims: "vet_rate_saved_claims",
  statements: "vet_rate_statements",
  veteranProfile: "vet_rate_veteran_profile",
  savedForms: "vet_rate_saved_forms",
  myRatings: "vet_rate_my_ratings",
  serviceHistory: "vet_rate_service_history",
  gapAnalyses: "vet_rate_gap_analyses",
};

function listedKeysOnDevice() {
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key !== null && findBackupEntry(key)) keys.push(key);
  }
  return keys.sort((a, b) => (a < b ? -1 : 1));
}

function readListedKeys() {
  const data = {};
  for (const key of listedKeysOnDevice()) {
    const value = localStorage.getItem(key);
    if (value !== null) data[key] = value;
  }
  return data;
}

/**
 * Everything in localStorage that belongs in a backup. Documents live in
 * IndexedDB and need createFullBackup().
 * @returns {Object} Backup object with version and timestamp
 */
export const exportData = () => {
  try {
    const data = readListedKeys();
    return {
      schemaVersion: SCHEMA_VERSION,
      exportDate: new Date().toISOString(),
      appVersion: "1.0",
      data,
      metadata: {
        totalKeys: Object.keys(data).length,
        browser: navigator.userAgent,
        platform: navigator.platform,
      },
    };
  } catch (error) {
    console.error("Error exporting data:", error);
    throw new Error("Failed to export data. Please try again.");
  }
};

function packetValues(packetText) {
  const parsed =
    typeof packetText === "string"
      ? parseJson(packetText)
      : { ok: true, value: packetText };
  if (!parsed.ok || !isRecord(parsed.value)) return { values: {}, savedAt: 0 };
  const values = {};
  for (const [field, key] of Object.entries(PACKET_FIELDS)) {
    const value = parsed.value[field];
    if (value !== null && typeof value === "object") {
      values[key] = JSON.stringify(value);
    }
  }
  return { values, savedAt: Date.parse(parsed.value.lastUpdated) || 0 };
}

/**
 * The newest older value of each listed key in an IndexedDB key-value dump:
 * the one-time copy made when the app moved to IndexedDB, or the packet saved
 * after each change, whichever was written last.
 */
function valuesFromKeyvalDump(dump) {
  const data = {};
  for (const [key, value] of Object.entries(dump)) {
    if (!findBackupEntry(key)) continue;
    data[key] = typeof value === "string" ? value : JSON.stringify(value);
  }
  const packet = packetValues(dump[PACKET_KEY]);
  const copiedAt = Date.parse(dump[MIGRATION_TIMESTAMP_KEY]) || 0;
  for (const [key, text] of Object.entries(packet.values)) {
    const checked = checkShape(findBackupEntry(key), text);
    if (!checked.ok) continue;
    const addsSomething = mergeText(
      findBackupEntry(key),
      data[key] ?? null,
      checked.text,
    );
    const isNewer = packet.savedAt >= copiedAt && addsSomething.kept > 0;
    if (data[key] === undefined || isNewer || addsSomething.added > 0) {
      data[key] = text;
    }
  }
  return data;
}

/**
 * Older copies on this device that hold something the live data does not. They
 * travel in the backup under their own name and are only used when the veteran
 * asks, because an item can be missing from the live data on purpose.
 */
async function readOlderCopies(liveData) {
  const dump = {};
  for (const key of await storage.getAllKeys()) {
    const wanted =
      key === PACKET_KEY ||
      key === MIGRATION_TIMESTAMP_KEY ||
      findBackupEntry(key)?.kind === "work";
    if (wanted) dump[key] = await storage.getItem(key);
  }
  const older = {};
  for (const [key, text] of Object.entries(valuesFromKeyvalDump(dump))) {
    const entry = findBackupEntry(key);
    if (entry.kind !== "work" || entry.summary) continue;
    const checked = checkShape(entry, text);
    if (!checked.ok) continue;
    const merged = mergeText(entry, liveData[key] ?? null, checked.text);
    if (merged.added > 0 || merged.kept > 0) older[key] = checked.text;
  }
  return older;
}

/**
 * Everything a backup holds: the listed keys, the documents and the knowledge
 * base, plus older copies that differ from the live data.
 * @returns {Promise<Object>} Backup object. Throws when the documents cannot
 *   be read, rather than leave them out unnoticed.
 */
export const createFullBackup = async () => {
  // Read in one go, before anything is awaited, so it is one moment in time.
  const backup = exportData();
  try {
    backup.stores = await readBackupStores();
  } catch (error) {
    console.error("Could not read the documents for a backup:", error?.name);
    throw new Error(
      "Your documents could not be read, so no backup was made. Close other Vet-Rate tabs and try again.",
    );
  }
  const olderCopies = await readOlderCopies(backup.data);
  if (Object.keys(olderCopies).length > 0) backup.olderCopies = olderCopies;
  backup.metadata.documents = backup.stores.documents.length;
  return backup;
};

/**
 * What a backup holds that the live data does not, in words for the veteran.
 * @returns {string[]}
 */
export const olderCopyLabels = (backup) => [
  ...new Set(
    Object.keys(isRecord(backup?.olderCopies) ? backup.olderCopies : {})
      .map((key) => findBackupEntry(key)?.label)
      .filter(Boolean),
  ),
];

/**
 * Download backup as a JSON file
 * @param {Object} backupData - The backup object to download
 * @param {string} filename - Optional custom filename
 */
export const downloadBackup = (backupData, filename = null) => {
  try {
    const date = new Date().toISOString().split("T")[0];
    const defaultFilename = `vet-rate-bunker-backup-${date}.json`;
    const finalFilename = filename || defaultFilename;

    const json = JSON.stringify(backupData, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = finalFilename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    return true;
  } catch (error) {
    console.error("Error downloading backup:", error);
    throw new Error("Failed to download backup file.");
  }
};

const INVALID_FILE =
  "Invalid backup file format. Please select a valid Vet-Rate backup file.";

const textValues = (data) =>
  Object.fromEntries(
    Object.entries(data)
      .filter(([, value]) => value !== null && value !== undefined)
      .map(([key, value]) => [
        key,
        typeof value === "string" ? value : JSON.stringify(value),
      ]),
  );

/**
 * Bring every backup format the app has written to the current one:
 *   - files from the Bunker (schemaVersion 1.x)
 *   - cloud backups up to December 2026, a dump of the IndexedDB copies
 *   - the automatic daily download, whose values were already parsed
 * @returns {Object} The same backup when it is in the current format
 */
export const normalizeBackup = (backup) => {
  if (!isRecord(backup) || !isRecord(backup.data)) return backup;
  if (backup.schemaVersion) return backup;
  if (backup.storageType === "IndexedDB") {
    return {
      schemaVersion: "1.0.0",
      exportDate: backup.exportDate,
      data: valuesFromKeyvalDump(backup.data),
    };
  }
  if (backup.version && backup.timestamp) {
    return {
      schemaVersion: "1.0.0",
      exportDate: backup.timestamp,
      data: Object.fromEntries(
        Object.entries(backup.data)
          .filter(([, value]) => value !== null && value !== undefined)
          .map(([key, value]) => [key, JSON.stringify(value)]),
      ),
    };
  }
  return backup;
};

/**
 * Validate backup data structure
 * @param {Object} rawBackup - The backup object to validate
 * @returns {Object} Validation result with success flag and message
 */
export const validateBackup = (rawBackup) => {
  const backup = normalizeBackup(rawBackup);
  if (!isRecord(backup)) return { success: false, message: INVALID_FILE };

  if (typeof backup.schemaVersion !== "string" || !backup.schemaVersion) {
    return {
      success: false,
      message:
        "This file is missing version information. It may not be a valid Vet-Rate backup.",
    };
  }

  if (!isRecord(backup.data)) {
    return {
      success: false,
      message: "Backup file is corrupted or incomplete.",
    };
  }

  const [majorVersion] = backup.schemaVersion.split(".");
  const [currentMajorVersion] = SCHEMA_VERSION.split(".");
  if (majorVersion !== currentMajorVersion) {
    return {
      success: false,
      message: `This backup is from an incompatible version (${backup.schemaVersion}). Current version: ${SCHEMA_VERSION}`,
    };
  }

  return {
    success: true,
    message: "Backup file is valid",
    metadata: backup.metadata,
  };
};

const skippedText = (key) => {
  const reason = excludedReason(key);
  return reason
    ? `${key}: ${NOT_BACKED_UP_REASONS[reason]}`
    : `${key.slice(0, 60)}: not something this app saves`;
};

function planOneItem(plan, entry, key, text, merge) {
  const checked = checkShape(entry, text);
  if (!checked.ok) {
    plan.skipped.push(`${entry.label}: not in the expected format`);
    return;
  }
  plan.damaged += checked.dropped ?? 0;
  const merged = merge
    ? mergeText(entry, localStorage.getItem(key), checked.text)
    : { text: checked.text, added: 1, kept: 0 };
  if (merged.text !== null) plan.writes.set(key, merged.text);
  if (entry.summary) return;
  if (merged.added > 0) plan.added.push(entry.label);
  if (merged.kept > 0 && entry.kind === "work") plan.kept.push(entry.label);
}

// Sorts every item in a backup into what may be written and what may not.
function planLocalItems(data, merge) {
  const plan = {
    writes: new Map(),
    added: [],
    kept: [],
    skipped: [],
    damaged: 0,
  };
  for (const [key, text] of Object.entries(textValues(data))) {
    const entry = findBackupEntry(key);
    if (entry) planOneItem(plan, entry, key, text, merge);
    else plan.skipped.push(skippedText(key));
  }
  if (plan.damaged > 0) {
    plan.skipped.push(`${plan.damaged} damaged entries that could not be read`);
  }
  return plan;
}

// All or nothing: a full device must not leave half a backup behind.
function writeLocalItems(writes) {
  const before = new Map();
  try {
    for (const [key, text] of writes) {
      before.set(key, localStorage.getItem(key));
      localStorage.setItem(key, text);
    }
    for (const [key, text] of writes) {
      if (localStorage.getItem(key) !== text) {
        throw new Error("An item did not read back the way it was written.");
      }
    }
  } catch (error) {
    for (const [key, text] of before) {
      if (text === null) localStorage.removeItem(key);
      else localStorage.setItem(key, text);
    }
    console.error("Import stopped and undone:", error?.name);
    throw new Error(
      "This device could not save the backup, probably because it is out of space. Your data was left as it was.",
    );
  }
}

const unique = (lines) => [...new Set(lines)];

function describeResult(plan, exportDate, totalKeys) {
  const added = unique(plan.added);
  const kept = unique(plan.kept);
  const skipped = unique(plan.skipped);
  const parts = [
    added.length > 0
      ? `Added or updated: ${added.join(", ")}.`
      : "Everything in this backup is already on this device.",
  ];
  if (kept.length > 0) {
    parts.push(`Your own version was kept for: ${kept.join(", ")}.`);
  }
  if (skipped.length > 0) {
    parts.push(`Skipped ${skipped.length}: ${skipped.join("; ")}.`);
  }
  return {
    success: true,
    importedKeys: plan.writes.size,
    skippedKeys: totalKeys - plan.writes.size,
    totalKeys,
    exportDate,
    added,
    kept,
    skipped,
    message: parts.join(" "),
  };
}

/**
 * Import the localStorage part of a backup. Screens use restoreBackup(), which
 * also makes a restore point and brings the documents back.
 * @param {Object} rawBackup - The backup object to import
 * @param {boolean} merge - Keep what is on the device and add what is missing
 *   (the default), or overwrite the items the backup holds
 * @returns {Object} Import result with success flag and stats
 */
export const importData = (rawBackup, merge = true) => {
  try {
    const validation = validateBackup(rawBackup);
    if (!validation.success) throw new Error(validation.message);
    const backup = normalizeBackup(rawBackup);
    const plan = planLocalItems(backup.data, merge);
    writeLocalItems(plan.writes);
    return describeResult(
      plan,
      backup.exportDate,
      Object.keys(backup.data).length,
    );
  } catch (error) {
    console.error("Error importing data:", error?.name);
    return {
      success: false,
      message: error.message || "Failed to import backup data.",
    };
  }
};

/**
 * Save the current data to IndexedDB before a restore changes it. One slot:
 * each call overwrites the previous restore point.
 * @param {{withStores?: boolean}} [options] - Include the documents, for a
 *   restore that touches them
 * @returns {Promise<boolean>} True only once it has been read back
 */
export const createRestorePoint = async ({ withStores = true } = {}) => {
  try {
    const backup = exportData();
    if (withStores) backup.stores = await readBackupStores();
    const record = JSON.stringify({
      savedAt: new Date().toISOString(),
      backup,
    });
    const saved = await storage.setItem(RESTORE_POINT_KEY, record);
    return saved && (await storage.getItem(RESTORE_POINT_KEY)) === record;
  } catch (error) {
    console.error("Failed to create restore point:", error?.name);
    return false;
  }
};

/**
 * Read the stored restore point, if any
 * @returns {Promise<{savedAt: string, backup: Object}|null>}
 */
export const getRestorePoint = async () => {
  try {
    const raw = await storage.getItem(RESTORE_POINT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    console.error("Failed to read restore point:", error);
    return null;
  }
};

/**
 * Put back exactly what a restore point holds, including removing items an
 * import added. The values came from this device, so they go back as they
 * were, even one the app itself cannot read.
 */
async function writeExactly(backup) {
  const writes = new Map(
    Object.entries(textValues(backup.data)).filter(([key]) =>
      findBackupEntry(key),
    ),
  );
  const { stores } = checkStores(backup.stores);
  const storesBefore = await readBackupStores();
  await writeBackupStores(stores);
  // Only a 1.1.0 restore point knew about every listed key.
  const isComplete = backup.schemaVersion !== "1.0.0";
  const removed = new Map();
  try {
    if (isComplete) {
      for (const key of listedKeysOnDevice()) {
        if (writes.has(key)) continue;
        removed.set(key, localStorage.getItem(key));
        localStorage.removeItem(key);
      }
    }
    writeLocalItems(writes);
  } catch (error) {
    for (const [key, text] of removed) localStorage.setItem(key, text);
    await writeBackupStores(
      Object.fromEntries(
        Object.keys(stores).map((id) => [id, storesBefore[id]]),
      ),
    );
    throw error;
  }
}

/**
 * Roll the device back to the pre-import restore point
 * @returns {Promise<Object>} Import result
 */
export const restoreFromRestorePoint = async () => {
  const point = await getRestorePoint();
  if (!point?.backup) {
    return { success: false, message: "No restore point found." };
  }
  const validation = validateBackup(point.backup);
  if (!validation.success) {
    return { success: false, message: validation.message };
  }
  try {
    await writeExactly(point.backup);
    return { success: true, message: "Previous data restored." };
  } catch (error) {
    console.error("Rollback failed:", error?.name);
    return { success: false, message: error.message };
  }
};

// The older copies only fill gaps, and only after the backup itself.
function addOlderCopies(plan, olderCopies) {
  for (const [key, text] of Object.entries(textValues(olderCopies))) {
    const entry = findBackupEntry(key);
    const checked = entry?.kind === "work" ? checkShape(entry, text) : null;
    if (!checked?.ok) {
      plan.skipped.push(
        entry
          ? `${entry.label} (older copy): not in the expected format`
          : skippedText(key),
      );
      continue;
    }
    const current = plan.writes.get(key) ?? localStorage.getItem(key);
    const merged = mergeText(entry, current, checked.text);
    if (merged.added > 0) {
      plan.writes.set(key, merged.text);
      plan.added.push(`${entry.label} (older copy)`);
    }
  }
}

/**
 * Restore a backup from a file, a snapshot or the cloud: restore point first,
 * then the documents and the listed keys, then read everything back.
 * @param {Object} rawBackup - Any backup format the app has written
 * @param {{merge?: boolean, withOlderCopies?: boolean}} [options]
 * @returns {Promise<Object>} Import result; success is only true once what was
 *   written has been read back
 */
export const restoreBackup = async (
  rawBackup,
  { merge = true, withOlderCopies = false } = {},
) => {
  const validation = validateBackup(rawBackup);
  if (!validation.success) return validation;
  const backup = normalizeBackup(rawBackup);

  try {
    const { stores, dropped, unknown } = checkStores(backup.stores);
    const hasStores = Object.keys(stores).length > 0;

    if (hasStores) await prepareBackupStores(stores);
    if (!(await createRestorePoint({ withStores: hasStores }))) {
      return {
        success: false,
        message:
          "A restore point of your current data could not be saved, so nothing was changed. Download a backup of your current data first, free up some space, then try again.",
      };
    }

    const before = hasStores ? await readBackupStores() : null;
    const storePlan = hasStores
      ? planStores(before, stores, merge)
      : { contents: {}, added: [], kept: [] };
    await writeBackupStores(storePlan.contents);

    const plan = planLocalItems(backup.data, merge);
    if (withOlderCopies) addOlderCopies(plan, backup.olderCopies ?? {});
    else {
      plan.skipped.push(
        ...olderCopyLabels(backup).map(
          (label) => `${label} (an older copy, still in the backup)`,
        ),
      );
    }
    // The document count has to match the documents now on this device, not
    // the ones on the device the backup came from.
    plan.writes.delete(PACKET_META_KEY);
    if (storePlan.contents.document_index) {
      plan.writes.set(
        PACKET_META_KEY,
        JSON.stringify(packetSummary(storePlan.contents.document_index)),
      );
    }
    try {
      writeLocalItems(plan.writes);
    } catch (error) {
      await writeBackupStores(
        Object.fromEntries(
          Object.keys(storePlan.contents).map((id) => [id, before[id]]),
        ),
      );
      throw error;
    }

    plan.added.push(...storePlan.added);
    plan.kept.push(...storePlan.kept);
    if (dropped > 0) plan.skipped.push(`${dropped} damaged documents`);
    plan.skipped.push(...unknown.map(skippedText));
    return describeResult(
      plan,
      backup.exportDate,
      Object.keys(backup.data).length,
    );
  } catch (error) {
    console.error("Restore failed:", error?.name);
    return {
      success: false,
      message: error.message || "Failed to import backup data.",
    };
  }
};

/**
 * Parse uploaded file and return backup object
 * @param {File} file - The uploaded file
 * @returns {Promise<Object>} The parsed backup object
 */
export const parseBackupFile = async (file) => {
  let text;
  try {
    text = await file.text();
  } catch {
    throw new Error("Failed to read backup file.");
  }

  try {
    return JSON.parse(text);
  } catch (error) {
    // Not logged whole: its text quotes the file.
    console.error("Failed to parse backup file:", error?.name);
    throw new Error(
      "Failed to parse backup file. Please ensure it is a valid JSON file.",
    );
  }
};

/**
 * Get storage statistics
 * @returns {Object} Statistics about current localStorage usage
 */
export const getStorageStats = () => {
  try {
    let totalSize = 0;
    const keyStats = [];

    listedKeysOnDevice().forEach((key) => {
      const value = localStorage.getItem(key);
      if (value !== null) {
        const size = new Blob([value]).size;
        totalSize += size;
        keyStats.push({
          key,
          size,
          sizeKB: (size / 1024).toFixed(2),
        });
      }
    });

    return {
      totalKeys: keyStats.length,
      totalSize,
      totalSizeKB: (totalSize / 1024).toFixed(2),
      totalSizeMB: (totalSize / 1024 / 1024).toFixed(2),
      keys: keyStats.sort((a, b) => b.size - a.size), // Sort by size descending
    };
  } catch (error) {
    console.error("Error getting storage stats:", error);
    return null;
  }
};
