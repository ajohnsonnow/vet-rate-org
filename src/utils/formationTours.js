/**
 * The service periods (tours) a document read by Muster Call or the C-File
 * Analyzer would write, and what the veteran is asked before any of them is
 * written. A tour that nothing saved resembles is added. A tour that matches
 * a saved one is never merged into it silently: the veteran chooses to update
 * the saved tour or add a separate one (the same choice the DD-214 and My
 * Packet reviews give), and without a choice the saved tour is left alone.
 */
import { parseExplicitDate, isSameServicePeriod } from "./dateUtils";
import {
  _isSoleFreshSibling,
  findSavedPeriodAnUpsertWouldTouch,
  recordServicePeriodSupport,
  getServiceHistory,
  upsertServicePeriod,
} from "./veteranProfile";
import { isSameCalendarDay } from "./serviceEntryDate";
import {
  planIncomingTour,
  problemWithChoice,
  sameSourceDocument,
} from "./tourReview";
import { BECAME_WINDOW_SENTENCE, saveTourForPlan } from "./servicePeriodImport";

// Box 12b (NET ACTIVE SERVICE THIS PERIOD) is stored as a formatted string by
// parseServiceRecord (e.g. "4 years, 2 months, 15 days"). DD214DataGridB in
// MyPacket.jsx renders numeric yearsService/monthsService, so reconstitute
// them here instead of dropping the already-extracted value.
const _parseServiceTimeString = (str) => {
  if (!str) return { years: null, months: null, days: null };
  // years/months/days are always 1-3 digits in practice; bounding the
  // quantifier (was \d+) avoids a genuine slow path confirmed via
  // adversarial timing test (13s+ on 50k-digit input) without changing
  // behavior on any real extracted service-time string.
  const match =
    /(\d{1,3})\s*years?,\s*(\d{1,3})\s*months?(?:,\s*(\d{1,3})\s*days?)?/i.exec(
      str,
    );
  if (!match) return { years: null, months: null, days: null };
  return {
    years: Number.parseInt(match[1], 10),
    months: Number.parseInt(match[2], 10),
    days: match[3] ? Number.parseInt(match[3], 10) : null,
  };
};

// Field builders below are split out of buildDD214ProfileUpdate purely to
// keep that function's cyclomatic complexity under the repo's lint ceiling
// - every branch here is a field default, no new behavior.
function _buildDD214IdentityFields(d) {
  return {
    fullName: d.veteranName || null,
    // FIX-19: which form type actually supplied fullName - the merged
    // record could come from a DD214, NGB22, DD256, or DD257, and the
    // Service tab's Name card used to hardcode "DD-214, Block 1" regardless
    // of which one actually won the confidence merge. Only set when this
    // extraction actually found a name, so it merges through
    // _mergeDD214Record's existing per-field confidence/emptiness rules in
    // lockstep with fullName itself (same empty/non-empty state on every
    // merge event) rather than needing its own bespoke tracking.
    fullNameSourceForm: d.veteranName ? d.formType || null : null,
    lastName: d.lastName || null,
    firstName: d.firstName || null,
    middleName: d.middleName || null,
    dateOfBirth: d.dateOfBirth || null,
    branch: d.branch || null,
    component: d.component || null,
    rank: d.rank || null,
    payGrade: d.payGrade || null,
    mos: d.mos || null,
    mosTitle: d.mosTitle || null,
    entryDate: d.serviceStartDate || null,
    entryDateDerived: !!d.serviceStartDateDerived,
    separationDate: d.serviceEndDate || null,
    placeOfEntry: d.placeOfEntry || null,
    placeOfEntryLowConfidence: !!d.placeOfEntryLowConfidence,
  };
}

function _buildDD214ServiceAndSeparationFields(d, result, serviceTime) {
  return {
    netActiveService: d.totalActiveService || null,
    totalPriorActiveService: d.totalPriorActiveService || null,
    totalPriorInactiveService: d.totalPriorInactiveService || null,
    yearsService: serviceTime.years,
    monthsService: serviceTime.months,
    daysService: serviceTime.days,
    militaryEducation: d.militaryEducation ? [d.militaryEducation] : [],
    separationType: d.separationType || null,
    characterOfService: d.dischargeType || null,
    separationAuthority: d.separationAuthority || null,
    separationCode: d.spdCode || null,
    reentryCode: d.reentryCode || null,
    narrativeReason: d.narrativeReason || null,
    // Tri-state: true/false when actually known, null when not extracted -
    // `!!` used to coerce "not extracted" into a definite "no".
    foreignService: d.foreignService ?? null,
    combatService: d.combatService || null,
    extractedText: (result.text || "").substring(0, 10000),
    confidence: result.classification?.confidence ?? 0,
    additionalPeriods: Array.isArray(d.additionalPeriods)
      ? d.additionalPeriods
      : [],
  };
}

// Maps parseServiceRecord()/buildVisionParsedServiceRecord() field names
// (musterCallProcessor's own DD214 extraction) onto the field names
// saveDD214Data() (veteranProfile.js) expects. The two never agreed on names
// because saveDD214Data's other two callers (MyPacket.jsx, DD214Analyzer.jsx)
// feed it AI/regex output from a separate extractor (dd214FieldExtractor.js)
// that already uses saveDD214Data's names. remarks has no saveDD214Data
// target and is intentionally left unmapped rather than invented.
// deployments likewise has no saveDD214Data target - it's written by its
// own saveDeploymentsToProfile (addDeployment), the same store the
// Service tab's own deployments list reads, not through this record.
// placeOfEntry has no saveDD214Data target either, but FIX-15 forwards it
// here anyway for the period-scoped servicePeriods[] write.
export const buildDD214ProfileUpdate = (result) => {
  const d = result.extractedData || {};
  const serviceTime = _parseServiceTimeString(d.totalActiveService);
  return {
    ..._buildDD214IdentityFields(d),
    ..._buildDD214ServiceAndSeparationFields(d, result, serviceTime),
  };
};

// The canonical service period shape (C1 multi-period model) mandates
// "YYYY-MM-DD" dates, but parseServiceRecord's own box extractors
// (_normalizeDateMatch) emit MM/DD/YYYY - normalize at this write boundary
// rather than touching the parser.
// N7 (final8 QA, 2026-09-24): used to fall back to `Date.parse`, which is
// lenient enough to accept "SINAI 12" as a real (wrong) date. Delegates to
// dateUtils.parseExplicitDate, which only accepts the explicit formats
// this file's own parsers emit and returns null for anything else -
// shared with the VKB's own _toIsoDate (veteranKnowledgeBase.js) so both
// close the same gap from one implementation.
const _toISODateString = (dateStr) => parseExplicitDate(dateStr);

/**
 * The veteran's review edits laid over what the document read. The service
 * start date stays as the document printed it: a typed start date is a
 * correction (setServiceEntryDate), not a different document.
 */
export function applyVerifiedFields(extractionResult, verifiedData) {
  const {
    serviceStartDate: _serviceStartDate,
    serviceStartDateDerived: _serviceStartDateDerived,
    ...restFields
  } = verifiedData || {};
  return {
    ...extractionResult,
    extractedData: { ...extractionResult.extractedData, ...restFields },
  };
}

function buildItem(key, periodData, options) {
  return {
    key,
    periodData,
    options,
    tour: {
      start: periodData.serviceStartDate || undefined,
      end: periodData.serviceEndDate || undefined,
      branch: periodData.branch || undefined,
      characterOfService: periodData.characterOfService || undefined,
      sourceDocument: options.sourceDocument,
    },
  };
}

// The primary period of a DD214/NGB-22 (Boxes 12a/12b), keyed by its dates so
// genuinely different enlistment periods never collide - FIX-11.
function primaryTourItem(fileName, result, candidate) {
  return buildItem(
    "primary",
    {
      serviceStartDate: _toISODateString(candidate.entryDate),
      serviceEndDate: _toISODateString(candidate.separationDate),
      serviceStartDateDerived: !!candidate.entryDateDerived,
      branch: candidate.branch || "",
      component: candidate.component || "",
      formType: result.extractedData.formType || "DD214",
      rank: candidate.rank || "",
      payGrade: candidate.payGrade || "",
      mos: candidate.mos || "",
      mosTitle: candidate.mosTitle || "",
      characterOfService: candidate.characterOfService || "",
      separationType: candidate.separationType || "",
      separationAuthority: candidate.separationAuthority || "",
      separationCode: candidate.separationCode || "",
      reentryCode: candidate.reentryCode || "",
      narrativeReason: candidate.narrativeReason || "",
      netActiveService: candidate.netActiveService || "",
      yearsService: candidate.yearsService,
      monthsService: candidate.monthsService,
      daysService: candidate.daysService,
      foreignService: candidate.foreignService ?? null,
      militaryEducation: candidate.militaryEducation?.[0] || "",
      placeOfEntry: candidate.placeOfEntry || "",
      placeOfEntryLowConfidence: !!candidate.placeOfEntryLowConfidence,
    },
    { sourceDocument: fileName, confidence: candidate.confidence },
  );
}

// D-2 (final7 QA, 2026-09-24): candidate.separationDate is only extracted
// from Box 12b, which an NGB-22 (unlike a DD214) doesn't always carry -
// when it's missing, no additionalPeriod's end date could ever equal it,
// so the rank never attached to any of them even when exactly one Active
// Duty period unambiguously deserved it. D-2 fell back to "the latest
// Active Duty period this same document describes" as a terminal-period
// proxy whenever separationDate was absent.
//
// D11-4 (final11 QA, 2026-09-27): that fallback is still a guess. Without
// an extracted separation date, nothing on the document proves its rank
// field applies to that particular window at all - a lone Active Duty
// period is still a period that may have been served years earlier, at a
// lower rank, than whatever rank the document's own (undated) separation
// reflects. Removed: a Box-18 window now gets a rank only via a proven
// link (its own DD214, or this NGB-22's own separation date, extracted AND
// equal to that window's own end date).
//
// FIX-15: NGB-22 Box 18's granular IADT/AD date ranges (see
// _extractNGB22PeriodDates) each become their own servicePeriods[] entry,
// additive to the single Box 12a/12b period. Box-18 window demotion fix
// (final15 QA review): a window range that happens to match THIS SAME
// IMPORT's own primary-period dates is flagged via `mayCollideWithOwnPrimary`
// - veteranProfile.js's `_isOwnSiblingWindow` uses it to bar that specific
// window from merging into whatever PRE-EXISTING (possibly non-window) row
// already occupies that date key, so a coinciding window can never demote an
// earlier import's primary enlistment period, in either import order.
function windowTourItems(fileName, candidate) {
  if (!Array.isArray(candidate.additionalPeriods)) return [];
  const separationDate = _toISODateString(candidate.separationDate);
  const primaryStart = _toISODateString(candidate.entryDate);
  const primaryEnd = separationDate;
  return candidate.additionalPeriods.map((period, index) => {
    const periodStartDate = _toISODateString(period.serviceStartDate);
    const periodEndDate = _toISODateString(period.serviceEndDate);
    // The NGB-22's own rank field is only known to apply at the end of the
    // actual Active Duty stretch this document's own separation date proves
    // it was issued for - an earlier IADT window, or an AD window that isn't
    // the one ending on this document's own separation date, may have been
    // served at a different rank, so only the matching AD period gets it.
    const isTerminalADPeriod =
      !!separationDate &&
      period.component === "Active Duty" &&
      !!periodEndDate &&
      periodEndDate === separationDate;
    const rank = isTerminalADPeriod ? candidate.rank || "" : undefined;
    // D16-2 (final16 QA re-review, 2026-09-29): exact equality alone missed a
    // window whose OWN dating is a few days off its document's own primary
    // (report date vs entry date, an OCR digit miss) - too narrow to catch
    // what veteranProfile.js's pass 2 will now cross-scope-match with the
    // SAME isSameServicePeriod tolerance.
    const mayCollideWithOwnPrimary =
      !!primaryStart &&
      !!primaryEnd &&
      isSameServicePeriod(
        periodStartDate,
        periodEndDate,
        primaryStart,
        primaryEnd,
      );
    return buildItem(
      `window:${index}`,
      {
        serviceStartDate: periodStartDate,
        serviceEndDate: periodEndDate,
        branch: candidate.branch || "",
        component: period.component,
        formType: "NGB22",
        sourceDocument: fileName,
        rank,
        notes:
          "Date range from NGB-22 Box 18 remarks (no location listed on the document).",
        // N9c (final9 QA, 2026-09-25): a training/activation window, not the
        // document's own enlistment-level record - the undated primary row
        // this same document produces must never merge into one of its own
        // sub-periods (see veteranProfile.js's _hasProvenLink).
        periodScope: "window",
      },
      {
        sourceDocument: fileName,
        confidence: candidate.confidence,
        mayCollideWithOwnPrimary,
      },
    );
  });
}

/**
 * The tours a service record (DD214, NGB-22 and the like) would write. The
 * Box 18 windows come first so that when the primary Box 12a/12b row can't be
 * dated (a real gap on some NGB-22 scans), it is the LAST one written for the
 * document - by then every dated period Box 18 produced already exists, so
 * veteranProfile's proven-link ambiguity check correctly leaves an undated
 * row ambiguous instead of guessing it onto whichever period came first.
 */
export function documentTourItems(fileName, result) {
  if (result?.extractedData?.type !== "service_record") return [];
  const candidate = buildDD214ProfileUpdate(result);
  return [
    ...windowTourItems(fileName, candidate),
    primaryTourItem(fileName, result, candidate),
  ];
}

// A saved tour whose start the veteran corrected still remembers the date the
// document printed (startDateCorrection.documentDate). Reading the same
// document again is that tour again, not a new question: the veteran already
// decided what its start is.
function correctedTourOf(incoming, savedPeriods) {
  if (!incoming.start || !incoming.end) return null;
  return (
    savedPeriods.find((saved) => {
      const printed = saved.startDateCorrection?.documentDate;
      return (
        !!printed &&
        isSameCalendarDay(printed, incoming.start) &&
        isSameCalendarDay(saved.serviceEndDate, incoming.end)
      );
    }) ?? null
  );
}

// An enlistment and a training window of the same document are two tours even
// when their dates are the same (see mayCollideWithOwnPrimary), so neither is
// ever planned against the other, whichever was written first. Only a tour
// that document alone created counts (the same test the upsert uses): file
// names collide, and a tour other documents also support, or one saved before
// sources were kept, is an ordinary match.
const withoutOwnSiblings = (item, savedPeriods) => {
  const isWindow = item.periodData.periodScope === "window";
  const source = item.options.sourceDocument;
  return savedPeriods.filter(
    (saved) =>
      (saved.periodScope === "window") === isWindow ||
      !sameSourceDocument(saved, source) ||
      !_isSoleFreshSibling(saved, source),
  );
};

// The upsert looks at every saved tour, including a sibling of the opposite
// scope whose source has the same file name, so what it would touch is looked
// up among all of them.
const upsertTarget = (item, savedPeriods) =>
  findSavedPeriodAnUpsertWouldTouch(
    item.periodData,
    item.options,
    savedPeriods,
  );

// An identical tour of the same scope is preferred. A window whose only
// identical match is an enlistment (not a legacy row, which has no scope yet)
// that the same file name supports would turn that enlistment into a window,
// so the veteran is asked first.
function planIdentically(item, savedPeriods) {
  const plan = planIncomingTour(item.tour, savedPeriods);
  if (plan.kind !== "skip") return plan;
  const isWindow = item.periodData.periodScope === "window";
  const ownScope = (p) => (p.periodScope === "window") === isWindow;
  if (ownScope(plan.same)) return plan;
  const better = planIncomingTour(item.tour, savedPeriods.filter(ownScope));
  if (better.kind === "skip") return better;
  const wouldRelabel =
    isWindow &&
    !plan.same.__seededSources &&
    sameSourceDocument(plan.same, item.options.sourceDocument);
  return wouldRelabel
    ? { kind: "ask", incoming: plan.incoming, candidates: [plan.same] }
    : plan;
}

/**
 * What may be done with one tour, against the tours saved before this
 * document.
 *  - "add": nothing saved resembles it.
 *  - "skip": an identical tour is saved, so it is not added again. When the
 *    save would land on a different saved tour, it is "ask" instead.
 *  - "ask": a saved tour resembles it, or the save would merge it into a saved
 *    tour anyway even though the review's own comparison found no
 *    resemblance: the veteran chooses, so no saved tour is merged into
 *    without a choice.
 *  - "none": no date was read.
 */
export function planFormationTour(item, allSavedPeriods) {
  const savedPeriods = withoutOwnSiblings(item, allSavedPeriods);
  let plan = planIdentically(item, savedPeriods);
  if (plan.kind === "ask") {
    const alias = correctedTourOf(plan.incoming, savedPeriods);
    if (alias) plan = { kind: "skip", incoming: plan.incoming, same: alias };
  }
  if (plan.kind !== "add" && plan.kind !== "ask" && plan.kind !== "skip") {
    return plan;
  }
  const target = upsertTarget(item, allSavedPeriods);
  const known = plan.kind === "skip" ? [plan.same] : (plan.candidates ?? []);
  if (!target || known.some((saved) => saved.id === target.id)) return plan;
  return {
    kind: "ask",
    incoming: plan.incoming,
    candidates: [target, ...known],
  };
}

export function planFormationTours(items, savedPeriods) {
  return items.map((item) => ({
    ...item,
    plan: planFormationTour(item, savedPeriods),
  }));
}

/** The first reason a tour cannot be saved with these choices, or null. */
export function firstTourProblem(items, tourChoices, savedPeriods) {
  for (const item of items) {
    const plan = planFormationTour(item, savedPeriods);
    const problem = problemWithChoice(
      plan,
      tourChoices?.[item.key] ?? null,
      item.tour,
      savedPeriods,
    );
    if (problem) return problem;
  }
  return null;
}

/** The saved tours, as they are now. */
export const savedTourSnapshot = () => getServiceHistory().servicePeriods;

// A tour nothing saved resembles is written by the ingest-side upsert, which
// also keeps a document's own tours apart from each other and records which
// documents support a tour.
function addTour(item) {
  try {
    upsertServicePeriod(item.periodData, item.options);
  } catch (periodErr) {
    console.warn(
      "Service period save failed for this document (non-fatal):",
      periodErr.message,
    );
  }
}

// A tour with no date can only be written by the upsert when it lands on no
// saved tour; one that would land on a saved tour is left out, because the
// upsert's same-document merge would overwrite what the saved tour says.
function addUndatedTour(item, savedPeriods) {
  if (!upsertTarget(item, savedPeriods)) addTour(item);
}

// What an identical saved tour is told about: only what it lacks is filled in,
// a saved value is never changed, and the document is recorded as supporting
// the tour. The notice is kept for what changed or differs, so a document read
// again says nothing.
function skipSavedTour(item, plan, savedPeriods, { keepScope = false } = {}) {
  const supportData = keepScope
    ? { ...item.periodData, periodScope: undefined }
    : item.periodData;
  recordServicePeriodSupport(plan.same.id, supportData, item.options);
  const done = saveTourForPlan(
    plan,
    item.tour,
    item.periodData,
    null,
    item.options,
    savedPeriods,
  );
  const outcome = done.outcome;
  const worthSaying =
    outcome?.filled?.length > 0 ||
    outcome?.lackingNotFilled?.length > 0 ||
    outcome?.differs?.length > 0;
  const nowWindow =
    !plan.same.periodScope &&
    savedTourSnapshot().find((p) => p.id === plan.same.id)?.periodScope ===
      "window";
  const notice = worthSaying ? done.notice : null;
  if (!nowWindow) return notice;
  return [notice, BECAME_WINDOW_SENTENCE].filter(Boolean).join(" ");
}

// The saved tours this tour is identical to, as planning sees them.
const identicalSaved = (item, savedPeriods) =>
  withoutOwnSiblings(item, savedPeriods).filter(
    (saved) => planIncomingTour(item.tour, [saved]).kind === "skip",
  );

// Saved tours that look identical to this one are not all the veteran's doing.
// An "add" for it was about a tour that resembled it before an update chosen
// for another tour of the same save landed; that add is still owed, but only
// when every identical saved tour is such a tour, one this document's own
// update landed on (it says so in updatedFrom, which a later hand edit does
// not clear). Any other identical tour (saved elsewhere meanwhile, a hand edit
// that made it identical, this document's own earlier add) already is the
// tour, and is where the no-choice path records support instead.
const addIsStillOwed = (item, choice, savedPeriods) => {
  const source = item.options.sourceDocument;
  if (choice?.action !== "add") return false;
  const identical = identicalSaved(item, savedPeriods);
  return (
    identical.length > 0 &&
    identical.every((saved) => saved.updatedFrom?.includes(source))
  );
};

// An edited tour takes no support, so when the identical tour the plan found
// is one, the document is recorded on an unedited identical tour of its own
// scope instead, whatever order the saved tours are in.
function supportingTour(item, same, savedPeriods) {
  if (!same.userEdited) return same;
  const isWindow = item.periodData.periodScope === "window";
  return (
    identicalSaved(item, savedPeriods).find(
      (saved) =>
        !saved.userEdited && (saved.periodScope === "window") === isWindow,
    ) ?? same
  );
}

// A tour that is already saved as it is. A choice recorded for it (the save
// was tried before, and the tour it was about is saved now) is honoured: an
// update goes to the tour the veteran chose, and nothing is added again. When
// that tour is the saved tour the plan already matched, the update has landed
// (or has nothing to change), so only the document is recorded as supporting
// it: writing the update again would undo a detail edited since. A recorded
// "add" is honoured only when addIsStillOwed; otherwise the document is
// recorded on the tour supportingTour finds. With no choice, a tour the
// upsert would not merge into a saved one is still added beside it (a window
// with the dates of a saved enlistment).
function writeSkippedTour(item, plan, choice, savedPeriods) {
  const chosen =
    choice?.action === "update"
      ? savedPeriods.find((saved) => saved.id === choice.periodId)
      : null;
  if (chosen?.id === plan.same.id) {
    return {
      notice: skipSavedTour(item, plan, savedPeriods, { keepScope: true }),
    };
  }
  if (chosen) {
    const asked = {
      kind: "ask",
      incoming: plan.incoming,
      candidates: [chosen],
    };
    return saveTourForPlan(
      asked,
      item.tour,
      item.periodData,
      choice,
      item.options,
      savedPeriods,
    );
  }
  if (upsertTarget(item, savedPeriods)) {
    if (addIsStillOwed(item, choice, savedPeriods)) {
      const asked = {
        kind: "ask",
        incoming: plan.incoming,
        candidates: [plan.same],
      };
      return saveTourForPlan(
        asked,
        item.tour,
        item.periodData,
        choice,
        item.options,
        savedPeriods,
      );
    }
    const same = supportingTour(item, plan.same, savedPeriods);
    return { notice: skipSavedTour(item, { ...plan, same }, savedPeriods) };
  }
  addTour(item);
  return {};
}

// One tour, written as its plan allows. A tour with no choice yet comes back
// with needsChoice and is not written.
function writeTour(item, plan, choice, savedPeriods) {
  if (plan.kind === "add") {
    addTour(item);
  } else if (plan.kind === "none") {
    addUndatedTour(item, savedPeriods);
  } else if (plan.kind === "skip") {
    return writeSkippedTour(item, plan, choice, savedPeriods);
  } else {
    return saveTourForPlan(
      plan,
      item.tour,
      item.periodData,
      choice,
      item.options,
      savedPeriods,
    );
  }
  return {};
}

/**
 * Write the tours of a document. A saved tour that merely resembles a tour of
 * the document changes only through the veteran's "update" choice for that
 * tour, and a tour that resembles a saved one and has no choice is not
 * written. A tour nothing resembles is added; one already saved as it is only
 * fills what the saved tour lacks and reports what differs.
 * @param {Array<Object>} items from documentTourItems
 * @param {{tourChoices?: Object, savedPeriods?: Array<Object>}} [options]
 *   savedPeriods are the tours saved before the document's own were written
 * @returns {{notices: string[], unresolved: string[]}} what was done, and the
 *   keys of the tours left unwritten for want of a choice
 */
export function saveFormationTours(items, options = {}) {
  const { tourChoices = {}, savedPeriods = savedTourSnapshot() } = options;
  const notices = [];
  const unresolved = [];
  for (const item of items) {
    const done = writeTour(
      item,
      planFormationTour(item, savedPeriods),
      tourChoices?.[item.key] ?? null,
      savedPeriods,
    );
    if (done.needsChoice) unresolved.push(item.key);
    else if (done.notice) notices.push(done.notice);
  }
  return { notices, unresolved };
}
