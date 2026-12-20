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

function windowDates(window) {
  return window.end
    ? `${longDay(window.start)} to ${longDay(window.end)}`
    : `on or after ${longDay(window.start)}`;
}

function overlaps(window, serviceFirstDay, serviceLastDay) {
  const startsInTime = !serviceLastDay || serviceLastDay >= window.start;
  const endsInTime = !window.end || serviceFirstDay <= window.end;
  return startsInTime && endsInTime;
}

function notComparedMessage(location) {
  const dependsOn = location.datesDependOn || "your duties and exposure";
  return `VA's period for ${location.name} is ${location.windowText}. It depends on ${dependsOn}, not only on dates, so your dates were not compared. VA decides this from your records.`;
}

// A place with several periods (windows). Any overlap with one of them
// counts. Periods tied to the place itself make the dates "inside". Test
// periods are listed by VA without saying where each test was held, so an
// overlap with only those is "possible". No overlap is "unmatched": the
// dates do not match a listed activity, which is for VA to decide.
function checkAgainstWindows(location, served, firstDay, lastDay) {
  const hits = location.windows.filter((w) => overlaps(w, firstDay, lastDay));
  const placeHits = hits.filter((w) => w.kind === "place");
  if (placeHits.length > 0) {
    const named = placeHits
      .map((w) => `${w.label} (${windowDates(w)})`)
      .join("; ");
    return {
      status: "inside",
      message: `Your service dates (${served}) overlap a period VA lists for ${location.name}: ${named}. Only your service inside the listed periods counts, and VA checks the exact days in your records.`,
    };
  }
  if (hits.length > 0) {
    const named = hits.map((w) => `${w.label} (${windowDates(w)})`).join("; ");
    return {
      status: "possible",
      message: `Your service dates (${served}) overlap a test period VA lists: ${named}. VA counts onsite participation in an atmospheric nuclear test, and this tool cannot tell from dates which tests were held at ${location.name}, so VA decides this from your records.`,
    };
  }
  return {
    status: "unmatched",
    message: `Your service dates (${served}) do not match the activities VA lists for ${location.name}. VA's periods: ${location.windowText}. That does not settle your claim. Ask VA or an accredited representative, and you can still claim with medical evidence linking your condition to service.`,
  };
}

// Compares the veteran's service months with a location's window. Any
// overlap counts, because VA presumes exposure for service during the
// period. Month inputs are coarse, so the result never claims more than the
// months can show.
export function checkServiceDates(location, serviceDates) {
  const result = compareServiceDates(location, serviceDates);
  return { ...result, presumeNote: presumeNote(result.status, location) };
}

// The sentence under "Presumptive Conditions". It must agree with the
// conditions VA sets for the place, so it never says that dates alone are
// enough when VA's text also depends on duties, units, days on the grounds
// or onsite participation.
function presumeNote(status, location) {
  const dependsOn = location.datesDependOn;
  const notOnlyDates = dependsOn
    ? ` It depends on ${dependsOn}, not only on your dates.`
    : "";
  const decides = "VA decides this from your records";
  if (status === "inside") {
    return dependsOn
      ? `VA will presume these are related to your service if you also meet the rest of VA's conditions above.${notOnlyDates} No nexus letter is required if you do.`
      : "VA will presume these are related to your service - no nexus letter required!";
  }
  if (status === "possible") {
    return `VA will presume these only if you took part onsite in an atmospheric nuclear test, which the test periods above describe. ${decides}. No nexus letter is required if you did.`;
  }
  if (status === "unmatched") {
    return "These conditions are on VA's list for this place, but your dates do not match the activities VA lists above. Ask VA or an accredited representative, and you can still claim them with medical evidence linking them to service.";
  }
  if (status === "notCompared") {
    return `VA will presume these only if you meet the conditions VA lists above for ${location.name}.${notOnlyDates} Your dates were not compared, so ${decides}. No nexus letter is required if you meet them.`;
  }
  return `VA will presume these only if your service there falls inside VA's dates above.${notOnlyDates} No nexus letter is required if it does.`;
}

function compareServiceDates(location, serviceDates) {
  const start = serviceDates?.start || "";
  const end = serviceDates?.end || "";
  const window = formatWindow(location);

  if (!location.start && !location.windows && location.windowText) {
    return { status: "notCompared", message: notComparedMessage(location) };
  }

  if (!location.start && !location.windows) {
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
  const served = describeService(start, end);

  if (location.windows) {
    return checkAgainstWindows(
      location,
      served,
      serviceFirstDay,
      serviceLastDay,
    );
  }

  if (overlaps(location, serviceFirstDay, serviceLastDay)) {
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
