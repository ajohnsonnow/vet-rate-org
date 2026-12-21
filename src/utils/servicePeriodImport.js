/**
 * Saving the service period of a reviewed import (the DD-214 analyzer and My
 * Packet's paste review). An import may add a new tour or leave a saved one
 * alone. It changes a saved tour only when the veteran chose "Update the
 * saved tour" for that tour in the review, and it says what it did.
 */
import {
  addImportedServicePeriod,
  fillEmptyServicePeriodFields,
  getServiceHistory,
  updateServicePeriod,
} from "./veteranProfile";
import { hasReadValue } from "./dd214ValueSources";
import {
  branchKey,
  describeTour,
  isEditedByDocument,
  planIncomingTour,
  problemWithChoice,
  sameSourceDocument,
  tourFacts,
} from "./tourReview";

export const BECAME_WINDOW_SENTENCE =
  "It is now recorded as a training or activation stretch from the document, so it is not counted as a separate enlistment.";

export const NOTHING_CHANGED_SENTENCE =
  "Nothing about your saved tours was changed by this step.";

export const TOUR_SAVE_FAILED_MESSAGE = `The service period could not be saved. Your browser may be blocking or out of storage. ${NOTHING_CHANGED_SENTENCE}`;

const UPDATABLE_FIELDS = [
  "serviceStartDate",
  "serviceEndDate",
  "branch",
  "component",
  "rank",
  "payGrade",
  "mos",
  "mosTitle",
  "characterOfService",
  "separationType",
  "separationAuthority",
  "separationCode",
  "reentryCode",
  "narrativeReason",
];

const DETAIL_LABELS = {
  branch: "branch",
  component: "component",
  rank: "rank",
  payGrade: "pay grade",
  mos: "MOS",
  mosTitle: "MOS title",
  characterOfService: "character of service",
  separationType: "type of separation",
  separationAuthority: "separation authority",
  separationCode: "separation code",
  reentryCode: "reentry code",
  narrativeReason: "narrative reason",
};
const DETAIL_FIELDS = Object.keys(DETAIL_LABELS);

const savedTours = () => getServiceHistory().servicePeriods;

const plainText = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const sameDetail = (field, a, b) =>
  field === "branch"
    ? branchKey(a) === branchKey(b)
    : plainText(a) === plainText(b);

const isEmpty = (value) =>
  value === undefined || value === null || value === "";

// What the document says about a tour whose dates are already saved: details
// the saved tour lacks, and details where the two disagree.
function compareDetails(savedPeriod, periodData) {
  const lacking = [];
  const differs = [];
  for (const field of DETAIL_FIELDS) {
    if (!hasReadValue(periodData[field])) continue;
    if (isEmpty(savedPeriod[field])) {
      lacking.push({ field, value: periodData[field] });
    } else if (!sameDetail(field, savedPeriod[field], periodData[field])) {
      differs.push({
        field,
        saved: savedPeriod[field],
        document: periodData[field],
      });
    }
  }
  return { lacking, differs };
}

const listDetails = (items, say) => items.map((item) => say(item)).join(", ");

const withValue = ({ field, value }) => `${DETAIL_LABELS[field]} (${value})`;

const whoEdited = (stored) =>
  isEditedByDocument(stored)
    ? "You updated this service period from a document earlier"
    : "You edited this service period yourself";

const noteKey = (note) =>
  [
    note.field,
    note.conflictingValue,
    note.conflictingSourceDocument,
    note.recordedAt,
  ].join("|");

// A disagreeing date can be noted on a tour after this step has looked at it
// (the review's start date, the flat DD-214 record), so what was noted at that
// point is kept to tell what was noted since.
const notesSince = (outcome, stored) =>
  (stored.fieldConflicts ?? []).filter(
    (note) => !outcome.notesBefore.includes(noteKey(note)),
  );

const notesNow = (savedPeriod) =>
  (
    savedTours().find((p) => p.id === savedPeriod.id) ?? savedPeriod
  ).fieldConflicts?.map(noteKey) ?? [];

function leftAloneSentence(outcome, stored) {
  const added = notesSince(outcome, stored);
  if (added.length === 0) return "Nothing was changed.";
  const what = added.every((note) => note.field === "serviceStartDate")
    ? "a start date that disagrees"
    : "a value that disagrees";
  return `A note about ${what} was added to it, and nothing else was changed.`;
}

function skipNotice(outcome, stored) {
  const parts = [
    `This service period (${describeTour(tourFacts(stored))}) is already saved, so it was not added again.`,
  ];
  if (outcome.filled.length > 0) {
    parts.push(
      `Details added from this document: ${listDetails(outcome.filled, withValue)}.`,
    );
  }
  if (outcome.lackingNotFilled.length > 0) {
    parts.push(
      `${whoEdited(stored)}, so nothing was filled in. This document also has ${listDetails(outcome.lackingNotFilled, withValue)}, which the saved one does not. ${leftAloneSentence(outcome, stored)} Add them in the Service tab if they are right.`,
    );
  }
  if (outcome.differs.length > 0) {
    const say = (d) =>
      `${DETAIL_LABELS[d.field]} (saved: ${d.saved}, document: ${d.document})`;
    parts.push(
      `The document differs from the saved service period on ${listDetails(outcome.differs, say)}. The saved values were kept.`,
    );
  }
  return parts.join(" ");
}

function addedNotice(outcome, stored) {
  const facts = tourFacts(stored);
  const partial = !facts.start || !facts.end;
  if (!outcome.hadSavedTours && !partial) return null;
  const incomplete = partial
    ? " It has only one date, so it is marked incomplete. You can finish it in the Service tab."
    : "";
  return `A new service period was added (${describeTour(facts)}).${incomplete}`;
}

/**
 * The message for what a review did to the tours, built from what is stored
 * now (so a date typed into the review shows as it was saved). Call it again
 * after anything else in the same save has touched the tour.
 */
export function tourOutcomeNotice(outcome) {
  if (!outcome) return null;
  if (outcome.kind === "none") {
    return "No service dates were ticked, so no service period was added or changed.";
  }
  const stored = savedTours().find((p) => p.id === outcome.id);
  if (!stored) return TOUR_SAVE_FAILED_MESSAGE;
  if (outcome.kind === "skip") return skipNotice(outcome, stored);
  if (outcome.kind === "added") return addedNotice(outcome, stored);
  const updated = `The saved service period was updated. It was ${outcome.before}; it is now ${describeTour(tourFacts(stored))}.`;
  return outcome.becameWindow
    ? `${updated} ${BECAME_WINDOW_SENTENCE}`
    : updated;
}

/** The same result with its message rebuilt from what is stored now. */
export function withCurrentTourNotice(result) {
  return result?.outcome
    ? { ...result, notice: tourOutcomeNotice(result.outcome) }
    : result;
}

const failed = () => ({
  ok: false,
  id: null,
  notice: TOUR_SAVE_FAILED_MESSAGE,
  changed: false,
});

function finished(outcome, changed) {
  return {
    ok: true,
    id: outcome.id,
    changed,
    outcome,
    notice: tourOutcomeNotice(outcome),
  };
}

// Saving the same choice twice (a second click, a retry after a save that
// stopped part way) must not add the tour twice: a saved tour with these dates
// from this document is the tour that was added. A training window and an
// enlistment with the same dates are two tours, so the scope must match too.
function tourAlreadyAdded(periodData, options) {
  const wanted = tourFacts(periodData);
  const wantsWindow = periodData.periodScope === "window";
  return savedTours().find((saved) => {
    const facts = tourFacts(saved);
    return (
      facts.start === wanted.start &&
      facts.end === wanted.end &&
      (saved.periodScope === "window") === wantsWindow &&
      sameSourceDocument(saved, options?.sourceDocument)
    );
  });
}

function addTour(periodData, options, hadSavedTours) {
  const already = tourAlreadyAdded(periodData, options);
  if (already) return skipTour(already, periodData);
  const id = addImportedServicePeriod(periodData, options);
  const saved = id && savedTours().find((p) => p.id === id);
  if (!saved) return failed();
  return finished({ kind: "added", id, hadSavedTours }, true);
}

// A Box 18 window that takes over a saved tour makes it a window too, so a
// training stretch is never counted as a second enlistment. A window that
// shares dates with its own document's primary tour never turns a saved tour
// into a window (see mayCollideWithOwnPrimary in formationTours).
const makesSavedTourAWindow = (saved, periodData, options) =>
  periodData.periodScope === "window" &&
  !saved?.periodScope &&
  !options?.mayCollideWithOwnPrimary;

function updateTour(periodId, periodData, options) {
  const before = savedTours().find((p) => p.id === periodId);
  const updates = {};
  for (const key of UPDATABLE_FIELDS) {
    if (hasReadValue(periodData[key])) updates[key] = periodData[key];
  }
  if (makesSavedTourAWindow(before, periodData, options)) {
    updates.periodScope = "window";
  }
  const done = updateServicePeriod(periodId, updates, {
    byDocument: true,
    sourceDocument: options?.sourceDocument,
  });
  const after = savedTours().find((p) => p.id === periodId);
  const took =
    done &&
    after &&
    (!updates.serviceStartDate ||
      tourFacts(after).start === tourFacts(updates).start) &&
    (!updates.serviceEndDate ||
      tourFacts(after).end === tourFacts(updates).end);
  if (!took) return failed();
  return finished(
    {
      kind: "updated",
      id: periodId,
      before: describeTour(tourFacts(before)),
      becameWindow: updates.periodScope === "window",
    },
    true,
  );
}

// The same two dates are already saved. A detail the saved tour lacks is
// filled in; a detail it has is never changed; a tour the veteran edited by
// hand is not filled at all.
function skipTour(savedPeriod, periodData) {
  const { lacking, differs } = compareDetails(savedPeriod, periodData);
  const outcome = {
    kind: "skip",
    id: savedPeriod.id,
    filled: [],
    lackingNotFilled: [],
    differs,
    notesBefore: notesNow(savedPeriod),
  };
  if (lacking.length === 0) return finished(outcome, false);
  if (savedPeriod.userEdited) {
    return finished({ ...outcome, lackingNotFilled: lacking }, false);
  }
  const details = Object.fromEntries(lacking.map((d) => [d.field, d.value]));
  const done = fillEmptyServicePeriodFields(savedPeriod.id, details);
  const after = savedTours().find((p) => p.id === savedPeriod.id);
  const took = done && lacking.every((d) => !isEmpty(after?.[d.field]));
  if (!took) return failed();
  return finished({ ...outcome, filled: lacking }, true);
}

/**
 * The decision for the tour a review is about to save, without saving.
 * @returns {{plan: Object, problem: string|null}}
 */
export function reviewTourChoice(tour, choice) {
  const saved = savedTours();
  const plan = planIncomingTour(tour, saved);
  return {
    plan,
    problem: problemWithChoice(plan, choice, tour, saved, { canUntick: true }),
  };
}

/**
 * Save the tour of a reviewed import.
 * @param {Object} tour start, end, branch, characterOfService, sourceDocument
 * @param {Object} periodData the fields to store (serviceStartDate ...)
 * @param {{action: "update"|"add", periodId?: string}|null} choice
 * @param {{sourceDocument: string, confidence: number}} options
 * @returns {{ok: boolean, id: string|null, notice: string|null,
 *   changed: boolean, needsChoice: boolean, outcome?: Object}} changed is
 *   true when a tour was added, updated or had details filled in.
 */
export function saveReviewedTour(tour, periodData, choice, options) {
  const saved = savedTours();
  const plan = planIncomingTour(tour, saved);
  return saveTourForPlan(plan, tour, periodData, choice, options, saved, {
    canUntick: true,
  });
}

/**
 * Save a tour whose plan the caller has already made (against `saved`, the
 * tours as they were before the review). Same result as saveReviewedTour.
 * `wording.canUntick` is for a review where unticking a row changes the tour.
 */
export function saveTourForPlan(
  plan,
  tour,
  periodData,
  choice,
  options,
  saved = savedTours(),
  wording = {},
) {
  const problem = problemWithChoice(plan, choice, tour, saved, wording);
  if (problem) {
    return {
      ok: false,
      id: null,
      notice: problem,
      changed: false,
      needsChoice: true,
    };
  }
  return {
    needsChoice: false,
    ...writePlan(plan, periodData, choice, options),
  };
}

function writePlan(plan, periodData, choice, options) {
  if (plan.kind === "none") {
    return finished({ kind: "none", id: null }, false);
  }
  if (plan.kind === "skip") return skipTour(plan.same, periodData);
  const hadSavedTours = savedTours().length > 0;
  if (plan.kind === "ask" && choice.action === "update") {
    return updateTour(choice.periodId, periodData, options);
  }
  return addTour(periodData, options, hadSavedTours);
}
