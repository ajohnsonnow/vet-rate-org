/**
 * Saving the service period of a reviewed import (the DD-214 analyzer and My
 * Packet's paste review). An import may add a new tour or leave a saved one
 * alone. It changes a saved tour only when the veteran chose "Update the
 * saved tour" for that tour in the review, and it says what it did.
 */
import {
  addImportedServicePeriod,
  getServiceHistory,
  updateServicePeriod,
} from "./veteranProfile";
import { hasReadValue } from "./dd214ValueSources";
import {
  describeTour,
  planIncomingTour,
  problemWithChoice,
  tourFacts,
} from "./tourReview";

export const TOUR_SAVE_FAILED_MESSAGE =
  "The service period could not be saved. Your browser may be blocking or out of storage. Nothing about your saved tours was changed by this step.";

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

const savedTours = () => getServiceHistory().servicePeriods;

function addTour(periodData, options, hadSavedTours) {
  const id = addImportedServicePeriod(periodData, options);
  const saved = id && savedTours().find((p) => p.id === id);
  if (!saved) return { ok: false, id: null, notice: TOUR_SAVE_FAILED_MESSAGE };
  const facts = tourFacts(saved);
  const partial = !facts.start || !facts.end;
  if (!hadSavedTours && !partial) return { ok: true, id, notice: null };
  const incomplete = partial
    ? " It has only one date, so it is marked incomplete. You can finish it in the Service tab."
    : "";
  return {
    ok: true,
    id,
    notice: `A new service period was added (${describeTour(facts)}).${incomplete}`,
  };
}

function updateTour(periodId, periodData) {
  const before = savedTours().find((p) => p.id === periodId);
  const updates = {};
  for (const key of UPDATABLE_FIELDS) {
    if (hasReadValue(periodData[key])) updates[key] = periodData[key];
  }
  const done = updateServicePeriod(periodId, updates);
  const after = savedTours().find((p) => p.id === periodId);
  const took =
    done &&
    after &&
    (!updates.serviceStartDate ||
      tourFacts(after).start === tourFacts(updates).start) &&
    (!updates.serviceEndDate ||
      tourFacts(after).end === tourFacts(updates).end);
  if (!took) return { ok: false, id: null, notice: TOUR_SAVE_FAILED_MESSAGE };
  return {
    ok: true,
    id: periodId,
    notice: `The saved service period was updated. It was ${describeTour(tourFacts(before))}; it is now ${describeTour(tourFacts(after))}.`,
  };
}

/**
 * The decision for the tour a review is about to save, without saving.
 * @returns {{plan: Object, problem: string|null}}
 */
export function reviewTourChoice(tour, choice) {
  const saved = savedTours();
  const plan = planIncomingTour(tour, saved);
  return { plan, problem: problemWithChoice(plan, choice, tour, saved) };
}

/**
 * Save the tour of a reviewed import.
 * @param {Object} tour start, end, branch, characterOfService, sourceDocument
 * @param {Object} periodData the fields to store (serviceStartDate ...)
 * @param {{action: "update"|"add", periodId?: string}|null} choice
 * @param {{sourceDocument: string, confidence: number}} options
 * @returns {{ok: boolean, id: string|null, notice: string|null,
 *   needsChoice: boolean}}
 */
export function saveReviewedTour(tour, periodData, choice, options) {
  const { plan, problem } = reviewTourChoice(tour, choice);
  if (problem) {
    return { ok: false, id: null, notice: problem, needsChoice: true };
  }
  const result = writePlan(plan, periodData, choice, options);
  return { needsChoice: false, ...result };
}

function writePlan(plan, periodData, choice, options) {
  if (plan.kind === "none") {
    return {
      ok: true,
      id: null,
      notice:
        "No service dates were ticked, so no service period was added or changed.",
    };
  }
  if (plan.kind === "skip") {
    return {
      ok: true,
      id: plan.same.id,
      notice: `This service period (${describeTour(tourFacts(plan.same))}) is already saved, so it was not added again.`,
    };
  }
  const hadSavedTours = savedTours().length > 0;
  if (plan.kind === "ask" && choice.action === "update") {
    return updateTour(choice.periodId, periodData);
  }
  return addTour(periodData, options, hadSavedTours);
}
