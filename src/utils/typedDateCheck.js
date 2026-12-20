/**
 * The check a date typed into an import review goes through, shared by My
 * Packet's paste review and the DD-214 analyzer's review. A typed date is
 * read as the calendar day it means or refused. A two-digit year is never
 * guessed into a century, and a date that cannot be true (in the future, or
 * an entry after the separation) is refused.
 */
import { hasReadValue } from "./dd214ValueSources";
import { parseExplicitDate } from "./dateUtils";

export const UNREADABLE_DATE_MESSAGE =
  "This is not a date the tool can read. Type it as month/day/year (for example 06/01/2004), or untick this row.";

export const TWO_DIGIT_YEAR_MESSAGE =
  "Please type the year with four digits (for example 06/01/2004). A two-digit year could be read as the wrong century.";

export const FUTURE_DATE_MESSAGE =
  "This date is in the future, which cannot be right for a DD-214. Check the year, or untick this row.";

const TWO_DIGIT_YEAR = /^\d{1,2}[-/]\d{1,2}[-/]\d{2}$/;

function localToday() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function readTypedDate(raw, today) {
  if (TWO_DIGIT_YEAR.test(String(raw).trim())) {
    return { problem: TWO_DIGIT_YEAR_MESSAGE };
  }
  const date = parseExplicitDate(raw);
  if (!date) return { problem: UNREADABLE_DATE_MESSAGE };
  if (date > today) return { problem: FUTURE_DATE_MESSAGE };
  return { date };
}

/**
 * Reads the date rows named in `rows` (each is a key in `fields`; the first
 * is the entry date and the second the separation date, by default the
 * paste review's names). A date typed into the review is saved as the
 * calendar day it means, in the same form the document import uses, or
 * refused. Rows that are not ticked (no read value) are not checked.
 * @param {Object} fields ticked values keyed by row
 * @param {string[]} rows [entry, separation, ...others]
 * @returns {{values: Object, problems: Object<string,string>}}
 */
export function checkTypedDates(fields, rows) {
  const [entryKey, separationKey] = rows;
  const values = { ...fields };
  const problems = {};
  const today = localToday();
  for (const key of rows) {
    if (!hasReadValue(fields[key])) continue;
    const { date, problem } = readTypedDate(fields[key], today);
    if (date) values[key] = date;
    else problems[key] = problem;
  }
  if (
    !problems[entryKey] &&
    !problems[separationKey] &&
    values[entryKey] &&
    values[separationKey] &&
    values[entryKey] > values[separationKey]
  ) {
    problems[entryKey] =
      "The entry date is after the separation date. Check both dates.";
    problems[separationKey] =
      "The separation date is before the entry date. Check both dates.";
  }
  return { values, problems };
}
