/**
 * 38 CFR 3.31: payment may not be made for any period before the first day of
 * the calendar month following the month in which the award became effective.
 * Each period is paid from that day until the same day for the next entry,
 * and every month is counted once. VA pays a month at the start of the next
 * one, so the current month is never counted. A reduction under 38 CFR
 * 3.105(e) is paid at the lower rate from the 1st of a month: the date itself
 * when typed as the 1st, otherwise the 1st of the next month.
 *
 * Expected values are worked by hand from VA's tables: the table named 2026
 * (December 1, 2025) pays 70% alone 1,808.45, 40% alone 795.84 and 100% alone
 * 3,938.58; the table named 2027 (December 1, 2026) pays 100% alone 4,080.37.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import {
  analyzeRetroactivePay,
  effectiveDateProblem,
} from "../../data/vaPayRatesHistorical";
import {
  calculatePaymentEffectiveDate,
  calculateBackpayMonths,
} from "../../utils/vaCalculator";
import { _computeCountdown } from "../../components/TimeMachine";

const NOW = new Date(2026, 11, 19);
const NEXT_MONTH = new Date(2027, 0, 5);
const months = (history, now = NOW) =>
  analyzeRetroactivePay(history, now).periods.map((p) => p.month);
const cents = (history, now = NOW) =>
  analyzeRetroactivePay(history, now).periods.reduce(
    (sum, p) => sum + Math.round(p.shouldHavePaid * 100),
    0,
  );
const entry = (effectiveDate, rating, dependents = {}) => ({
  effectiveDate,
  rating,
  dependents,
});

describe("Retro Pay Hunter starts payment the month after the effective date", () => {
  it("an effective date of 2026-10-15 is paid from November 2026", () => {
    expect(months([entry("2026-10-15", 100)])).toEqual(["2026-11"]);
  });

  it("an effective date on the 1st also starts the next month", () => {
    expect(months([entry("2026-10-01", 100)])).toEqual(["2026-11"]);
    const list = months([entry("2026-01-01", 50)]);
    expect(list[0]).toBe("2026-02");
    expect(list).toHaveLength(10);
  });

  it("the last day of a month starts the next month, not the one after", () => {
    expect(months([entry("2026-09-30", 100)])).toEqual(["2026-10", "2026-11"]);
  });

  it("an effective date in this month or last month has nothing to pay yet", () => {
    expect(months([entry("2026-12-05", 100)])).toEqual([]);
    expect(months([entry("2026-11-15", 100)])).toEqual([]);
  });

  it("a mid-month change pays each month once, at the rating of that month", () => {
    const result = analyzeRetroactivePay(
      [entry("2026-01-10", 50), entry("2026-04-20", 70)],
      new Date(2026, 6, 5),
    );
    const byMonth = Object.fromEntries(
      result.periods.map((p) => [p.month, p.rating]),
    );
    expect(result.periods.map((p) => p.month)).toEqual([
      "2026-02",
      "2026-03",
      "2026-04",
      "2026-05",
      "2026-06",
    ]);
    expect(byMonth["2026-04"]).toBe(50);
    expect(byMonth["2026-05"]).toBe(70);
  });

  it("two entries in the same month leave the earlier one no months", () => {
    expect(
      months([entry("2026-03-03", 30), entry("2026-03-20", 70)], NOW).slice(
        0,
        2,
      ),
    ).toEqual(["2026-04", "2026-05"]);
    const ratings = new Set(
      analyzeRetroactivePay(
        [entry("2026-03-03", 30), entry("2026-03-20", 70)],
        NOW,
      ).periods.map((p) => p.rating),
    );
    expect([...ratings]).toEqual([70]);
  });

  it("entries given out of order give the same months", () => {
    const a = [entry("2025-03-15", 30), entry("2025-09-20", 70)];
    expect(months([...a].reverse())).toEqual(months(a));
  });

  it("never lists a month twice", () => {
    const list = months([
      entry("2025-03-15", 30, { married: true }),
      entry("2025-09-20", 70, { married: true }),
      entry("2026-02-28", 100),
    ]);
    expect(list).toHaveLength(new Set(list).size);
  });
});

describe("Retro Pay Hunter table switch and a worked example", () => {
  it("December pays from the 2027 table, once December has passed", () => {
    const result = analyzeRetroactivePay(
      [entry("2026-10-10", 100)],
      NEXT_MONTH,
    );
    expect(
      result.periods.map((p) => [p.month, p.rateYear, p.shouldHavePaid]),
    ).toEqual([
      ["2026-11", 2026, 3938.58],
      ["2026-12", 2027, 4080.37],
    ]);
  });

  it("worked example: one entry, 70% alone, effective 2025-03-15", () => {
    const result = analyzeRetroactivePay([entry("2025-03-15", 70)], NOW);
    expect(result.periods[0].month).toBe("2025-04");
    expect(result.periods.at(-1).month).toBe("2026-11");
    expect(result.periods).toHaveLength(20);
  });
});

describe("a future effective date is refused", () => {
  it("2027-06-01 on 2026-12-19 gets a message and no months", () => {
    expect(effectiveDateProblem("2027-06-01", NOW)).toMatch(
      /has not happened yet/,
    );
    expect(months([entry("2027-06-01", 100)])).toEqual([]);
  });

  it("today and earlier dates are accepted, and so is an empty field", () => {
    expect(effectiveDateProblem("2026-12-19", NOW)).toBeNull();
    expect(effectiveDateProblem("2026-12-20", NOW)).not.toBeNull();
    expect(effectiveDateProblem("2025-03-15", NOW)).toBeNull();
    expect(effectiveDateProblem("", NOW)).toBeNull();
  });

  it("says plainly when the text is not a date", () => {
    expect(effectiveDateProblem("garbage", NOW)).toMatch(/not a date/);
  });
});

describe("a day that is not on the calendar is refused, not moved to another day", () => {
  it.each([
    ["2025-02-30", "February has no 30th"],
    ["2025-02-29", "2025 is not a leap year"],
    ["2025-04-31", "April has 30 days"],
    ["2025-13-01", "there is no month 13"],
    ["2025-00-10", "there is no month 0"],
    ["2025-02-30T00:00:00", "a timestamp carries the same calendar"],
    ["Feb 30, 2025", "prose dates are held to the calendar too"],
  ])("%s gets the not-a-date message (%s)", (value) => {
    expect(effectiveDateProblem(value, NOW)).toMatch(/not a date/);
    expect(months([entry(value, 100)])).toEqual([]);
  });

  it("a real leap day is still accepted", () => {
    expect(effectiveDateProblem("2024-02-29", NOW)).toBeNull();
    expect(months([entry("2024-02-29", 100)])[0]).toBe("2024-03");
  });

  it("a two-digit year is read as a past date, never as 2048", () => {
    expect(effectiveDateProblem("3/4/48", NOW)).toBeNull();
    expect(effectiveDateProblem("3/4/2048", NOW)).toMatch(
      /has not happened yet/,
    );
  });

  it.each(["12/25/26", "1/5/27", "03/01/28"])(
    "a two-digit year within two years ahead is read as 20xx: %s has not happened yet",
    (value) => {
      expect(effectiveDateProblem(value, NOW)).toMatch(/has not happened yet/);
      expect(months([entry(value, 100)])).toEqual([]);
    },
  );

  it("a two-digit year that is today or earlier is accepted as 20xx", () => {
    expect(effectiveDateProblem("12/19/26", NOW)).toBeNull();
    expect(months([entry("3/4/26", 100)])[0]).toBe("2026-04");
  });

  it("a two-digit year is judged against the date given, not the real clock", () => {
    const later = new Date(2040, 0, 1);
    expect(effectiveDateProblem("1/5/41", later)).toMatch(
      /has not happened yet/,
    );
    expect(effectiveDateProblem("1/5/41", NOW)).toBeNull();
    expect(months([entry("1/5/41", 100)], later)).toEqual([]);
  });
});

describe("the current month is not counted", () => {
  it("70% alone paid in full shows no missed payment on 2026-12-19", () => {
    const result = analyzeRetroactivePay(
      [{ ...entry("2025-12-20", 70), actualMonthlyReceived: 1808.45 }],
      NOW,
    );
    expect(result.periods).toHaveLength(11);
    expect(result.periods[0].month).toBe("2026-01");
    expect(result.periods.at(-1).month).toBe("2026-11");
    const delta = result.summary.reduce((sum, y) => sum + y.totalDelta, 0);
    expect(Math.round(delta * 100)).toBe(0);
    expect(cents([entry("2025-12-20", 70)])).toBe(11 * 180845);
  });

  it("counts December on 2027-01-05, when it has been paid", () => {
    expect(months([entry("2026-10-15", 100)], NEXT_MONTH)).toEqual([
      "2026-11",
      "2026-12",
    ]);
  });

  it("an effective date in the future counts no months", () => {
    expect(months([entry("2027-06-01", 100)])).toEqual([]);
    expect(
      months([entry("2026-01-15", 70), entry("2027-06-01", 100)]).at(-1),
    ).toBe("2026-11");
  });

  describe("the Retro and Time Machine tools agree", () => {
    afterEach(() => vi.useRealTimers());

    it("100% alone, effective 2026-06-15: five months, 19,692.90 (5 x 3,938.58)", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 11, 19, 12, 0, 0));
      const retro = analyzeRetroactivePay(
        [entry("2026-06-15", 100)],
        new Date(),
      );
      const timeMachine = _computeCountdown("2026-06-15", 100);
      expect(retro.periods).toHaveLength(5);
      expect(timeMachine.monthsSinceITF).toBe(5);
      expect(Math.round(timeMachine.potentialBackpay * 100)).toBe(1969290);
      expect(cents([entry("2026-06-15", 100)], new Date())).toBe(1969290);
    });
  });
});

describe("a lower rating is paid from the 1st of a month, not under 3.31", () => {
  const history = (decreaseDate) => [
    entry("2026-01-15", 70),
    entry(decreaseDate, 40),
  ];

  it("70% from 2026-01-15, then 40% from 2026-06-01: June is paid at 40%", () => {
    const result = analyzeRetroactivePay(history("2026-06-01"), NOW);
    const byMonth = Object.fromEntries(
      result.periods.map((p) => [p.month, p.rating]),
    );
    expect(byMonth["2026-05"]).toBe(70);
    expect(byMonth["2026-06"]).toBe(40);
    expect(result.periods).toHaveLength(10);
    expect(cents(history("2026-06-01"))).toBe(4 * 180845 + 6 * 79584);
    expect(cents(history("2026-06-01"))).toBe(1200884);
  });

  it("a decrease dated mid-month takes effect at the end of that month", () => {
    const result = analyzeRetroactivePay(history("2026-06-15"), NOW);
    const byMonth = Object.fromEntries(
      result.periods.map((p) => [p.month, p.rating]),
    );
    expect(byMonth["2026-06"]).toBe(70);
    expect(byMonth["2026-07"]).toBe(40);
    expect(cents(history("2026-06-15"))).toBe(5 * 180845 + 5 * 79584);
    expect(cents(history("2026-06-15"))).toBe(1302145);
  });

  it("a decrease dated the last day of a month is paid from the next month", () => {
    const byMonth = Object.fromEntries(
      analyzeRetroactivePay(history("2026-05-31"), NOW).periods.map((p) => [
        p.month,
        p.rating,
      ]),
    );
    expect(byMonth["2026-05"]).toBe(70);
    expect(byMonth["2026-06"]).toBe(40);
  });

  it("an increase after a decrease still starts the month after its date", () => {
    const byMonth = Object.fromEntries(
      analyzeRetroactivePay(
        [...history("2026-06-01"), entry("2026-09-01", 70)],
        NOW,
      ).periods.map((p) => [p.month, p.rating]),
    );
    expect(byMonth["2026-08"]).toBe(40);
    expect(byMonth["2026-09"]).toBe(40);
    expect(byMonth["2026-10"]).toBe(70);
  });

  it("the same rating again is not a decrease", () => {
    expect(
      months([entry("2026-01-15", 70), entry("2026-06-01", 70)]),
    ).toHaveLength(10);
  });
});

describe("calculatePaymentEffectiveDate", () => {
  const iso = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  it.each([
    ["2025-12-03", "2026-01-01"],
    ["2025-12-01", "2026-01-01"],
    ["2025-12-31", "2026-01-01"],
    ["2026-01-31", "2026-02-01"],
    ["2024-01-31", "2024-02-01"],
    ["2026-05-31", "2026-06-01"],
  ])("a date typed as %s starts payment on %s", (typed, expected) => {
    expect(iso(calculatePaymentEffectiveDate(typed))).toBe(expected);
  });

  it("a Date for Jan 31 starts payment on Feb 1, not Mar 1", () => {
    expect(
      iso(calculatePaymentEffectiveDate(new Date(2026, 0, 31, 12, 0, 0))),
    ).toBe("2026-02-01");
  });

  it("calculateBackpayMonths counts from that start", () => {
    expect(
      calculateBackpayMonths("2026-01-31", new Date(2026, 5, 10)).totalMonths,
    ).toBe(4);
  });
});
