/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Puts a backup's knowledge base over the device's own without losing entries
 * the backup does not hold. No storage access.
 */

import { fingerprint, isBlank, isRecord, isSameValue } from "./backupItems";

// The lists whose rows the app updates in place, and the fields that name one
// row there: the app never keeps two rows with the same ones. `filled` must not
// be empty. `settled` fields never change once they are known, so two rows that
// disagree on one are two entries. In every other list a row never changes, so
// only an equal row is the same entry.
const UPDATED_ROWS = {
  "medicalConditions.current": {
    filled: ["name"],
    settled: ["diagnosticCode", "icdCode"],
  },
  "serviceHistory.awards": { filled: ["name"], equal: ["date"] },
  "serviceHistory.deployments": {
    filled: ["location", "startDate"],
    equal: ["operation"],
    settled: ["endDate"],
  },
  "serviceHistory.servicePeriods": {
    filled: ["serviceStartDate", "serviceEndDate"],
    settled: ["branch", "component"],
  },
};

// Only documents carry an id the app gave them. Elsewhere an id comes from a
// model's answer, where every answer starts counting at 1.
const HAS_APP_IDS = /^documentation\./;

const plainText = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

// When a row was fetched does not make it another entry.
const contents = (row) =>
  fingerprint(isRecord(row) ? { ...row, importedAt: undefined } : row);

function nameOf(row, path) {
  if (!isRecord(row)) return null;
  if (HAS_APP_IDS.test(path)) return row.id ? String(row.id) : null;
  const rule = UPDATED_ROWS[path];
  if (!rule?.filled.every((field) => plainText(row[field]) !== "")) return null;
  return JSON.stringify(
    [...rule.filled, ...(rule.equal ?? [])].map((field) =>
      plainText(row[field]),
    ),
  );
}

// Rows by name, without the names a list uses more than once: those do not say
// which row is meant.
function rowsByName(rows, path) {
  const byName = new Map();
  const repeated = new Set();
  for (const row of rows) {
    const name = nameOf(row, path);
    if (name === null) continue;
    if (byName.has(name)) repeated.add(name);
    byName.set(name, row);
  }
  for (const name of repeated) byName.delete(name);
  return byName;
}

const disagree = (a, b, path) =>
  (UPDATED_ROWS[path]?.settled ?? []).some((field) => {
    const [mine, theirs] = [plainText(a[field]), plainText(b[field])];
    return mine !== "" && theirs !== "" && mine !== theirs;
  });

// `count.stayed` collects how many of the device's entries the backup lacks.
// Two rows that are not certainly the same entry both stay.
function combineLists(mine, theirs, count, path) {
  const inBackup = new Set(theirs.map(contents));
  const theirsByName = rowsByName(theirs, path);
  const mineByName = rowsByName(mine, path);
  const isInBackup = (row) => {
    if (inBackup.has(contents(row))) return true;
    const name = nameOf(row, path);
    const other = mineByName.has(name) ? theirsByName.get(name) : undefined;
    return other !== undefined && !disagree(row, other, path);
  };
  const staying = mine.filter((row) => !isInBackup(row));
  count.stayed += staying.length;
  return [...theirs, ...staying];
}

function combine(mine, theirs, count, path = []) {
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    return combineLists(mine, theirs, count, path.join("."));
  }
  if (isRecord(mine) && isRecord(theirs)) {
    const value = { ...mine };
    for (const [key, theirValue] of Object.entries(theirs)) {
      value[key] = Object.hasOwn(mine, key)
        ? combine(mine[key], theirValue, count, [...path, key])
        : theirValue;
    }
    return value;
  }
  const isOtherKind = typeof mine === "object" || typeof theirs === "object";
  if (isBlank(theirs) || (isOtherKind && !isBlank(mine))) return mine;
  return theirs;
}

// The app brings old entries up to date once and then sets a "migrated..."
// mark. With old entries from either side the mark must not stand, or they
// would never be brought up to date.
function openMigrations(value, mine, theirs) {
  const metadata = { ...value.metadata };
  for (const key of Object.keys(metadata)) {
    const isDone = mine.metadata?.[key] && theirs.metadata?.[key];
    if (key.startsWith("migrated") && !isDone) delete metadata[key];
  }
  return { ...value, metadata };
}

// The app numbers the documents of each kind in upload order and marks the
// last one as the newest.
function renumber(rows) {
  const uploaded = (row) => Date.parse(row.uploadDate) || 0;
  return [...rows]
    .sort((a, b) => uploaded(a) - uploaded(b))
    .map((row, index) => ({
      ...row,
      version: index + 1,
      mostRecent: index === rows.length - 1,
    }));
}

function matchDocumentList(value, theirs) {
  if (!isRecord(value.documentation)) return value;
  const documentation = { ...value.documentation };
  let documentCount = 0;
  for (const [kind, rows] of Object.entries(documentation)) {
    if (!Array.isArray(rows)) continue;
    documentCount += rows.length;
    const inBackup = theirs.documentation?.[kind]?.length ?? 0;
    if (inBackup > 0 && rows.length > inBackup && rows.every(isRecord)) {
      documentation[kind] = renumber(rows);
    }
  }
  return {
    ...value,
    documentation,
    metadata: { ...value.metadata, documentCount },
  };
}

/**
 * @param {Object[]} mine - The device's knowledge base records
 * @param {Object[]} theirs - The backup's
 * @returns {{value: Object[], changed: boolean, stayed: number}} the backup's
 *   version of every entry it holds, and the device's own for the rest
 */
export function combineKnowledgeBases(mine, theirs) {
  const count = { stayed: 0 };
  const theirById = new Map(
    theirs.filter((row) => !isBlank(row)).map((row) => [String(row.id), row]),
  );
  const value = mine.map((row) => {
    const other = theirById.get(String(row.id));
    theirById.delete(String(row.id));
    if (!other) return row;
    if (isBlank(row)) return matchDocumentList(other, other);
    const combined = combine(row, other, count);
    return matchDocumentList(openMigrations(combined, row, other), other);
  });
  value.push(...theirById.values());
  return { value, changed: !isSameValue(mine, value), stayed: count.stayed };
}
