/**
 * Saving a service period the veteran reviewed and confirmed (the DD-214
 * analyzer's import and My Packet's paste review). An import's own merge
 * never moves a saved end date, so a corrected end date is applied here,
 * and a different start date, which the merge treats as a separate period,
 * is reported instead of passing as a silent success.
 */
import {
  getServiceHistory,
  setServicePeriodEndDate,
  upsertServicePeriod,
} from "./veteranProfile";

const MONTH_NAMES = [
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

function longDate(iso) {
  const [year, month, day] = iso.split("-");
  return `${MONTH_NAMES[Number(month) - 1]} ${Number(day)}, ${year}`;
}

function describeMerge(periodData, id, before) {
  const period = getServiceHistory().servicePeriods.find((p) => p.id === id);
  if (!period || before.length === 0) return null;
  const known = before.find((p) => p.id === id);
  const typed = periodData.serviceEndDate;
  if (!known) {
    const start = periodData.serviceStartDate || period.serviceStartDate;
    const end = typed ? longDate(typed) : "no end date";
    return `A new service period was added (${start ? longDate(start) : "no start date"} to ${end}) because its dates differ from the one already saved. If this was meant to replace the saved one, remove the old one in the Service tab.`;
  }
  if (!typed || typed === known.serviceEndDate) return null;
  const was = known.serviceEndDate ? longDate(known.serviceEndDate) : "blank";
  if (known.userEdited) {
    return `The saved service period is one you edited yourself, so its end date (${was}) was not changed. Edit it in the Service tab if ${longDate(typed)} is right.`;
  }
  if (!setServicePeriodEndDate(id, typed)) return null;
  return `The saved service period's end date was changed from ${was} to ${longDate(typed)}.`;
}

/**
 * @returns {{id: string|null, notice: string|null}} The period id upsert
 *   returned, and a plain sentence when a saved period's end date changed
 *   or a new period was added next to an existing one.
 */
export function upsertConfirmedServicePeriod(periodData, options) {
  const before = getServiceHistory().servicePeriods;
  const id = upsertServicePeriod(periodData, options);
  if (!id) return { id: null, notice: null };
  return { id, notice: describeMerge(periodData, id, before) };
}
