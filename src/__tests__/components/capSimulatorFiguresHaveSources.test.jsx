/**
 * The C&P simulator states no wait time, outcome rate or undated dollar figure
 * (S3-3). Rating levels (10%, 30%, ...) are VASRD text and stay; legal windows
 * stay as law (filing deadlines are cited in the S3-3 report for source
 * checking). What may not appear is a statistic about how VA, the Board or the
 * court performs, or a dollar amount with no date on VA's rate table.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import CAPSimulator from "../../components/CAPSimulator.jsx";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import { getCurrentYearRates } from "../../data/vaPayRatesHistorical.js";
import {
  getCurrentSmcYear,
  getHistoricalSmcRate,
} from "../../data/vaSmcRatesHistorical.js";
import { formatRateDate } from "../../utils/rateFormat.js";
import {
  domText,
  performanceClaims,
  undatedDollarSentences,
} from "../helpers/figureScan.js";

function renderSimulator() {
  render(
    <LanguageProvider>
      <CAPSimulator onClose={vi.fn()} onSendToCalculator={vi.fn()} />
    </LanguageProvider>,
  );
}

function openGlossary() {
  renderSimulator();
  fireEvent.click(screen.getByText("Learn Terminology"));
  fireEvent.click(screen.getByRole("button", { name: /Expand All/ }));
  return domText(document.body);
}

describe("C&P simulator figures", () => {
  it("the intro screen states no performance figure and no undated dollar amount", () => {
    renderSimulator();
    const text = domText(document.body);
    expect(text).toContain("Start Simulation");
    expect(performanceClaims(text)).toEqual([]);
    expect(undatedDollarSentences(text)).toEqual([]);
  });

  it("the terminology screen states no wait time, rate or undated dollar amount", () => {
    const text = openGlossary();
    expect(text).toContain("Direct Review Docket");
    expect(performanceClaims(text)).toEqual([]);
    expect(undatedDollarSentences(text)).toEqual([]);
  });

  it("dates the SMC dollar figure with the effective date of the tables it was computed from", () => {
    const text = openGlossary();
    const pay = getCurrentYearRates();
    const smc = getHistoricalSmcRate(getCurrentSmcYear(), "S");
    const [month, day, year] = smc.effectiveDate.split("/");
    expect(`${year}-${month}-${day}`).toBe(pay.effectiveDate);
    expect(text).toContain(
      `a month (VA's rate tables effective ${formatRateDate(pay.effectiveDate)})`,
    );
  });

  it("states the CAVC deadline as 120 days from the Board's mailing, with an extension only in limited cases", () => {
    const text = openGlossary();
    expect(text).toMatch(
      /120 days from the date the Board mails its decision to file a Notice of Appeal/,
    );
    expect(text).not.toMatch(/absolute with almost no exceptions/);
    expect(text).not.toMatch(/ONLY 120 days/);
  });

  it("states the Board's evidence windows without a wait time", () => {
    const text = openGlossary();
    expect(text).toMatch(
      /new evidence with your Notice of Disagreement and within 90 days after the Board receives it/,
    );
    expect(text).toMatch(/evidence at the hearing and within 90 days after it/);
    expect(text).not.toMatch(
      /Wait time typically|Longest wait|typically under 1 year|Takes longer/,
    );
    expect(text).toMatch(
      /New evidence is allowed only on the evidence submission and hearing dockets/,
    );
  });
});
