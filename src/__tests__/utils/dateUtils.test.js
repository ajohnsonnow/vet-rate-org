/**
 * D-8: new Date("YYYY-MM-DD") parses at UTC midnight; toLocaleDateString()
 * then renders the previous calendar day anywhere west of UTC.
 * formatLocalDate must construct the date at LOCAL midnight instead.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  formatLocalDate,
  parseExplicitDate,
  isDesignatedCombatZone,
  subtractDuration,
} from "../../utils/dateUtils";

describe("D-8: formatLocalDate", () => {
  it("renders the same calendar day it was given, regardless of local timezone offset", () => {
    const date = formatLocalDate("2026-03-15");
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(2); // March (0-indexed)
    expect(date.getDate()).toBe(15);
  });

  it("differs from the naive new Date(dateString) parse west of UTC", () => {
    const naive = new Date("2026-03-15");
    const fixed = formatLocalDate("2026-03-15");
    // The naive parse is UTC midnight; the fixed one is local midnight.
    // They should represent different instants unless the runner's TZ is UTC.
    if (naive.getTimezoneOffset() !== 0) {
      expect(fixed.getTime()).not.toBe(naive.getTime());
    }
    expect(fixed.getDate()).toBe(15);
  });

  it("returns an invalid Date for an empty/null input rather than throwing", () => {
    expect(Number.isNaN(formatLocalDate(null).getTime())).toBe(true);
    expect(Number.isNaN(formatLocalDate("").getTime())).toBe(true);
  });

  it.each([["July 12, 2015"], ["07/12/2015"]])(
    "reads the calendar day from a saved non-ISO date (%s)",
    (value) => {
      const date = formatLocalDate(value);
      expect(date.getFullYear()).toBe(2015);
      expect(date.getMonth()).toBe(6);
      expect(date.getDate()).toBe(12);
    },
  );

  it("also handles a full ISO string derived from a date-only input (ClaimNavigator's DateCard pattern)", () => {
    const date = formatLocalDate("2026-03-15T00:00:00.000Z");
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(2);
    expect(date.getDate()).toBe(15);
  });
});

// N7 (final8 QA, 2026-09-24): both musterCallProcessor's _toISODateString
// and the VKB's _toIsoDate used to fall back to Date.parse/new Date(),
// which is lenient enough to accept non-date text like "SINAI 12" as a
// real (wrong) date. Shared by both, so this is the one place the accepted
// format list is verified.
describe("N7: parseExplicitDate only accepts explicit date formats", () => {
  it.each([
    ["SINAI 12"],
    ["SINAI 2004"],
    ["NGB FORM 2022"],
    ["GENERAL 2005"],
    ["AFGHANISTAN"],
    ["NOT A REAL DATE"],
    [""],
    [null],
    [undefined],
  ])("rejects %s instead of guessing at a date", (value) => {
    expect(parseExplicitDate(value)).toBeNull();
  });

  it.each([
    ["2004-04-12", "2004-04-12"],
    ["2004-04-12T00:00:00.000Z", "2004-04-12"],
    ["04/12/2004", "2004-04-12"],
    ["4/12/2004", "2004-04-12"],
    ["04-12-2004", "2004-04-12"],
    ["4-12-04", "2004-04-12"],
    ["20040412", "2004-04-12"],
    ["12 APR 2004", "2004-04-12"],
    ["April 12, 2004", "2004-04-12"],
    ["Apr. 12 2004", "2004-04-12"],
  ])("accepts the explicit format %s", (value, expected) => {
    expect(parseExplicitDate(value)).toBe(expected);
  });
});

// S3-12: "3/4/48" used to read as 2048. Every date this parser reads is in the
// past, so a two-digit year that would land after today means 19xx.
describe("S3-12: parseExplicitDate reads a two-digit year that would be in the future as 19xx", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Local noon on 2026-12-20, so the local calendar day is the same in any TZ.
    vi.setSystemTime(new Date(2026, 11, 20, 12, 0, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["3/4/48", "1948-03-04"],
    ["03-04-48", "1948-03-04"],
    ["12/31/99", "1999-12-31"],
    ["1/1/30", "1930-01-01"],
    ["1/1/50", "1950-01-01"],
    ["1/1/27", "1927-01-01"],
  ])("reads %s as %s", (value, expected) => {
    expect(parseExplicitDate(value)).toBe(expected);
  });

  it.each([
    ["4-12-04", "2004-04-12"],
    ["1/1/00", "2000-01-01"],
    ["3/4/25", "2025-03-04"],
    ["1/1/26", "2026-01-01"],
    ["12/19/26", "2026-12-19"],
  ])(
    "keeps %s in 20xx because it is not after today (%s)",
    (value, expected) => {
      expect(parseExplicitDate(value)).toBe(expected);
    },
  );

  it("keeps today in this century and sends tomorrow to 19xx", () => {
    expect(parseExplicitDate("12/20/26")).toBe("2026-12-20");
    expect(parseExplicitDate("12/21/26")).toBe("1926-12-21");
  });

  it("moves the boundary with the clock", () => {
    vi.setSystemTime(new Date(2031, 5, 15, 12, 0, 0));
    expect(parseExplicitDate("6/15/31")).toBe("2031-06-15");
    expect(parseExplicitDate("6/16/31")).toBe("1931-06-16");
    expect(parseExplicitDate("3/4/30")).toBe("2030-03-04");
  });

  it.each([
    ["3/4/2048", "2048-03-04"],
    ["2048-03-04", "2048-03-04"],
    ["03/04/2026", "2026-03-04"],
    ["12/21/2026", "2026-12-21"],
    ["12/21/1926", "1926-12-21"],
  ])("never changes a four-digit year (%s)", (value, expected) => {
    expect(parseExplicitDate(value)).toBe(expected);
  });

  it.each([["13/1/48"], ["2/30/48"], ["2/29/47"], ["1/1/4"], ["SINAI 48"]])(
    "still rejects %s",
    (value) => {
      expect(parseExplicitDate(value)).toBeNull();
    },
  );
});

// A rating decision's effective date can be a few months ahead (a letter that
// reduces or increases a rating from next March), so that path opts in to
// reading a two-digit year as 20xx up to N years past today.
describe("S3-12: parseExplicitDate futureYears option for effective dates", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 20, 12, 0, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["03/01/27", "2027-03-01"],
    ["12/20/28", "2028-12-20"],
    ["1/1/26", "2026-01-01"],
    ["12/21/28", "1928-12-21"],
    ["1/1/29", "1929-01-01"],
    ["3/4/48", "1948-03-04"],
    ["12/31/99", "1999-12-31"],
  ])("with futureYears 2 reads %s as %s", (value, expected) => {
    expect(parseExplicitDate(value, { futureYears: 2 })).toBe(expected);
  });

  it.each([[undefined], [{}], [{ futureYears: 0 }]])(
    "keeps the past-only rule when the option is %j",
    (options) => {
      expect(parseExplicitDate("03/01/27", options)).toBe("1927-03-01");
      expect(parseExplicitDate("3/4/48", options)).toBe("1948-03-04");
    },
  );

  it("never changes a four-digit year", () => {
    expect(parseExplicitDate("03/01/2027", { futureYears: 2 })).toBe(
      "2027-03-01",
    );
    expect(parseExplicitDate("03/01/1927", { futureYears: 2 })).toBe(
      "1927-03-01",
    );
  });
});

// N13 (final9 QA, 2026-09-25): the numeric and compact-YYYYMMDD branches
// built a "YYYY-MM-DD" string straight from whatever digits matched, with
// no check that the result is a real calendar day.
describe("N13: parseExplicitDate rejects impossible calendar dates", () => {
  it.each([
    ["13/01/2004"], // month 13
    ["02/30/2004"], // February 30
    ["20041302"], // compact, month 13
    ["20040230"], // compact, February 30 (not a leap year)
    ["99999999"], // not a date at all
    ["02/29/2005"], // 2005 is not a leap year
  ])("rejects %s instead of rolling it over to a different date", (value) => {
    expect(parseExplicitDate(value)).toBeNull();
  });

  it("accepts a real leap day", () => {
    expect(parseExplicitDate("02/29/2004")).toBe("2004-02-29");
    expect(parseExplicitDate("20040229")).toBe("2004-02-29");
  });

  it.each([["1899-12-31"], ["2101-01-01"]])(
    "rejects a year outside 1900-2100 (%s)",
    (value) => {
      expect(parseExplicitDate(value)).toBeNull();
    },
  );
});

describe("subtractDuration", () => {
  it("subtracts a calendar Y/M/D duration from an ISO date", () => {
    expect(subtractDuration("2008-01-21", 7, 5, 9)).toBe("2000-08-12");
  });

  it("borrows across a leap day", () => {
    expect(subtractDuration("2001-03-01", 1, 0, 1)).toBe("2000-02-29");
  });

  it("returns null for a non-ISO input", () => {
    expect(subtractDuration("not a date", 1, 0, 0)).toBeNull();
  });
});

// D-E (final10 QA, 2026-09-25): Date#setUTCMonth/setUTCFullYear roll an
// out-of-range day-of-month OVER into the following month instead of
// clamping to the target month's real last day - "Feb 31" silently became
// "Mar 2/3", and "Feb 29 minus 1 year" (landing on a non-leap year)
// became "Mar 1". The calendar convention is to clamp instead.
describe("D-E: subtractDuration clamps to the target month's last day instead of overflowing", () => {
  it("clamps a month-end date minus whole months to the shorter target month, not 2 days into the next one", () => {
    // March 31 minus 1 month: February 2008 (leap year) only has 29 days.
    expect(subtractDuration("2008-03-31", 0, 1, 0)).toBe("2008-02-29");
  });

  it("clamps Feb 29 minus 1 year to Feb 28 of a non-leap target year, not March 1", () => {
    expect(subtractDuration("2008-02-29", 1, 0, 0)).toBe("2007-02-28");
  });

  it("clamps across a combined years+months subtraction landing on a short month", () => {
    expect(subtractDuration("2008-05-31", 10, 3, 0)).toBe("1998-02-28");
  });

  it("is a no-op for a zero duration", () => {
    expect(subtractDuration("2008-01-21", 0, 0, 0)).toBe("2008-01-21");
  });
});

describe("N6: isDesignatedCombatZone shares one date-aware rule", () => {
  it("flags a designated location on or after its designation start date", () => {
    expect(isDesignatedCombatZone("AFGHANISTAN", "2009-07-26")).toBe(true);
    expect(isDesignatedCombatZone("IRAQ", "07/26/2009")).toBe(true);
  });

  it("does not flag a designated location before its designation start date", () => {
    expect(isDesignatedCombatZone("AFGHANISTAN", "1996-01-01")).toBe(false);
  });

  it("never flags an undated deployment or an undesignated location", () => {
    expect(isDesignatedCombatZone("AFGHANISTAN", null)).toBe(false);
    expect(isDesignatedCombatZone("GERMANY", "2009-07-26")).toBe(false);
  });
});
