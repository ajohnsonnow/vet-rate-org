/**
 * Every tool that shows a monthly payment gets it from one table and one
 * function. This test builds the expected payment from VA's own rows (the
 * fixture parsed from VA's pages) with its own small implementation of VA's
 * rules, then checks each entry point against it, for every rating, year and
 * mix of dependents.
 */
import { describe, it, expect } from "vitest";
import fixture from "../fixtures/va-rates-2018-2027.json";
import {
  VA_PAY_RATES_HISTORICAL,
  getHistoricalRate,
  getRateForMonth,
  getCurrentYearRates,
  analyzeRetroactivePay,
} from "../../data/vaPayRatesHistorical";
import { calculateCompensation } from "../../utils/vaCalculator";
import { calculateMonthlyCompensation } from "../../utils/ratingCalculator";

const YEARS = Object.keys(fixture).map(Number);
const RATINGS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

const cents = (amount) => Math.round(amount * 100);

// VA's rules: pick the row for spouse, one child under 18 and parents, then add
// each further child under 18, every school child and the spouse A&A amount.
function expectedCents(year, rating, d) {
  const rates = fixture[year].rates;
  if (rating < 30) return cents(rates.solo[rating]);
  const parts = [
    d.married ? "spouse" : null,
    d.under18 >= 1 ? "child" : null,
    d.parents > 0 ? `parents${d.parents}` : null,
  ].filter(Boolean);
  const order = ["child", "spouse", "parents1", "parents2"];
  const key = parts.length
    ? [...parts].sort((a, b) => order.indexOf(a) - order.indexOf(b)).join("_")
    : "solo";
  let total = cents(rates[key][rating]);
  if (d.married && d.aa) total += cents(rates.spouseAidAttendance[rating]);
  total +=
    Math.max(d.under18 - 1, 0) * cents(rates.additionalChildUnder18[rating]);
  total += d.school * cents(rates.additionalChildSchool[rating]);
  return total;
}

const MIXES = [];
for (const married of [false, true]) {
  for (const under18 of [0, 1, 2, 3]) {
    for (const school of [0, 1, 2]) {
      for (const parents of [0, 1, 2]) {
        for (const aa of [false, true]) {
          MIXES.push({ married, under18, school, parents, aa });
        }
      }
    }
  }
}

const asArgs = (d) => ({
  married: d.married,
  childrenUnder18: d.under18,
  childrenSchool: d.school,
  dependentParents: d.parents,
  spouseAidAttendance: d.aa,
});

describe("one table, one function", () => {
  it("has a table for every year in VA's pages", () => {
    expect(Object.keys(VA_PAY_RATES_HISTORICAL).map(Number)).toEqual(YEARS);
  });

  it("getHistoricalRate matches VA's rows for every year, rating and mix of dependents", () => {
    const wrong = [];
    for (const year of YEARS) {
      for (const rating of RATINGS) {
        for (const mix of MIXES) {
          const got = cents(
            getHistoricalRate(year, rating, asArgs(mix)).monthly,
          );
          const want = expectedCents(year, rating, mix);
          if (got !== want) {
            wrong.push(
              `${year} ${rating}% ${JSON.stringify(mix)}: ${got} != ${want}`,
            );
          }
        }
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it("calculateCompensation (Tactical Calculator, Dashboard, risk) gives the same cents", () => {
    const wrong = [];
    for (const year of YEARS) {
      for (const rating of RATINGS) {
        for (const mix of MIXES) {
          const got = cents(
            calculateCompensation(rating, asArgs(mix), year).monthlyTotal,
          );
          if (got !== expectedCents(year, rating, mix)) {
            wrong.push(`${year} ${rating}% ${JSON.stringify(mix)}`);
          }
        }
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it("Time Machine's per-month rate gives the same cents for the month a table starts", () => {
    const wrong = [];
    for (const year of YEARS) {
      for (const rating of RATINGS) {
        for (const mix of MIXES.filter((_, i) => i % 7 === 0)) {
          const got = cents(
            getRateForMonth(year - 1, 11, rating, asArgs(mix)).monthly,
          );
          if (got !== expectedCents(year, rating, mix)) {
            wrong.push(`${year} ${rating}% ${JSON.stringify(mix)}`);
          }
        }
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });
});

describe("one table, one function: month-by-month and current-table callers", () => {
  it("Retro Pay Hunter pays the same cents for each month of a table", () => {
    const wrong = [];
    for (const year of YEARS.slice(1)) {
      for (const rating of [30, 70, 100]) {
        for (const mix of MIXES.filter((_, i) => i % 11 === 0)) {
          const result = analyzeRetroactivePay(
            [
              {
                effectiveDate: `${year - 1}-12-01`,
                rating,
                dependents: asArgs(mix),
              },
            ],
            new Date(year - 1, 11, 20),
          );
          const got = result.periods.map((p) => cents(p.shouldHavePaid));
          if (got.length !== 1 || got[0] !== expectedCents(year, rating, mix)) {
            wrong.push(`${year} ${rating}% ${JSON.stringify(mix)}`);
          }
        }
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it("What-If, the rating calculator and the risk estimate read the current table", () => {
    const { year, rates } = getCurrentYearRates();
    for (const rating of RATINGS) {
      expect(rates.solo[rating]).toBe(fixture[year].rates.solo[rating]);
      expect(calculateMonthlyCompensation(rating)).toBe(
        fixture[year].rates.solo[rating],
      );
      expect(
        cents(
          calculateMonthlyCompensation(rating, {
            hasSpouse: true,
            children: 1,
          }),
        ),
      ).toBe(
        expectedCents(year, rating, {
          married: true,
          under18: 1,
          school: 0,
          parents: 0,
          aa: false,
        }),
      );
    }
  });
});

describe("the figures VA prints today", () => {
  it("100% alone is $4,080.37", () => {
    expect(
      getCurrentYearRates(new Date(2026, 11, 19)).rates.solo[100],
    ).toBeCloseTo(4080.37, 2);
    expect(getCurrentYearRates(new Date(2026, 11, 19)).year).toBe(2027);
  });

  it("100% with a spouse and one child is $4,474.47", () => {
    expect(
      getHistoricalRate(2027, 100, { married: true, childrenUnder18: 1 })
        .monthly,
    ).toBeCloseTo(4474.47, 2);
  });

  it("November 2026 is still paid from the 2026 table", () => {
    expect(getCurrentYearRates(new Date(2026, 10, 30)).year).toBe(2026);
    expect(getRateForMonth(2026, 10, 100).monthly).toBeCloseTo(3938.58, 2);
    expect(getRateForMonth(2026, 11, 100).monthly).toBeCloseTo(4080.37, 2);
  });

  it("a veteran under 30% gets no dependents' amounts", () => {
    expect(
      getHistoricalRate(2027, 20, {
        married: true,
        childrenUnder18: 3,
        dependentParents: 2,
      }).monthly,
    ).toBe(369.5);
  });
});
