/**
 * Pay-rate single-source-of-truth guard.
 *
 * src/data/vaPayRatesHistorical.js is the ONLY place compensation tables may
 * live. Every consumer (vaCalculator, TacticalCalculator, MillionDollarDashboard,
 * TimeMachine, WhatIfSandbox, the Python LLM tool) must derive from it.
 * These tests fail if anyone re-hardcodes a rate table — the bug class that
 * shipped three different rate vintages at once.
 */
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { calculateCompensation } from "../../utils/vaCalculator";
import {
  VA_PAY_RATES_HISTORICAL,
  getCurrentYearRates,
  getHistoricalRate,
  analyzeRetroactivePay,
} from "../../data/vaPayRatesHistorical";

const CURRENT = getCurrentYearRates();

describe("vaCalculator derives its figures from the SSOT", () => {
  it.each([10, 30, 50, 70, 100])(
    "calculateCompensation(%i%%) with no dependents equals the current solo row",
    (rating) => {
      expect(calculateCompensation(rating, {}).monthlyTotal).toBe(
        CURRENT.rates.solo[rating],
      );
    },
  );
});

describe("no component re-hardcodes a solo rate table", () => {
  // Distinctive solo-rate dollar values from every year in the SSOT.
  // A `<rating>: <value>` pair in a component/util source file means someone
  // pasted a rate table again instead of importing the SSOT.
  const soloValues = Object.values(VA_PAY_RATES_HISTORICAL)
    .flatMap((year) => Object.values(year.rates.solo))
    .filter((v) => v > 0);

  const tableEntryPattern = new RegExp(
    `\\b\\d{1,3}\\s*:\\s*(${[...new Set(soloValues)]
      .map((v) => String(v).replace(".", "\\.") + "0?")
      .join("|")})\\b`,
  );

  const scanDirs = ["src/components", "src/utils", "src/features"];

  const offenders = [];
  for (const dir of scanDirs) {
    const root = path.join(process.cwd(), dir);
    if (!fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root, { recursive: true })) {
      const file = path.join(root, String(entry));
      if (!/\.(jsx?|tsx?)$/.test(file) || !fs.statSync(file).isFile()) continue;
      const source = fs.readFileSync(file, "utf-8");
      if (tableEntryPattern.test(source)) {
        offenders.push(path.relative(process.cwd(), file));
      }
    }
  }

  it("finds zero hardcoded rate-table entries outside the SSOT", () => {
    expect(offenders).toEqual([]);
  });
});

describe("Python LLM tool stays in sync with the SSOT", () => {
  it("vaCalculatorTool.py VA_COMPENSATION_RATES matches the current solo row", () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), "src/utils/vaCalculatorTool.py"),
      "utf-8",
    );
    const block = source.match(/VA_COMPENSATION_RATES = \{([\s\S]*?)\}/);
    expect(block).not.toBeNull();
    const entries = [...block[1].matchAll(/(\d{1,3}):\s{0,10}([\d.]{1,20})/g)];
    expect(entries).toHaveLength(10);
    for (const [, rating, value] of entries) {
      expect(Number(value)).toBe(CURRENT.rates.solo[Number(rating)]);
    }
    expect(source).toMatch(new RegExp(`RATES_YEAR = ${CURRENT.year}\\b`));
  });

  it("vaCalculatorTool.py SMC_S_RATE is VA's SMC-S alone less the 100% row (4,567.24 - 4,080.37 = 486.87)", () => {
    const smc = JSON.parse(
      fs.readFileSync(
        path.join(
          process.cwd(),
          "src/__tests__/fixtures/va-smc-2026-12-01.json",
        ),
        "utf-8",
      ),
    );
    const basic = smc.tables.find(
      (t) =>
        t.caption === "Basic SMC rates" &&
        t.head === "SMC-N 1/2 through SMC-S" &&
        t.rows[1][0].startsWith("Veteran alone"),
    );
    const smcS = Number(basic.rows[1].at(-1).replace(",", ""));
    expect(Math.round(smcS * 100)).toBe(456724);
    const source = fs.readFileSync(
      path.join(process.cwd(), "src/utils/vaCalculatorTool.py"),
      "utf-8",
    );
    const rate = Number(source.match(/SMC_S_RATE = ([\d.]+)/)[1]);
    expect(Math.round(rate * 100)).toBe(
      Math.round((smcS - CURRENT.rates.solo[100]) * 100),
    );
    expect(Math.round(rate * 100)).toBe(48687);
  });
});

describe("getCurrentYearRates", () => {
  it("returns a usable rate table with a known year", () => {
    const { year, rates, isLatest } = getCurrentYearRates();
    expect(VA_PAY_RATES_HISTORICAL[year]).toBeDefined();
    expect(rates.solo[100]).toBeGreaterThan(3000);
    expect(rates.child_spouse).toBeDefined();
    expect(typeof isLatest).toBe("boolean");
  });
});

describe("getHistoricalRate input clamping", () => {
  it("clamps absurd dependent counts to 20", () => {
    const sane = getHistoricalRate(CURRENT.year, 70, { childrenUnder18: 20 });
    const absurd = getHistoricalRate(CURRENT.year, 70, {
      childrenUnder18: 200,
    });
    expect(absurd.monthly).toBe(sane.monthly);
  });

  it("treats non-numeric dependent counts as zero", () => {
    const solo = getHistoricalRate(CURRENT.year, 70, {});
    const garbage = getHistoricalRate(CURRENT.year, 70, {
      childrenUnder18: "lots",
    });
    expect(garbage.monthly).toBe(solo.monthly);
  });
});

describe("analyzeRetroactivePay input validation", () => {
  it("drops entries with unparseable effective dates", () => {
    const result = analyzeRetroactivePay([
      { effectiveDate: "not-a-date", rating: 50, dependents: {} },
    ]);
    expect(result.periods).toEqual([]);
  });

  it("keeps valid entries when mixed with invalid ones", () => {
    const result = analyzeRetroactivePay([
      { effectiveDate: "garbage", rating: 50, dependents: {} },
      { effectiveDate: "2025-01-15", rating: 50, dependents: {} },
    ]);
    expect(result.periods.length).toBeGreaterThan(0);
    expect(result.periods[0].rating).toBe(50);
  });

  it("does not skip months when the effective date is the 31st", () => {
    const result = analyzeRetroactivePay([
      { effectiveDate: "2025-01-31T12:00:00", rating: 50, dependents: {} },
    ]);
    const months = result.periods.map((p) => p.month);
    expect(months).toContain("2025-02");
  });

  it("terminates for a multi-year range and covers every bounded month (S2189)", () => {
    // Regression test for the month-advance loop in analyzeRetroactivePay:
    // it must reassign currentDate every iteration (not just mutate it via
    // setMonth) so the loop is provably finite, not just finite in practice.
    const result = analyzeRetroactivePay([
      { effectiveDate: "2018-02-15", rating: 50, dependents: {} },
      { effectiveDate: "2025-01-20", rating: 30, dependents: {} },
    ]);

    // The 30% is a reduction, so it is paid from 2025-02-01 and 50% runs
    // through 2025-01: 2018-03 .. 2025-01 inclusive.
    const firstSegment = result.periods.filter((p) => p.rating === 50);
    expect(firstSegment).toHaveLength(83);
    expect(firstSegment[0].month).toBe("2018-03");
    expect(firstSegment.at(-1).month).toBe("2025-01");

    // The final entry's segment runs to "now" (open-ended) — still must
    // terminate and stay within a sane bound, not run away indefinitely.
    const finalSegment = result.periods.filter((p) => p.rating === 30);
    expect(finalSegment[0].month).toBe("2025-02");
    expect(finalSegment.length).toBeGreaterThan(0);
    expect(finalSegment.length).toBeLessThan(240);
  });
});
