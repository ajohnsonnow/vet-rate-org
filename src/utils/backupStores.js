/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Reads and writes the IndexedDB stores a backup holds (BACKUP_STORES in
 * backupRegistry.js): the documents in My Packet and the knowledge base.
 */

import { BACKUP_STORES } from "./backupRegistry";
import {
  isBlank,
  isRecord,
  isSameValue,
  mergeRows,
  parseJson,
} from "./backupItems";
import { combineKnowledgeBases } from "./knowledgeBaseRestore";
import { siloDbName } from "./siloDb";

const PACKET_DB_NAME = "VetRateMyPacket";
const DATABASES = [...new Set(BACKUP_STORES.map((entry) => entry.database))];

// Opened without a version so reading never upgrades a database, and backed
// out of when it does not exist so a backup never leaves an empty one behind.
function openExisting(base) {
  return new Promise((resolve, reject) => {
    let missing = false;
    const request = indexedDB.open(siloDbName(base));
    request.onupgradeneeded = () => {
      missing = true;
      request.transaction.abort();
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = (event) => {
      event?.preventDefault?.();
      if (missing) resolve(null);
      else reject(request.error);
    };
  });
}

function hasDatabases() {
  try {
    return Boolean(globalThis.indexedDB);
  } catch {
    return false;
  }
}

/**
 * Whether the browser lets this page open a database. Some private windows and
 * browsers built into other apps have none, or refuse.
 */
export async function canOpenDatabases() {
  if (!hasDatabases()) return false;
  try {
    (await openExisting(PACKET_DB_NAME))?.close();
    return true;
  } catch {
    return false;
  }
}

function getAll(store) {
  return new Promise((resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result ?? []);
    request.onerror = () => reject(request.error);
  });
}

const storesIn = (base, ids) =>
  BACKUP_STORES.filter(
    (entry) => entry.database === base && (!ids || ids.includes(entry.id)),
  );

/**
 * @param {string[]} [ids] - Only these stores; all of them by default
 * @returns {Promise<Object>} every listed store's records, by store id
 */
export async function readBackupStores(ids) {
  const contents = Object.fromEntries(
    BACKUP_STORES.map((entry) => [entry.id, []]),
  );
  if (!hasDatabases()) return contents;
  for (const base of DATABASES) {
    const db = await openExisting(base);
    if (!db) continue;
    try {
      const present = storesIn(base, ids).filter((entry) =>
        db.objectStoreNames.contains(entry.store),
      );
      if (present.length === 0) continue;
      const tx = db.transaction(
        present.map((entry) => entry.store),
        "readonly",
      );
      const rows = await Promise.all(
        present.map((entry) => getAll(tx.objectStore(entry.store))),
      );
      present.forEach((entry, index) => {
        contents[entry.id] = rows[index];
      });
    } finally {
      db.close();
    }
  }
  return contents;
}

// Only the module that owns a database knows how to create it.
async function ensureDatabase(base) {
  if (base === PACKET_DB_NAME) {
    const { getAllPacketDocuments } = await import("./myPacketManager");
    await getAllPacketDocuments({ strict: true });
  } else {
    const { loadVKB } = await import("./veteranKnowledgeBase");
    await loadVKB({ strict: true, fresh: true });
  }
}

/**
 * Create the databases a restore is about to fill. Opening the knowledge base
 * through its owner also moves a very old one out of localStorage first, so
 * the restore sees it as the device's own instead of replacing it.
 */
export async function prepareBackupStores(contents) {
  for (const base of DATABASES) {
    if (!storesIn(base).some((entry) => contents[entry.id]?.length > 0)) {
      continue;
    }
    const db = await openExisting(base);
    if (db) db.close();
    else await ensureDatabase(base);
  }
}

async function replaceDatabase(base, contents, ids) {
  const entries = storesIn(base, ids);
  if (entries.length === 0) return;
  let db = await openExisting(base);
  if (!db) {
    if (entries.every((entry) => contents[entry.id].length === 0)) return;
    await ensureDatabase(base);
    db = await openExisting(base);
  }
  if (!db) throw new Error("This device would not open the document storage.");
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(
        entries.map((entry) => entry.store),
        "readwrite",
      );
      tx.oncomplete = () => resolve();
      tx.onabort = () =>
        reject(tx.error ?? new Error("The documents could not be saved."));
      tx.onerror = () => reject(tx.error);
      for (const entry of entries) {
        const store = tx.objectStore(entry.store);
        store.clear();
        for (const record of contents[entry.id]) store.put(record);
      }
    });
  } finally {
    db.close();
  }
}

const byId = (rows) =>
  [...rows].sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1));

/**
 * Make the listed stores hold exactly `contents`, then read them back.
 * @param {Object} contents - Records by store id; a store that is not named is
 *   left alone
 */
export async function writeBackupStores(contents) {
  const ids = BACKUP_STORES.map((entry) => entry.id).filter((id) =>
    Array.isArray(contents[id]),
  );
  for (const base of DATABASES) await replaceDatabase(base, contents, ids);
  const stored = await readBackupStores();
  for (const id of ids) {
    // Compared as JSON, the form a backup file carries.
    const wanted = JSON.parse(JSON.stringify(byId(contents[id])));
    const found = JSON.parse(JSON.stringify(byId(stored[id])));
    if (!isSameValue(wanted, found)) {
      throw new Error(
        "The documents did not read back the way they were sent.",
      );
    }
  }
}

const goodRecord = (row) =>
  isRecord(row) && (typeof row.id === "string" || typeof row.id === "number");

/**
 * Keep only the listed stores and the records they can hold.
 * @returns {{stores: Object, dropped: number, unknown: string[]}}
 */
export function checkStores(raw) {
  const stores = {};
  let dropped = 0;
  if (!isRecord(raw)) return { stores, dropped, unknown: [] };
  for (const { id } of BACKUP_STORES) {
    if (!Array.isArray(raw[id])) continue;
    stores[id] = parseJson(JSON.stringify(raw[id])).value.filter(goodRecord);
    dropped += raw[id].length - stores[id].length;
  }
  const unknown = Object.keys(raw).filter(
    (id) => !BACKUP_STORES.some((entry) => entry.id === id),
  );
  return { stores, dropped, unknown };
}

// Built the way myPacketManager.js builds it, for a document whose own entry
// is missing from the backup.
const indexRow = (doc) => ({
  id: doc.id,
  fileName: doc.fileName,
  classification: doc.classification,
  uploadDate: doc.uploadDate,
  lastUpdated: doc.lastUpdated,
  pageCount: doc.metadata?.pageCount || 1,
  fileSize: doc.metadata?.fileSize || 0,
  ocrConfidence: doc.metadata?.ocrConfidence || 0,
  hasExtractedData: Object.keys(doc.extractedData || {}).length > 0,
  hasAIAnalysis: !!doc.aiAnalysis,
  tags: doc.tags || [],
  version: doc.version || 1,
});

/** What myPacketManager.js keeps in vetrate_my_packet_meta, for an index. */
export function packetSummary(index) {
  const summary = {
    documentCount: index.length,
    byType: {},
    lastUpdated: new Date().toISOString(),
    totalSize: 0,
  };
  for (const row of index) {
    summary.byType[row.classification] =
      (summary.byType[row.classification] || 0) + 1;
    summary.totalSize += row.fileSize || 0;
  }
  return summary;
}

// The list on screen comes from the index, so it has to name every document
// and nothing else.
function matchIndex(documents, ...indexes) {
  return documents.map(
    (doc) =>
      indexes
        .flatMap((index) => index ?? [])
        .find((row) => String(row.id) === String(doc.id)) ?? indexRow(doc),
  );
}

const documentsNotIn = (documents, others) => {
  const ids = new Set(others.map((doc) => String(doc.id)));
  return documents.filter((doc) => !ids.has(String(doc.id)));
};

/** How many documents on this device a backup does not hold. */
export async function countDocumentsNotIn(rawStores) {
  const { documents } = await readBackupStores(["documents"]);
  return documentsNotIn(
    documents,
    checkStores(rawStores).stores.documents ?? [],
  ).length;
}

function planDocuments(mine, theirs, merge) {
  const theirDocuments = theirs.documents ?? [];
  if (merge) {
    const rows = mergeRows(mine.documents, theirDocuments);
    return {
      documents: rows.value,
      changed: rows.added,
      kept: rows.kept,
      index: matchIndex(rows.value, mine.document_index, theirs.document_index),
    };
  }
  const mineById = new Map(mine.documents.map((doc) => [String(doc.id), doc]));
  const staying = documentsNotIn(mine.documents, theirDocuments);
  return {
    documents: [...theirDocuments, ...staying],
    changed: theirDocuments.filter(
      (doc) => !isSameValue(doc, mineById.get(String(doc.id)) ?? null),
    ).length,
    stayed: staying.length,
    index: [
      ...matchIndex(theirDocuments, theirs.document_index),
      ...matchIndex(staying, mine.document_index),
    ],
  };
}

function planKnowledgeBase(mine, theirs, merge) {
  if (!merge) return combineKnowledgeBases(mine, theirs);
  const differs = !isSameValue(mine, theirs) && !theirs.every(isBlank);
  const fills = differs && mine.every(isBlank);
  return { value: theirs, changed: fills, kept: differs && !fills };
}

/**
 * Work out what the stores should hold after a restore. Neither way of
 * restoring removes a document or a knowledge base entry that the backup does
 * not hold.
 * @returns {{contents: Object, added: string[], kept: string[], stayed: string[]}}
 *   all but contents are lines for the veteran; stayed is filled by Replace
 */
export function planStores(mine, theirs, merge) {
  const contents = {};
  const lines = { added: [], kept: [], stayed: [] };

  const documents = planDocuments(mine, theirs, merge);
  const label = (count) => `Documents in My Packet (${count})`;
  if (documents.changed > 0) {
    contents.documents = documents.documents;
    contents.document_index = documents.index;
    lines.added.push(label(documents.changed));
  }
  if (documents.kept > 0) lines.kept.push(label(documents.kept));
  if (documents.stayed > 0) lines.stayed.push(label(documents.stayed));

  const theirBase = theirs.knowledge_base ?? [];
  const base = planKnowledgeBase(mine.knowledge_base, theirBase, merge);
  if (base.changed) {
    contents.knowledge_base = base.value;
    lines.added.push("Knowledge base");
  }
  if (base.kept) lines.kept.push("Knowledge base");
  if (base.stayed > 0) {
    lines.stayed.push(`Knowledge base entries (${base.stayed})`);
  } else if (
    !merge &&
    theirBase.every(isBlank) &&
    !mine.knowledge_base.every(isBlank)
  ) {
    lines.stayed.push("Knowledge base");
  }
  return { contents, ...lines };
}
