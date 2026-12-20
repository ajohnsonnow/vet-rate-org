/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Puts a backup's knowledge base over the device's own without losing entries
 * the backup does not hold. No storage access.
 */

import { fingerprint, isBlank, isRecord, isSameValue } from "./backupItems";

// What makes an entry without an id the same one in both places. Details that
// change over time (a rating, a status, a dose) are left out on purpose.
const IDENTITY_FIELDS = [
  "name",
  "condition",
  "conditionName",
  "primaryCondition",
  "secondaryCondition",
  "code",
  "title",
  "fact",
  "weakness",
  "evidenceType",
  "type",
  "hazard",
  "incident",
  "claimNumber",
  "eventType",
  "description",
  "reason",
  "location",
  "facility",
  "provider",
  "examiner",
  "statedBy",
  "date",
  "startDate",
  "serviceStartDate",
  "admitDate",
  "filedDate",
  "appealDate",
  "decisionDate",
  "effectiveDate",
];

const plainText = (value) =>
  String(value).trim().toLowerCase().replace(/\s+/g, " ");

const isFilled = (value) =>
  typeof value === "number" || (typeof value === "string" && value !== "");

function identity(row) {
  if (!isRecord(row)) return fingerprint(row);
  if (isFilled(row.id)) return `id ${row.id}`;
  const parts = IDENTITY_FIELDS.filter((field) => isFilled(row[field])).map(
    (field) => [field, plainText(row[field])],
  );
  return parts.length > 0 ? JSON.stringify(parts) : fingerprint(row);
}

// `count.stayed` collects how many of the device's entries the backup lacks.
function combineLists(mine, theirs, count) {
  const inBackup = new Set(theirs.map(identity));
  const staying = mine.filter((row) => !inBackup.has(identity(row)));
  count.stayed += staying.length;
  return [...theirs, ...staying];
}

function combine(mine, theirs, count) {
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    return combineLists(mine, theirs, count);
  }
  if (isRecord(mine) && isRecord(theirs)) {
    const value = { ...mine };
    for (const [key, theirValue] of Object.entries(theirs)) {
      value[key] = Object.hasOwn(mine, key)
        ? combine(mine[key], theirValue, count)
        : theirValue;
    }
    return value;
  }
  const isOtherKind = typeof mine === "object" || typeof theirs === "object";
  if (isBlank(theirs) || (isOtherKind && !isBlank(mine))) return mine;
  return theirs;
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
    const combined = isBlank(row) ? other : combine(row, other, count);
    return matchDocumentList(combined, other);
  });
  value.push(...theirById.values());
  return { value, changed: !isSameValue(mine, value), stayed: count.stayed };
}
