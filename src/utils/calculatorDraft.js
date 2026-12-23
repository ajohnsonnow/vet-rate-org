/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * The rating calculator's unfinished worksheet (its rows and dependents),
 * kept in this browser so closing or reloading does not lose it.
 *
 * It is stored like My Ratings, but left out of backups on purpose: a listed
 * work key makes the browser ask "Leave site?" after every change.
 */

import { readRating } from "./vaCalculator";

const DRAFT_KEY = "vet_rate_calculator_draft";

const NO_DEPENDENTS = Object.freeze({
  married: false,
  spouseAidAttendance: false,
  childrenUnder18: 0,
  childrenSchool: 0,
  dependentParents: 0,
});

// The row shows its name, rating and side; anything React cannot render there
// would take the whole calculator down.
const isRow = (row) =>
  typeof row === "object" &&
  row !== null &&
  typeof row.name === "string" &&
  readRating(row.rating) !== null &&
  (row.side === undefined || row.side === null || typeof row.side === "string");

const readValue = (stored, blank) => {
  if (typeof blank === "boolean") return stored === true;
  return Number.isInteger(stored) && stored > 0 ? stored : blank;
};

const readDependents = (stored) =>
  Object.fromEntries(
    Object.entries(NO_DEPENDENTS).map(([field, blank]) => [
      field,
      readValue(stored?.[field], blank),
    ]),
  );

export function readCalculatorDraft() {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(DRAFT_KEY));
  } catch (error) {
    console.error("Error reading the calculator draft:", error);
  }
  return {
    conditions: Array.isArray(stored?.conditions)
      ? stored.conditions.filter(isRow)
      : [],
    dependents: readDependents(stored?.dependents),
  };
}

export function saveCalculatorDraft(conditions, dependents) {
  const isBlank =
    conditions.length === 0 &&
    Object.entries(NO_DEPENDENTS).every(
      ([field, blank]) => dependents[field] === blank,
    );
  try {
    if (isBlank) localStorage.removeItem(DRAFT_KEY);
    else {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ conditions, dependents }),
      );
    }
  } catch (error) {
    console.error("Error saving the calculator draft:", error);
  }
}

export const noDependents = () => ({ ...NO_DEPENDENTS });
