import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider } from "../contexts/LanguageContext";
import { analyzeRetroactivePay } from "../data/vaPayRatesHistorical";
import RetroPayHunter, {
  CoverageGapNotice,
  describeCoverageGapForPrompt,
  EffectiveDateInfoNote,
} from "./RetroPayHunter";

const history = (effectiveDate, rating = 100) => [
  { effectiveDate, rating, dependents: {} },
];

describe("Retro Pay Hunter counts the month a table starts", () => {
  it("counts December 2026 at the 2027 table once December has passed", () => {
    const result = analyzeRetroactivePay(
      history("2026-11-15"),
      new Date(2027, 0, 5),
    );
    expect(result.periods).toHaveLength(1);
    expect(result.periods[0]).toMatchObject({
      month: "2026-12",
      rateYear: 2027,
      shouldHavePaid: 4080.37,
    });
    expect(result.hasCoverageGap).toBe(false);
  });

  it("pays November 2026 at the 2026 table and December 2026 at the 2027 table", () => {
    const result = analyzeRetroactivePay(
      history("2026-10-15"),
      new Date(2027, 0, 5),
    );
    expect(
      result.periods.map((p) => [p.month, p.rateYear, p.shouldHavePaid]),
    ).toEqual([
      ["2026-11", 2026, 3938.58],
      ["2026-12", 2027, 4080.37],
    ]);
  });

  it("a date typed as 2026-11-01 starts in December wherever the reader is", () => {
    const result = analyzeRetroactivePay(
      history("2026-11-01"),
      new Date(2027, 1, 5),
    );
    expect(result.periods.map((p) => p.month)).toEqual(["2026-12", "2027-01"]);
  });
});

describe("Retro Pay Hunter separates months before the first table from months after the last", () => {
  it("counts months after the newest table as not loaded yet, not as before 2018", () => {
    const result = analyzeRetroactivePay(
      history("2026-11-15"),
      new Date(2028, 1, 10),
    );
    expect(result.periods).toHaveLength(12);
    expect(result.uncoveredBefore).toBe(0);
    expect(result.uncoveredAfter).toBe(2);
    expect(result.hasCoverageGap).toBe(true);
    expect(result.latestTableEffectiveDate).toBe("2026-12-01");
  });

  it("counts months before the first table as before", () => {
    const result = analyzeRetroactivePay(
      history("2017-08-20"),
      new Date(2018, 0, 10),
    );
    expect(result.uncoveredBefore).toBe(3);
    expect(result.uncoveredAfter).toBe(0);
  });

  it("says the newest table is not loaded yet, and never says before 2018", () => {
    const analysis = analyzeRetroactivePay(
      history("2026-11-15"),
      new Date(2028, 1, 10),
    );
    render(<CoverageGapNotice analysis={analysis} />);
    expect(
      screen.getByText(/The newest VA rate table is not loaded yet/),
    ).toBeInTheDocument();
    const text = document.body.textContent;
    expect(text).toContain("December 1, 2026");
    expect(text).not.toMatch(/before/i);
    expect(text).not.toMatch(/2018/);
  });

  it("says rate tables start later when the entered date is before the first table", () => {
    const analysis = analyzeRetroactivePay(
      history("2017-08-20"),
      new Date(2018, 0, 10),
    );
    render(<CoverageGapNotice analysis={analysis} />);
    expect(screen.getByText(/Analysis window is limited/)).toBeInTheDocument();
    expect(document.body.textContent).toContain("December 1, 2017");
    expect(document.body.textContent).not.toMatch(/not loaded yet/);
  });

  it("shows no notice when every month has a table", () => {
    const analysis = analyzeRetroactivePay(
      history("2026-10-15"),
      new Date(2026, 11, 19),
    );
    const { container } = render(<CoverageGapNotice analysis={analysis} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("gives the AI prompt the same two separate notes", () => {
    const analysis = analyzeRetroactivePay(
      [
        { effectiveDate: "2017-08-20", rating: 50, dependents: {} },
        { effectiveDate: "2026-11-15", rating: 100, dependents: {} },
      ],
      new Date(2028, 1, 10),
    );
    const prompt = describeCoverageGapForPrompt(analysis);
    expect(prompt).toMatch(/3 months before December 1, 2017/);
    expect(prompt).toMatch(
      /2 months after the newest VA rate table \(effective December 1, 2026\)/,
    );
  });
});

describe("Retro Pay Hunter says which rule it applies", () => {
  it("cites 38 CFR 3.31 and names that the exceptions are not handled", () => {
    render(<EffectiveDateInfoNote />);
    const text = document.body.textContent;
    expect(text).toContain("38 CFR § 3.31");
    expect(text).toContain("§ 3.31(c)");
    expect(text).toMatch(/not handled/);
    expect(text).not.toContain("3.400");
  });
  it("says the lower-rating rule and cites VA's manual, not 'every period'", () => {
    render(<EffectiveDateInfoNote />);
    const text = document.body.textContent;
    expect(text).toContain("38 CFR § 3.105(e)");
    expect(text).toContain("M21-1, Part X, Subpart ii, 4.B.2.a");
    expect(text).not.toMatch(/every period/);
  });
});

describe("Retro Pay Hunter refuses a future effective date", () => {
  it("shows a message and adds nothing", () => {
    localStorage.clear();
    render(
      <LanguageProvider>
        <RetroPayHunter onClose={() => {}} />
      </LanguageProvider>,
    );
    const field = screen.getByLabelText(/Effective Date/);
    fireEvent.change(field, { target: { value: "2099-06-01" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/has not happened yet/);
    fireEvent.click(screen.getByRole("button", { name: /Add Rating Period/ }));
    expect(screen.queryByText(/Analyze Pay Records/)).toBeNull();
    fireEvent.change(field, { target: { value: "2020-06-01" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("calls the date the effective date on the letter, not the decision date", () => {
    localStorage.clear();
    render(
      <LanguageProvider>
        <RetroPayHunter onClose={() => {}} />
      </LanguageProvider>,
    );
    expect(document.body.textContent).not.toMatch(/decision date on your VA/);
    expect(document.body.textContent).toMatch(/not the date of the letter/);
  });
});
