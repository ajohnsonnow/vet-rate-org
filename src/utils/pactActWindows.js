import pactActData from "../data/pactActData.json";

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
const YEAR_MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function getExposureLocations(exposureKey) {
  return pactActData.exposureCategories[exposureKey].serviceRequirements
    .locations;
}

export function getExposureStatute(exposureKey) {
  return pactActData.exposureCategories[exposureKey].statute;
}

export function getMinimumService(exposureKey) {
  return pactActData.exposureCategories[exposureKey].serviceRequirements
    .minimumService;
}

export function getOtherConditionsNote(exposureKey) {
  return (
    pactActData.exposureCategories[exposureKey].otherConditionsNote || null
  );
}

// The one list of presumptive conditions for an exposure, in the shape the
// Navigator shows. Only the conditions the PACT Act of 2022 itself added are
// marked pactAdded; other additions keep their own source in addedBy.
export function getExposureConditions(exposureKey) {
  return pactActData.presumptiveConditions[exposureKey].map((entry) => ({
    name: entry.condition,
    presumptive: true,
    pactAdded: entry.addedBy === "PACT Act",
    addedBy: entry.addedBy,
    ...(entry.note ? { notes: entry.note } : {}),
    ...(entry.windowKey ? { windowKey: entry.windowKey } : {}),
  }));
}

// True only when pactActData.json credits the 2022 PACT Act with adding a
// condition that uses this diagnostic code on one of its exposure lists.
export function isAddedByPactAct(diagnosticCode) {
  const info = pactActData.diagnosticCodePactMapping[diagnosticCode];
  if (!info) return false;
  return info.exposures.some((key) =>
    pactActData.presumptiveConditions[key].some(
      (entry) =>
        entry.addedBy === "PACT Act" &&
        entry.diagnosticCodes.includes(diagnosticCode),
    ),
  );
}

function longDay(iso) {
  const [, year, month, day] = ISO_DAY.exec(iso);
  return `${MONTHS[Number(month) - 1]} ${Number(day)}, ${year}`;
}

function longMonth(yearMonth) {
  const [, year, month] = YEAR_MONTH.exec(yearMonth);
  return `${MONTHS[Number(month) - 1]} ${year}`;
}

export function formatWindow(location) {
  if (!location.start) {
    return location.windowText || "Dates not compared here - see VA.gov";
  }
  if (!location.end) return `On or after ${longDay(location.start)}`;
  return `${longDay(location.start)} to ${longDay(location.end)}`;
}

// A few conditions have their own dates at a place: a location can carry
// e.g. `infectiousDisease: { start, end }`, or `infectiousDisease: null` when
// the place is not on that condition's list. Returns the location to compare
// with, or null when the condition does not apply there.
export function windowForCondition(location, windowKey) {
  if (!windowKey || !(windowKey in location)) return location;
  const override = location[windowKey];
  if (override === null) return null;
  return { ...location, start: override.start, end: override.end ?? null };
}

function lastDayOfMonth(yearMonth) {
  const [, year, month] = YEAR_MONTH.exec(yearMonth);
  const day = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
  return `${yearMonth}-${String(day).padStart(2, "0")}`;
}

function describeService(start, end) {
  return end
    ? `${longMonth(start)} to ${longMonth(end)}`
    : `${longMonth(start)} to the present`;
}

// Compares the veteran's service months with a location's window. Any
// overlap counts, because VA presumes exposure for service during the
// period. Month inputs are coarse, so the result never claims more than the
// months can show.
export function checkServiceDates(location, serviceDates) {
  const start = serviceDates?.start || "";
  const end = serviceDates?.end || "";
  const window = formatWindow(location);

  if (!location.start && location.windowText) {
    return {
      status: "notCompared",
      message: `VA's period for ${location.name} is ${location.windowText}. It depends on the unit you served in, not only on dates, so your dates were not compared. VA decides this from your records.`,
    };
  }

  if (!location.start) {
    return {
      status: "notCompared",
      message: `VA does not set a simple date window for ${location.name} in this tool, so your dates were not compared. VA decides this from your records.`,
    };
  }

  if (!start && YEAR_MONTH.test(end)) {
    return {
      status: "missing",
      message: `You entered only a To date. Enter a From date too so your dates can be checked. VA's dates for ${location.name} are ${window}. These conditions are presumptive only if your service there falls inside those dates.`,
    };
  }

  if (!YEAR_MONTH.test(start) || (end && !YEAR_MONTH.test(end))) {
    return {
      status: "missing",
      message: `You did not enter service dates, so they were not checked. VA's dates for ${location.name} are ${window}. These conditions are presumptive only if your service there falls inside those dates.`,
    };
  }

  if (end && end < start) {
    return {
      status: "invalid",
      message: `Your From date is after your To date, so your dates were not checked. VA's dates for ${location.name} are ${window}.`,
    };
  }

  const serviceFirstDay = `${start}-01`;
  const serviceLastDay = end ? lastDayOfMonth(end) : null;
  const startsInTime = !serviceLastDay || serviceLastDay >= location.start;
  const endsInTime = !location.end || serviceFirstDay <= location.end;
  const served = describeService(start, end);

  if (startsInTime && endsInTime) {
    return {
      status: "inside",
      message: `Your service dates (${served}) overlap VA's dates for ${location.name}: ${window}. Only your service inside those dates counts, and VA checks the exact days in your records.`,
    };
  }

  return {
    status: "outside",
    message: `Your service dates (${served}) are outside VA's dates for ${location.name}: ${window}. The conditions below are not presumptive for those dates, but you can still claim them with medical evidence linking them to service.`,
  };
}
