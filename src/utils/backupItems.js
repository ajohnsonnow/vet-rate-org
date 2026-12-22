/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Rules for one backed-up value: does it have the expected shape, is it empty,
 * and how does it merge with what is already on the device. No storage access.
 */

const JSON_SHAPES = new Set([
  "list",
  "textList",
  "map",
  "mapOrList",
  "record",
  "anyJson",
]);

// Values every install writes, which do not make a record worth keeping.
const BOOKKEEPING_FIELDS = new Set([
  "version",
  "schemaVersion",
  "lastUpdated",
  "createdAt",
  "updatedAt",
  "metadata",
  "id",
]);

export const isRecord = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

// "__proto__" survives JSON.parse as a normal field and changes an object's
// prototype when the app later copies it.
const dropProtoField = (key, value) =>
  key === "__proto__" ? undefined : value;

export function parseJson(text) {
  try {
    return { ok: true, value: JSON.parse(text, dropProtoField) };
  } catch {
    return { ok: false, value: undefined };
  }
}

function isEmptyValue(value) {
  if (value === null || value === undefined) return true;
  if (value === "" || value === false || value === 0) return true;
  if (typeof value !== "object") return false;
  return Object.values(value).every(isEmptyValue);
}

/** Nothing in it but empty fields and the bookkeeping every install writes. */
export function isBlank(value) {
  if (!isRecord(value)) return isEmptyValue(value);
  return Object.entries(value).every(
    ([key, inner]) => BOOKKEEPING_FIELDS.has(key) || isEmptyValue(inner),
  );
}

// Key order is not a difference.
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort((a, b) => (a < b ? -1 : 1))
      .map((key) => [key, canonical(value[key])]),
  );
}

export const fingerprint = (value) => JSON.stringify(canonical(value));

export const isSameValue = (a, b) => fingerprint(a) === fingerprint(b);

const isDateText = (text) =>
  /^\d{4}-\d{2}-\d{2}/.test(text) && !Number.isNaN(Date.parse(text));

const TEXT_SHAPES = {
  text: () => true,
  word: (text) => /^[A-Za-z0-9_-]{1,40}$/.test(text),
  flag: (text) => text === "true" || text === "false",
  date: (text) => text === "" || isDateText(text),
  number: (text) => text.trim() !== "" && Number.isFinite(Number(text)),
};

function checkStatus(text) {
  if (TEXT_SHAPES.word(text) || isDateText(text)) return { ok: true, text };
  const parsed = parseJson(text);
  return parsed.ok && isRecord(parsed.value)
    ? { ok: true, text: JSON.stringify(parsed.value) }
    : { ok: false };
}

const keepGoodRows = (rows, isGood) => {
  const kept = rows.filter(isGood);
  return { value: kept, dropped: rows.length - kept.length };
};

// A field a screen prints has to be text (rowText) or text or a number
// (rowPrintable); a record or a list there stops the screen from opening, and
// a number where code splits or measures text stops a download.
const isText = (value) =>
  value === undefined || value === null || typeof value === "string";

const isPrintable = (value) =>
  isText(value) || (typeof value === "number" && Number.isFinite(value));

const isGoodRow = (entry) => (row) =>
  isRecord(row) &&
  (entry.rowText ?? []).every((f) => isText(row[f])) &&
  (entry.rowPrintable ?? []).every((f) => isPrintable(row[f]));

function keepGoodEntries(map, isGood) {
  const kept = Object.entries(map).filter(([, row]) => isGood(row));
  return {
    value: Object.fromEntries(kept),
    dropped: Object.keys(map).length - kept.length,
  };
}

function checkJsonValue(entry, value) {
  const { shape } = entry;
  const isList = Array.isArray(value);
  if (
    (entry.rowText || entry.rowPrintable) &&
    isRecord(value) &&
    ["map", "mapOrList"].includes(shape)
  ) {
    return keepGoodEntries(value, isGoodRow(entry));
  }
  if (shape === "list" && isList) return keepGoodRows(value, isGoodRow(entry));
  if (shape === "textList" && isList) {
    return keepGoodRows(value, (row) => typeof row === "string");
  }
  if (shape === "mapOrList" && isList) {
    return keepGoodRows(value, isGoodRow(entry));
  }
  if (shape === "anyJson" && isList) return { value, dropped: 0 };
  if (["record", "map", "mapOrList", "anyJson"].includes(shape)) {
    return isRecord(value) ? { value, dropped: 0 } : null;
  }
  return null;
}

function dropDamagedLists(checked, fields) {
  for (const field of fields) {
    const rows = checked.value[field];
    if (rows === undefined || rows === null) continue;
    if (Array.isArray(rows)) {
      const good = keepGoodRows(rows, (row) => row !== null);
      checked.value[field] = good.value;
      checked.dropped += good.dropped;
    } else {
      delete checked.value[field];
      checked.dropped += 1;
    }
  }
}

/**
 * Check one stored string against the shape its entry expects.
 * @returns {{ok: boolean, text?: string, value?: any, dropped?: number}} text
 *   is what may be written; dropped counts unreadable rows left out of a list
 */
export function checkShape(entry, text) {
  if (typeof text !== "string") return { ok: false };
  if (entry.shape === "status") return checkStatus(text);
  if (!JSON_SHAPES.has(entry.shape)) {
    return TEXT_SHAPES[entry.shape](text) ? { ok: true, text } : { ok: false };
  }
  const parsed = parseJson(text);
  const checked = parsed.ok ? checkJsonValue(entry, parsed.value) : null;
  if (!checked) return { ok: false };
  for (const field of entry.inner ?? []) {
    const rows = checked.value[field];
    if (rows === undefined) continue;
    if (!Array.isArray(rows)) return { ok: false };
    const inner = keepGoodRows(rows, isRecord);
    checked.value[field] = inner.value;
    checked.dropped += inner.dropped;
  }
  dropDamagedLists(checked, entry.lists ?? []);
  return {
    ok: true,
    text: JSON.stringify(checked.value),
    value: checked.value,
    dropped: checked.dropped,
  };
}

const rowId = (row) =>
  isRecord(row) && (typeof row.id === "string" || typeof row.id === "number")
    ? String(row.id)
    : null;

/**
 * Add the rows the device does not have. A row is the same one when its id
 * matches, or, without an id, when everything in it matches.
 * @returns {{value: Array, added: number, kept: number}} kept counts rows that
 *   exist in both with different contents, where the device's row stayed
 */
export function mergeRows(mine, theirs) {
  const byId = new Map();
  const seen = new Set();
  for (const row of mine) {
    if (rowId(row) !== null) byId.set(rowId(row), row);
    seen.add(fingerprint(row));
  }
  const value = [...mine];
  let kept = 0;
  for (const row of theirs) {
    const id = rowId(row);
    const print = fingerprint(row);
    if (seen.has(print)) continue;
    if (id !== null && byId.has(id)) {
      kept += 1;
      continue;
    }
    if (id !== null) byId.set(id, row);
    seen.add(print);
    value.push(row);
  }
  return { value, added: value.length - mine.length, kept };
}

function mergeMaps(mine, theirs) {
  const value = { ...mine };
  let added = 0;
  let kept = 0;
  for (const [key, theirValue] of Object.entries(theirs)) {
    if (!Object.hasOwn(mine, key) || isBlank(mine[key])) {
      if (isBlank(theirValue) && Object.hasOwn(mine, key)) continue;
      value[key] = theirValue;
      added += 1;
    } else if (!isSameValue(mine[key], theirValue)) {
      kept += 1;
    }
  }
  return { value, added, kept };
}

function mergeInnerLists(fields, mine, theirs) {
  const value = { ...theirs, ...mine };
  let added = 0;
  let kept = 0;
  for (const field of fields) {
    const merged = mergeRows(mine[field] ?? [], theirs[field] ?? []);
    value[field] = merged.value;
    added += merged.added;
    kept += merged.kept;
  }
  return { value, added, kept };
}

function mergeJson(entry, mine, theirs) {
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    return mergeRows(mine, theirs);
  }
  if (Array.isArray(mine) !== Array.isArray(theirs)) return null;
  if (entry.inner) {
    const isUsable = entry.inner.every((field) =>
      Array.isArray(mine[field] ?? []),
    );
    return isUsable ? mergeInnerLists(entry.inner, mine, theirs) : null;
  }
  if (entry.shape === "map" || entry.shape === "mapOrList") {
    return mergeMaps(mine, theirs);
  }
  return null;
}

const NO_CHANGE = Object.freeze({ text: null, added: 0, kept: 0 });
const KEEP_MINE = Object.freeze({ text: null, added: 0, kept: 1 });

function mergeJsonText(entry, mineText, theirText, whenMineIsBlank) {
  const mine = parseJson(mineText);
  // A value on this device that cannot be read is still the veteran's, so it
  // is never replaced here.
  if (!mine.ok) return KEEP_MINE;
  if (isBlank(mine.value)) return whenMineIsBlank;
  const theirs = parseJson(theirText).value;
  if (isBlank(theirs) || isSameValue(mine.value, theirs)) return NO_CHANGE;

  const merged = mergeJson(entry, mine.value, theirs);
  if (!merged) return KEEP_MINE;
  return {
    text: merged.added > 0 ? JSON.stringify(merged.value) : null,
    added: merged.added,
    kept: merged.kept,
  };
}

/**
 * Merge one value from a backup into the device's own. The device always wins
 * where both hold something.
 * @param {Object} entry - Entry from backupRegistry.js
 * @param {string|null} mineText - What the device holds
 * @param {string} theirText - A value that already passed checkShape
 * @returns {{text: string|null, added: number, kept: number}} text is null
 *   when nothing has to be written
 */
export function mergeText(entry, mineText, theirText) {
  const isJson = JSON_SHAPES.has(entry.shape);
  const isEmpty = isJson && isBlank(parseJson(theirText).value);
  const whole = { text: theirText, added: isEmpty ? 0 : 1, kept: 0 };
  if (mineText === null) return whole;
  if (mineText === theirText) return NO_CHANGE;
  if (entry.kind === "setting" || !isJson) {
    return mineText === "" ? whole : KEEP_MINE;
  }
  return mergeJsonText(entry, mineText, theirText, isEmpty ? NO_CHANGE : whole);
}
