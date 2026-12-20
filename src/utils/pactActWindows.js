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

function longDay(iso) {
  const [, year, month, day] = ISO_DAY.exec(iso);
  return `${MONTHS[Number(month) - 1]} ${Number(day)}, ${year}`;
}

function longMonth(yearMonth) {
  const [, year, month] = YEAR_MONTH.exec(yearMonth);
  return `${MONTHS[Number(month) - 1]} ${year}`;
}

export function formatWindow(location) {
  if (!location.start) return "Dates not compared here - see VA.gov";
  if (!location.end) return `On or after ${longDay(location.start)}`;
  return `${longDay(location.start)} to ${longDay(location.end)}`;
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

  if (!location.start) {
    return {
      status: "notCompared",
      message: `VA does not set a simple date window for ${location.name} in this tool, so your dates were not compared. VA decides this from your records.`,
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
