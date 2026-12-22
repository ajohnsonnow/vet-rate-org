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
  BACKUP_SCHEMA_VERSION as SCHEMA_VERSION,
  NOT_BACKED_UP_REASONS,
  excludedReason,
  findBackupEntry,
  isChangeToWork,
} from "./backupRegistry";
import {
  checkShape,
  isBlank,
  isRecord,
  isSameValue,
  mergeText,
  parseJson,
} from "./backupItems";
import {
  canOpenDatabases,
  checkStores,
  countDocumentsNotIn,
  packetSummary,
  planStores,
  prepareBackupStores,
  readBackupStores,
  writeBackupStores,
} from "./backupStores";
import { writeRestoredItems } from "./restoreGuard";
import {
  dropRestorePoint,
  finishRestore,
  markUnfinished,
  readRestorePoint,
  runOneRestore,
  saveRestorePoint,
} from "./restorePoint";
import { storage } from "./storage";

const MIGRATION_TIMESTAMP_KEY = "vet_rate_migration_timestamp";
const PACKET_KEY = "vetrate_complete_packet";
const PACKET_META_KEY = "vetrate_my_packet_meta";
// A summary the app rewrites, except in an old install that still keeps its
// only knowledge base here. So Replace leaves the device's own.
const KNOWLEDGE_BASE_KEY = "vetrate_knowledge_base";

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
  const olderCopies = (await canOpenDatabases())
    ? await readOlderCopies(backup.data)
    : {};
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
 * How many documents on this device a backup does not hold, and Replace leaves
 * here. Null when the documents cannot be read.
 * @returns {Promise<number|null>}
 */
export const countDocumentsThatStay = async (backup) => {
  try {
    return await countDocumentsNotIn(backup?.stores);
  } catch (error) {
    console.error("Could not count the documents:", error?.name);
    return null;
  }
};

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

const APP_NAME = "Vet-Rate.org";
const PACKET_FILE_FIELDS = {
  ...PACKET_FIELDS,
  timelineEvents: "vet_rate_timeline_events",
  painMaps: "vet_rate_pain_maps",
};

// An empty section is left out: My Packet wrote one for anything it did not
// find, and Replace would empty the veteran's own.
function fromPacketFile(sections, exportDate) {
  const data = {};
  for (const [field, key] of Object.entries(PACKET_FILE_FIELDS)) {
    const value = sections[field];
    if (value !== null && typeof value === "object" && !isBlank(value)) {
      data[key] = JSON.stringify(value);
    }
  }
  return { schemaVersion: "1.0.0", exportDate, data };
}

// The three files My Packet wrote: its "Local Backup", the file it saves to
// directly, and its documents. Null when it is none of them.
function readPacketFile(file) {
  if (file.source === APP_NAME && isRecord(file.data)) {
    return fromPacketFile(file.data, file.exportDate);
  }
  const meta = isRecord(file._meta) ? file._meta : {};
  if (meta.savedBy === APP_NAME || meta.exportedBy === APP_NAME) {
    return fromPacketFile(file, file.lastUpdated);
  }
  if (Array.isArray(file.documents) && "documentCount" in file) {
    return {
      schemaVersion: "1.0.0",
      exportDate: file.exportDate,
      data: {},
      stores: { documents: file.documents },
    };
  }
  return null;
}

/**
 * Bring every backup format the app has written to the current one:
 *   - files from the Bunker (schemaVersion 1.x)
 *   - files from My Packet
 *   - cloud backups up to December 2026, a dump of the IndexedDB copies
 *   - the automatic daily download, whose values were already parsed
 * @returns {Object} The same backup when it is in the current format
 */
export const normalizeBackup = (backup) => {
  if (!isRecord(backup) || backup.schemaVersion) return backup;
  const packet = readPacketFile(backup);
  if (packet) return packet;
  if (!isRecord(backup.data)) return backup;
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

const isSameText = (mine, theirs) => {
  if (mine === null || mine === theirs) return mine === theirs;
  const [a, b] = [parseJson(mine), parseJson(theirs)];
  return a.ok && b.ok && isSameValue(a.value, b.value);
};

const replaceText = (mine, theirs) =>
  isSameText(mine, theirs)
    ? { text: null, added: 0, kept: 0 }
    : { text: theirs, added: 1, kept: 0 };

function planOneItem(plan, entry, key, text, merge) {
  const checked = checkShape(entry, text);
  if (!checked.ok) {
    plan.skipped.push(`${entry.label}: not in the expected format`);
    return;
  }
  plan.damaged += checked.dropped ?? 0;
  const mine = localStorage.getItem(key);
  const merged =
    merge || key === KNOWLEDGE_BASE_KEY
      ? mergeText(entry, mine, checked.text)
      : replaceText(mine, checked.text);
  if (merged.text !== null) plan.writes.set(key, merged.text);
  if (entry.summary) return;
  if (merged.added > 0) {
    const emptiesIt =
      merged.text !== null &&
      holdsNothing(merged.text) &&
      mine !== null &&
      !holdsNothing(mine);
    (emptiesIt ? plan.emptied : plan.added).push(entry.label);
  }
  if (merged.kept > 0 && entry.kind === "work") plan.kept.push(entry.label);
}

const isContainer = (value) => value !== null && typeof value === "object";

// "false" and "0" are answers, not empty values.
const holdsNothing = (text) => {
  const { value } = parseJson(text);
  return isContainer(value) ? isBlank(value) : text === "" || text === "null";
};

const countRows = (value) =>
  isContainer(value) ? Object.keys(value).length : 0;

// How many of the device's rows an empty list in the backup would remove. Null
// when the item is not a list and goes as a whole.
function countEmptied(entry, mineText, theirText) {
  const isWhole = !holdsNothing(mineText) && holdsNothing(theirText);
  const mine = parseJson(mineText).value;
  const theirs = parseJson(theirText).value;
  const fields = entry.inner ?? entry.lists;
  if (!fields && !isWhole) return 0;
  if (!fields) return entry.shape === "record" ? null : countRows(mine) || null;
  const count = fields
    .filter((field) => isBlank(theirs[field]))
    .reduce((sum, field) => sum + countRows(mine?.[field]), 0);
  return count === 0 && isWhole ? null : count;
}

/**
 * What Replace would leave empty on this device, because the backup holds an
 * empty list where the device's has items.
 * @returns {{key: string, label: string, count: number|null}[]} count is null for an item
 *   that is not a list
 */
export const listEmptiedByReplace = (backup) =>
  Object.entries(textValues(isRecord(backup?.data) ? backup.data : {}))
    .map(([key, text]) => {
      const entry = findBackupEntry(key);
      const mine = localStorage.getItem(key);
      if (!entry || entry.summary || mine === null) return null;
      const checked = checkShape(entry, text);
      if (!checked.ok) return null;
      return {
        key,
        label: entry.label,
        count: countEmptied(entry, mine, checked.text),
      };
    })
    .filter((row) => row !== null && row.count !== 0);

// Sorts every item in a backup into what may be written and what may not.
function planLocalItems(data, merge) {
  const plan = {
    writes: new Map(),
    added: [],
    emptied: [],
    kept: [],
    skipped: [],
    damaged: 0,
  };
  for (const [key, text] of Object.entries(textValues(data))) {
    const entry = findBackupEntry(key);
    if (entry) planOneItem(plan, entry, key, text, merge);
    else plan.skipped.push(skippedText(key));
  }
  for (const [key, value] of Object.entries(data)) {
    if (value !== null && value !== undefined) continue;
    const entry = findBackupEntry(key);
    plan.skipped.push(
      entry ? `${entry.label}: not in the expected format` : skippedText(key),
    );
  }
  if (plan.damaged > 0) {
    plan.skipped.push(`${plan.damaged} damaged entries that could not be read`);
  }
  return plan;
}

/**
 * Write items to localStorage and check that they arrived. Everything that
 * changes is removed before anything is written: near the size limit there is
 * no room for the old and the new value together. Only call this with a
 * restore point saved and marked.
 */
function setLocalItems(writes, removed = []) {
  const changed = [...writes].filter(
    ([key, text]) => localStorage.getItem(key) !== text,
  );
  writeRestoredItems(() => {
    for (const key of removed) localStorage.removeItem(key);
    for (const [key] of changed) localStorage.removeItem(key);
    for (const [key, text] of changed) localStorage.setItem(key, text);
  });
  const isDone =
    removed.every((key) => localStorage.getItem(key) === null) &&
    [...writes].every(([key, text]) => localStorage.getItem(key) === text);
  if (!isDone) {
    throw new Error("An item did not read back the way it was written.");
  }
}

const unique = (lines) => [...new Set(lines)];

function describeResult(plan, exportDate, totalKeys) {
  const added = unique(plan.added);
  const emptied = unique(plan.emptied);
  const kept = unique(plan.kept);
  const skipped = unique(plan.skipped);
  const parts = [];
  if (added.length > 0) parts.push(`Added or updated: ${added.join(", ")}.`);
  if (emptied.length > 0) {
    parts.push(
      `Emptied, because the backup holds nothing there: ${emptied.join(", ")}.`,
    );
  }
  if (parts.length === 0) {
    parts.push("Everything in this backup is already on this device.");
  }
  if (kept.length > 0) {
    parts.push(`Your own version was kept for: ${kept.join(", ")}.`);
  }
  if (plan.stayed.length > 0) {
    parts.push(
      `Not in the backup, so still on this device: ${plan.stayed.join(", ")}.`,
    );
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
    emptied,
    kept,
    stayed: plan.stayed,
    skipped,
    message: parts.join(" "),
  };
}

/**
 * What Undo goes back to, if anything
 * @returns {Promise<{savedAt: string, backup: Object}|null>}
 */
export const getRestorePoint = async () => {
  try {
    return await readRestorePoint();
  } catch (error) {
    console.error("Failed to read restore point:", error?.name);
    return null;
  }
};

/**
 * Make the device hold exactly what a copy of it holds, including removing
 * items that came later. The values came from this device, so they go back as
 * they were, even one the app itself cannot read. A failure in one place does
 * not stop the other from being put back.
 */
async function putBackExactly(backup, { withStores = true } = {}) {
  const writes = new Map(
    Object.entries(textValues(backup.data)).filter(([key]) =>
      findBackupEntry(key),
    ),
  );
  // Only a 1.1.0 restore point knew about every listed key.
  const removed =
    backup.schemaVersion === "1.0.0"
      ? []
      : listedKeysOnDevice().filter((key) => !writes.has(key));
  let failure = null;
  try {
    setLocalItems(writes, removed);
  } catch (error) {
    failure = error;
  }
  if (withStores) {
    try {
      await writeBackupStores(checkStores(backup.stores).stores);
    } catch (error) {
      failure ??= error;
    }
  }
  if (failure) throw failure;
}

async function readWholeDevice() {
  const backup = exportData();
  backup.stores = await readBackupStores();
  return backup;
}

const whyItFailed = (error, what) =>
  error?.name === "QuotaExceededError"
    ? `${what} needs more room than the browser gives this site.`
    : `${what} could not be written to this device.`;

const COPY_IS_SAFE =
  "Your data could not be put back completely either, but a full copy of it is saved on this device. Press Undo to put it back.";

async function undo() {
  const point = await readRestorePoint();
  if (!point?.backup) {
    return { success: false, message: "No restore point found." };
  }
  const validation = validateBackup(point.backup);
  if (!validation.success) return validation;

  // An interrupted restore must be undoable even when the documents as they
  // are now cannot be read.
  const now = await readWholeDevice().catch(() => null);
  if (!now && !point.unfinished) {
    return {
      success: false,
      message:
        "Your documents could not be read, so nothing was changed. Close other Vet-Rate tabs and try again.",
    };
  }
  await markUnfinished(point.slot);
  try {
    await putBackExactly(point.backup);
    await dropRestorePoint(point.slot);
    return {
      success: true,
      changed: true,
      message: "Your previous data is back.",
    };
  } catch (error) {
    console.error("Undo failed:", error?.name);
    const reason = whyItFailed(error, "Your previous data");
    if (point.unfinished || !now) {
      return {
        success: false,
        changed: true,
        canUndo: true,
        message: `${reason} The copy of it is still saved on this device.`,
      };
    }
    try {
      await putBackExactly(now);
      await dropRestorePoint(point.slot);
    } catch (rollbackError) {
      console.error("Undo could not be reversed:", rollbackError?.name);
    }
    return {
      success: false,
      changed: true,
      canUndo: true,
      message: `${reason} The copy of it is still saved on this device, so you can try again.`,
    };
  }
}

/**
 * Put back the data from before the last restore, or from before one that was
 * cut off
 * @returns {Promise<Object>} Import result
 */
export const restoreFromRestorePoint = async () => {
  try {
    return await runOneRestore(undo);
  } catch (error) {
    console.error("Undo did not start:", error?.name);
    return {
      success: false,
      message:
        "The saved copy of your data could not be opened, so nothing was changed. Reload the page and try again.",
    };
  }
};

/**
 * After a restore that was cut off, the veteran chose what is on the device
 * now. The data from before stays available as the restore point.
 */
export const keepInterruptedRestore = () =>
  runOneRestore(async () => {
    const point = await readRestorePoint();
    if (point?.unfinished) await finishRestore(point.slot);
  });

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

const notStarted = (message) => ({ success: false, message });

const NOT_SAVED =
  "A restore point of your current data could not be saved, so nothing was changed. Download a backup of your current data first, free up some space, then try again.";
const NO_DATABASE =
  "This browser does not let the app save a copy of your current data, so nothing was changed. This happens in some private windows and in browsers built into other apps. Open Vet-Rate in a normal window of your usual browser and import the backup there.";
const whyNotSaved = async () =>
  (await canOpenDatabases()) ? NOT_SAVED : NO_DATABASE;
const KEPT_CHANGING =
  "Your data kept changing while it was being saved, so nothing was changed. Close other Vet-Rate tabs and try again.";
const EARLIER_UNFINISHED =
  "An earlier restore did not finish. Reload the page to choose which data to keep, then try again.";

const versions = (stores) =>
  JSON.stringify([
    stores.document_index.map((row) => [row.id, row.lastUpdated]),
    stores.knowledge_base.map((row) => row.metadata?.lastUpdated ?? null),
  ]);

const sameWork = (data) => {
  const now = readListedKeys();
  return [...new Set([...Object.keys(data), ...Object.keys(now)])]
    .filter(isChangeToWork)
    .every((key) => data[key] === now[key]);
};

// Another tab may save while a large copy is being written. A change the copy
// does not hold could not be brought back, so the copy is made again.
async function makeRestorePoint() {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const before = await readWholeDevice();
    const slot = await saveRestorePoint(before);
    if (!slot) return { message: await whyNotSaved() };
    const now = await readBackupStores(["document_index", "knowledge_base"]);
    if (versions(now) === versions(before.stores)) {
      await markUnfinished(slot);
      if (sameWork(before.data)) return { before, slot };
      await dropRestorePoint(slot);
    }
  }
  return { message: KEPT_CHANGING };
}

function planRestore(backup, checked, before, { merge, withOlderCopies }) {
  const storePlan = planStores(before.stores, checked.stores, merge);
  const plan = planLocalItems(backup.data, merge);
  if (withOlderCopies) addOlderCopies(plan, backup.olderCopies ?? {});
  else {
    plan.skipped.push(
      ...olderCopyLabels(backup).map(
        (label) => `${label} (an older copy, still in the backup)`,
      ),
    );
  }
  // The document count has to match the documents now on this device, not the
  // ones on the device the backup came from.
  plan.writes.delete(PACKET_META_KEY);
  if (storePlan.contents.document_index) {
    plan.writes.set(
      PACKET_META_KEY,
      JSON.stringify(packetSummary(storePlan.contents.document_index)),
    );
  }
  plan.added.push(...storePlan.added);
  plan.kept.push(...storePlan.kept);
  if (checked.dropped > 0) {
    plan.skipped.push(`${checked.dropped} damaged documents`);
  }
  plan.skipped.push(...checked.unknown.map(skippedText));
  return { ...plan, contents: storePlan.contents, stayed: storePlan.stayed };
}

const changesNothing = (plan) =>
  Object.keys(plan.contents).length === 0 &&
  [...plan.writes].every(([key, text]) => localStorage.getItem(key) === text);

async function rollBack({ before, slot }, reason, withStores) {
  try {
    await putBackExactly(before, { withStores });
  } catch (error) {
    console.error("Rollback failed:", error?.name);
    return {
      success: false,
      changed: true,
      canUndo: true,
      message: `${reason} ${COPY_IS_SAFE}`,
    };
  }
  // If the mark cannot be cleared, the next start offers this same data.
  await dropRestorePoint(slot).catch(() => {});
  return {
    success: false,
    changed: true,
    message: `${reason} Nothing was restored: your data was put back the way it was.`,
  };
}

async function restore(backup, options) {
  const checked = checkStores(backup.stores);
  let point;
  try {
    if ((await readRestorePoint())?.unfinished) {
      return notStarted(EARLIER_UNFINISHED);
    }
    if (Object.keys(checked.stores).length > 0) {
      await prepareBackupStores(checked.stores);
    }
    point = await makeRestorePoint();
  } catch (error) {
    console.error("Restore did not start:", error?.name);
    return notStarted(await whyNotSaved());
  }
  if (point.message) return notStarted(point.message);

  let storesTouched = false;
  try {
    const plan = planRestore(backup, checked, point.before, options);
    const result = describeResult(
      plan,
      backup.exportDate,
      Object.keys(backup.data).length,
    );
    if (changesNothing(plan)) {
      await dropRestorePoint(point.slot);
      return { ...result, changed: false };
    }
    // localStorage first: it changes in one step, and from then on no other
    // tab can save what it still holds from before.
    setLocalItems(plan.writes);
    storesTouched = true;
    await writeBackupStores(plan.contents);
    await finishRestore(point.slot, [...plan.writes.keys()]);
    return { ...result, changed: true, canUndo: true };
  } catch (error) {
    console.error("Restore stopped:", error?.name);
    const reason = whyItFailed(error, "This backup");
    const advice =
      !options.merge && error?.name === "QuotaExceededError"
        ? " Items on this device that the backup does not hold take up room too."
        : "";
    return rollBack(point, reason + advice, storesTouched);
  }
}

/**
 * Restore a backup from a file, a snapshot or the cloud: restore point first,
 * then the listed keys and the documents, then read everything back. The page
 * has to be reloaded whenever `changed` is true, even after a failure.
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
    return await runOneRestore(() =>
      restore(backup, { merge, withOlderCopies }),
    );
  } catch (error) {
    console.error("Restore failed:", error?.name);
    return notStarted(error.message || "Failed to import backup data.");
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
