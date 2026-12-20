import { describe, it, expect, afterEach, vi } from "vitest";
import { VA_PAY_RATES_HISTORICAL } from "../data/vaPayRatesHistorical";

vi.mock("./BilateralIssuesSummary", () => ({ default: () => null }));

import { _computeCountdown } from "./TimeMachine";

const solo70 = (year) => VA_PAY_RATES_HISTORICAL[year].rates.solo[70];

afterEach(() => {
  vi.useRealTimers();
});

describe("Time Machine pays each past month at the table in force that month", () => {
  it("adds November 2026 at the 2026 table and the months after at the 2027 table", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 2, 10, 12, 0, 0));

    const countdown = _computeCountdown("2026-10-15", 70);

    expect(countdown.monthsSinceITF).toBe(4);
    const expected = Math.round((solo70(2026) + 3 * solo70(2027)) * 100) / 100;
    expect(countdown.potentialBackpay).toBe(expected);
    expect(countdown.potentialBackpay).not.toBe(
      Math.round(4 * solo70(2027) * 100) / 100,
    );
    expect(countdown.monthlyRate).toBe(solo70(2027));
  });

  it("counts the months still at risk at the rate of the month they fall in", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 2, 10, 12, 0, 0));

    const countdown = _computeCountdown("2026-10-15", 70);

    expect(countdown.atRiskBackpay).toBe(
      Math.round(7 * solo70(2027) * 100) / 100,
    );
  });

  it("uses the 2026 table for every month before December 2026", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0, 0));

    const countdown = _computeCountdown("2026-06-10", 70);

    expect(countdown.monthsSinceITF).toBe(4);
    expect(countdown.potentialBackpay).toBe(
      Math.round(4 * solo70(2026) * 100) / 100,
    );
    expect(countdown.monthlyRate).toBe(solo70(2026));
  });

  it("pays the 2027 table from December 2026, the day the table starts", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 19, 12, 0, 0));

    const countdown = _computeCountdown("2026-09-20", 100);

    expect(countdown.monthlyRate).toBeCloseTo(4080.37, 2);
  });
});
