import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("./BilateralIssuesSummary", () => ({ default: () => null }));

import MillionDollarDashboard, {
  buildChartData,
} from "./MillionDollarDashboard";

const openAt100WithSpouseAndOneChild = async () => {
  render(<MillionDollarDashboard onClose={() => {}} onReportBug={() => {}} />);
  fireEvent.change(screen.getByLabelText("VA Rating %"), {
    target: { value: "100" },
  });
  fireEvent.change(screen.getByLabelText("# Children"), {
    target: { value: "1" },
  });
  await screen.findByText(/Chapter 35 DEA Education/, {}, { timeout: 8000 });
};

describe("Million Dollar Dashboard figures", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("shows the Chapter 35 education benefit as $1,621.00 a month for 36 months", async () => {
    await openAt100WithSpouseAndOneChild();
    await waitFor(() =>
      expect(
        screen.getByText(
          /\$1,621\.00\/mo × 36 months = \$58,356\.00 × 2 dependents/,
        ),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText(/effective October 1, 2026/)).toBeInTheDocument();
    expect(screen.getByText("$116,712.00")).toBeInTheDocument();
  });

  it("says the education rate is the full-time rate and what 45 months means", async () => {
    await openAt100WithSpouseAndOneChild();
    const card = (await screen.findByText("Chapter 35 DEA Education")).closest(
      "div.rounded-2xl",
    );
    expect(card.textContent).toMatch(/full-time rate/i);
    expect(card.textContent).toMatch(
      /36 months applies.*on or after August 1, 2018.*up to 45 months.*3511/,
    );
  });

  it("describes CHAMPVA as VA describes it, with no value and no 'no premium' claim", async () => {
    await openAt100WithSpouseAndOneChild();
    const card = (await screen.findByText("CHAMPVA Healthcare")).closest(
      "div.rounded-2xl",
    );
    expect(card).not.toBeNull();
    const text = card.textContent;
    expect(text).toContain(
      "CHAMPVA covers the spouse and dependent children of a veteran rated permanently and totally disabled (100%) from a service-connected disability, if they aren't eligible for TRICARE.",
    );
    expect(text).toContain("Anyone eligible for Medicare needs Parts A and B.");
    expect(text).toContain(
      "a yearly deductible of $50 per person, up to $100 per family, then a 25% cost share.",
    );
    expect(text).toContain("No dollar value is added here.");
    expect(text).not.toMatch(/premium|free|saving/i);
    expect(text.match(/\$\d[\d,.]*/g)).toEqual(["$50", "$100"]);
  });

  it("writes the headline total in whole dollars, with no cents", async () => {
    await openAt100WithSpouseAndOneChild();
    const headline = screen.getByRole("heading", { level: 1 });
    await waitFor(() => expect(headline.textContent).toMatch(/^\$[\d,]+$/), {
      timeout: 8000,
    });
    expect(headline.textContent).not.toContain(".");
  });
});

describe("Million Dollar Dashboard growth chart", () => {
  const calculation = (years) => ({
    yearsRemaining: years,
    propertyTaxSavings: years * 1000,
    yearlyPayments: Array.from({ length: years }, (_, k) => ({
      vaPay: 1000 * (k + 1),
    })),
  });

  it("rises to the full total at the last age, which is 40 years on at 45", () => {
    const points = buildChartData(calculation(40), 45);
    expect(points.map((p) => p.age)).toEqual([
      45, 50, 55, 60, 65, 70, 75, 80, 85,
    ]);
    expect(points.map((p) => p.value)).toEqual([
      0, 10000, 20000, 30000, 40000, 50000, 60000, 70000, 80000,
    ]);
  });

  it("ends on the final year when the years are not a multiple of 5", () => {
    const points = buildChartData(calculation(38), 47);
    expect(points.at(-1)).toEqual({ age: 85, value: 76000 });
    expect(points.at(-2).age).toBe(82);
  });

  it("gives a flat zero, not NaN, with no years left", () => {
    const points = buildChartData(
      { yearsRemaining: 0, propertyTaxSavings: 0, yearlyPayments: [] },
      90,
    );
    expect(points).toEqual([{ age: 90, value: 0 }]);
  });
});
