/**
 * Deciding what an import or a paste may do with the service periods
 * (tours) already saved. An import may add a new tour or leave a saved one
 * alone. It may change a saved tour only when the veteran chose "Update the
 * saved tour" for that tour in the review, and never to dates that cannot be
 * true. This module holds the decision only; nothing here writes.
 */
import { parseExplicitDate } from "./dateUtils";
import { isSameCalendarDay } from "./serviceEntryDate";

export const PASTED_TEXT_SOURCE = "Pasted DD214 Text";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const TWO_DIGIT_YEAR = /^\d{1,2}[-/]\d{1,2}[-/]\d{2}$/;

export function longDay(iso) {
  const match = ISO_DAY.exec(iso || "");
  if (!match) return null;
  return `${MONTHS[Number(match[2]) - 1]} ${Number(match[3])}, ${match[1]}`;
}

/**
 * The calendar day a typed or read date means, as YYYY-MM-DD, or null. A
 * two-digit year is never guessed into a century.
 */
export function readTourDate(value) {
  if (typeof value !== "string" || value.trim() === "") return null;
  if (TWO_DIGIT_YEAR.test(value.trim())) return null;
  return parseExplicitDate(value) || null;
}

const BRANCH_WORDS = [
  ["marine", "marines"],
  ["navy", "navy"],
  ["air force", "airforce"],
  ["coast guard", "coastguard"],
  ["space force", "spaceforce"],
  ["army", "army"],
];

export function branchKey(text) {
  const lower = String(text || "")
    .trim()
    .toLowerCase();
  if (!lower) return "";
  const found = BRANCH_WORDS.find(([word]) => lower.includes(word));
  return found ? found[1] : lower.replace(/[^a-z0-9]/g, "");
}

const plain = (text) =>
  String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/**
 * The few facts of a tour the review shows and compares. `period` may be a
 * saved period (serviceStartDate ...) or an incoming one (start ...).
 */
export function tourFacts(period) {
  return {
    start: readTourDate(period.serviceStartDate ?? period.start ?? ""),
    end: readTourDate(period.serviceEndDate ?? period.end ?? ""),
    branch: period.branch || "",
    characterOfService: period.characterOfService || "",
  };
}

export function describeTour(facts) {
  const start = facts.start ? longDay(facts.start) : "no start date";
  const end = facts.end ? longDay(facts.end) : "no end date";
  const parts = [`${start} to ${end}`];
  if (facts.branch) parts.unshift(facts.branch);
  return parts.join(", ");
}

export function sameSourceDocument(saved, sourceDocument) {
  if (!sourceDocument || sourceDocument === PASTED_TEXT_SOURCE) return false;
  const sources = Array.isArray(saved.sources) ? saved.sources : [];
  return (
    saved.sourceDocument === sourceDocument ||
    sources.some((s) => s.sourceDocument === sourceDocument)
  );
}

function overlaps(incoming, saved) {
  if (!incoming.start || !incoming.end || !saved.start) return false;
  const savedEnd = saved.end || saved.start;
  return incoming.start <= savedEnd && incoming.end >= saved.start;
}

function sameStart(incoming, saved) {
  return (
    !!incoming.start &&
    !!saved.start &&
    isSameCalendarDay(incoming.start, saved.start)
  );
}

function resembles(incoming, saved, sourceDocument, savedPeriod) {
  if (sameStart(incoming, saved)) return true;
  if (
    overlaps(incoming, saved) &&
    incoming.branch &&
    saved.branch &&
    branchKey(incoming.branch) === branchKey(saved.branch)
  ) {
    return true;
  }
  return sameSourceDocument(savedPeriod, sourceDocument);
}

function sameEnd(incoming, saved) {
  return (
    !!incoming.end && !!saved.end && isSameCalendarDay(incoming.end, saved.end)
  );
}

// Identical: the same two dates, and nothing the new one says about the
// branch or the character of service contradicts the saved tour.
function identical(incoming, saved) {
  if (!sameStart(incoming, saved) || !sameEnd(incoming, saved)) return false;
  const agrees = (a, b, key) => !a || !b || key(a) === key(b);
  return (
    agrees(incoming.branch, saved.branch, branchKey) &&
    agrees(incoming.characterOfService, saved.characterOfService, plain)
  );
}

/**
 * What an import may do with a tour read from a document or a paste.
 *
 *  - "none": no date was read, so there is no tour to add or change.
 *  - "add": nothing saved resembles it; it is added as a new tour.
 *  - "skip": an identical tour is saved; nothing is added.
 *  - "ask": a saved tour resembles it (a tour with only one date resembles
 *    every saved tour, because it cannot be told which one it belongs to);
 *    the veteran must choose.
 *
 * @param {{start?: string, end?: string, branch?: string,
 *   characterOfService?: string, sourceDocument?: string}} incomingTour
 * @param {Array<Object>} savedPeriods
 */
export function planIncomingTour(incomingTour, savedPeriods = []) {
  const incoming = tourFacts(incomingTour);
  if (!incoming.start && !incoming.end) {
    return { kind: "none", incoming, candidates: [] };
  }
  const saved = savedPeriods.map((period) => ({
    period,
    facts: tourFacts(period),
  }));
  if (incoming.start && incoming.end) {
    const same = saved.find((s) => identical(incoming, s.facts));
    if (same) return { kind: "skip", incoming, same: same.period };
  }
  const candidates = saved
    .filter(
      (s) =>
        !(incoming.start && incoming.end) ||
        resembles(incoming, s.facts, incomingTour.sourceDocument, s.period),
    )
    .map((s) => s.period);
  if (candidates.length === 0) return { kind: "add", incoming, candidates };
  return { kind: "ask", incoming, candidates };
}

/**
 * The tour a saved one becomes when the veteran chooses to update it: the
 * saved tour with only the dates the new one has put over it.
 */
export function resultingTour(savedPeriod, incomingTour) {
  const saved = tourFacts(savedPeriod);
  const incoming = tourFacts(incomingTour);
  return {
    start: incoming.start || saved.start,
    end: incoming.end || saved.end,
  };
}

/**
 * A saved tour that an import review updated at the veteran's choice is
 * protected like a hand edit, but it was not the veteran's own hand edit.
 */
export const isEditedByDocument = (period) =>
  period?.userEdited === true && period?.editedByDocument === true;

const ENTRY_AFTER_SEPARATION_MESSAGE =
  "With these dates the saved tour would start after it ends. Check both dates, or add this as a separate tour.";

// Only a review where unticking a row changes the dates (the DD-214 import and
// the paste review) can offer it. Muster Call needs every row ticked, and a
// C-File's dates come from the document already filed.
const ENTRY_AFTER_SEPARATION_UNTICK_MESSAGE =
  "With these dates the saved tour would start after it ends. Check both dates, add this as a separate tour, or untick a row.";

/** A problem with the tour that would result from the choice, or null. */
export function problemWithChoice(
  plan,
  choice,
  incomingTour,
  savedPeriods,
  { canUntick = false } = {},
) {
  if (plan.kind !== "ask") return null;
  if (!choice) {
    return "Choose what to do with this service period: update the saved tour, or add it as a separate tour.";
  }
  if (choice.action === "add") return null;
  const target = savedPeriods.find((p) => p.id === choice.periodId);
  if (!target || !plan.candidates.some((p) => p.id === target.id)) {
    return "The saved tour you chose is no longer there. Choose again.";
  }
  const result = resultingTour(target, incomingTour);
  if (result.start && result.end && result.start > result.end) {
    return canUntick
      ? ENTRY_AFTER_SEPARATION_UNTICK_MESSAGE
      : ENTRY_AFTER_SEPARATION_MESSAGE;
  }
  return null;
}
