import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("./BilateralIssuesSummary", () => ({ default: () => null }));

import MillionDollarDashboard from "./MillionDollarDashboard";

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

  it("gives CHAMPVA no dollar value and no premium savings", async () => {
    await openAt100WithSpouseAndOneChild();
    const card = (await screen.findByText("CHAMPVA Healthcare")).closest(
      "div.rounded-2xl",
    );
    expect(card).not.toBeNull();
    expect(card.textContent).not.toMatch(/\$\d/);
    expect(card.textContent).not.toMatch(/saving/i);
    expect(card.textContent).toMatch(/no premium/i);
  });
});
