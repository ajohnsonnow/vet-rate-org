import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { getRateTableFreshness } from "../../data/vaPayRatesHistorical";
import {
  formatMoney,
  formatRateDate,
  formatWholeDollars,
} from "../../utils/rateFormat";
import RateTableNotice from "../../components/RateTableNotice";
import { LanguageProvider } from "../../contexts/LanguageContext";

const setToday = (year, monthIndex, day) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(year, monthIndex, day, 12, 0, 0));
};

afterEach(() => {
  vi.useRealTimers();
});

describe("getRateTableFreshness", () => {
  it("names the newest table and the next December 1", () => {
    const f = getRateTableFreshness(new Date(2026, 11, 19));
    expect(f.newestYear).toBe(2027);
    expect(f.newestEffectiveDate).toBe("2026-12-01");
    expect(f.nextEffectiveDate).toBe("2027-12-01");
    expect(f.newerRatesMayExist).toBe(false);
  });

  it.each([
    [2026, 11, 19, false],
    [2027, 5, 1, false],
    [2027, 10, 30, false],
    [2027, 11, 1, true],
    [2027, 11, 2, true],
    [2028, 0, 15, true],
    [2030, 6, 1, true],
  ])("on %i-%i-%i newerRatesMayExist is %s", (y, m, d, expected) => {
    expect(getRateTableFreshness(new Date(y, m, d)).newerRatesMayExist).toBe(
      expected,
    );
  });
});

describe("RateTableNotice", () => {
  it("shows nothing today, when the newest table is the one in force", () => {
    setToday(2026, 11, 19);
    const { container } = render(<RateTableNotice />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows nothing on November 30, the day before the next table starts", () => {
    setToday(2027, 10, 30);
    const { container } = render(<RateTableNotice />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows a short notice from the next December 1, the day VA's table changes", () => {
    setToday(2027, 11, 1);
    render(<RateTableNotice />);
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent(/newer VA rates may exist/i);
    expect(note).toHaveTextContent("December 1, 2026");
  });

  it("shows the notice in Spanish with the date in Spanish", () => {
    setToday(2028, 2, 10);
    localStorage.setItem("vetrate_language", "es");
    render(
      <LanguageProvider>
        <RateTableNotice />
      </LanguageProvider>,
    );
    const note = screen.getByRole("note");
    expect(note.textContent).toContain("1 de diciembre de 2026");
    expect(note.textContent).not.toMatch(/may exist/i);
    localStorage.removeItem("vetrate_language");
  });
});

describe("formatMoney", () => {
  it.each([
    [2362.3, "$2,362.30"],
    [4080.37, "$4,080.37"],
    [1621, "$1,621.00"],
    [0, "$0.00"],
    [173.4, "$173.40"],
    [1234567.891, "$1,234,567.89"],
    [-12.5, "-$12.50"],
  ])("%s -> %s", (amount, text) => {
    expect(formatMoney(amount)).toBe(text);
  });

  it("shows $0.00 for anything that is not a number", () => {
    expect(formatMoney(undefined)).toBe("$0.00");
    expect(formatMoney(null)).toBe("$0.00");
    expect(formatMoney(Number.NaN)).toBe("$0.00");
    expect(formatMoney("abc")).toBe("$0.00");
  });
});

describe("formatRateDate", () => {
  it.each([
    ["en", "December 1, 2026"],
    ["es", "1 de diciembre de 2026"],
    ["tl", "Disyembre 1, 2026"],
    ["vi", "1 tháng 12, 2026"],
    ["ko", "2026년 12월 1일"],
  ])("writes 2026-12-01 in %s", (language, text) => {
    expect(formatRateDate("2026-12-01", language)).toBe(text);
  });

  it("falls back to English for a language it does not know", () => {
    expect(formatRateDate("2026-12-01", "xx")).toBe("December 1, 2026");
  });

  it("does not move the day with the time zone", () => {
    expect(formatRateDate("2026-12-01")).toBe("December 1, 2026");
  });
});

describe("formatWholeDollars", () => {
  it.each([
    [4932541, "$4,932,541"],
    [0, "$0"],
    ["junk", "$0"],
  ])("writes %s as %s", (input, expected) => {
    expect(formatWholeDollars(input)).toBe(expected);
  });
});
