/**
 * 38 CFR 3.31: payment may not be made for any period before the first day of
 * the calendar month following the month in which the award became effective.
 * Each period is paid from that day until the same day for the next entry,
 * and every month is counted once.
 */
import { describe, it, expect } from "vitest";
import { analyzeRetroactivePay } from "../../data/vaPayRatesHistorical";
import {
  calculatePaymentEffectiveDate,
  calculateBackpayMonths,
} from "../../utils/vaCalculator";

const NOW = new Date(2026, 11, 19);
const months = (history, now = NOW) =>
  analyzeRetroactivePay(history, now).periods.map((p) => p.month);
const entry = (effectiveDate, rating, dependents = {}) => ({
  effectiveDate,
  rating,
  dependents,
});

describe("Retro Pay Hunter starts payment the month after the effective date", () => {
  it("an effective date of 2026-11-15 is paid from December 2026", () => {
    expect(months([entry("2026-11-15", 100)])).toEqual(["2026-12"]);
  });

  it("an effective date on the 1st also starts the next month", () => {
    expect(months([entry("2026-11-01", 100)])).toEqual(["2026-12"]);
    expect(months([entry("2026-01-01", 50)])[0]).toBe("2026-02");
  });

  it("the last day of a month starts the next month, not the one after", () => {
    expect(months([entry("2026-10-31", 100)])).toEqual(["2026-11", "2026-12"]);
  });

  it("an effective date in the current month has nothing to pay yet", () => {
    expect(months([entry("2026-12-05", 100)])).toEqual([]);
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
      "2026-07",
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

  it("December pays from the 2027 table, the month a table starts", () => {
    const result = analyzeRetroactivePay([entry("2026-10-10", 100)], NOW);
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
    expect(result.periods.at(-1).month).toBe("2026-12");
    expect(result.periods).toHaveLength(21);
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
