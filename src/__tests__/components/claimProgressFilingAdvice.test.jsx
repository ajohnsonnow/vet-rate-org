/**
 * The Readiness Gauge must not tell a veteran to hold off filing until the
 * checklist is complete: filing sooner can protect the effective date.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import ClaimProgress from "../../components/ClaimProgress.jsx";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("ClaimProgress filing advice", () => {
  const text = () => {
    const { container } = render(
      <ClaimProgress conditionCode="9999" conditionName="Tinnitus" />,
    );
    return container.textContent.replace(/\s+/g, " ");
  };

  it("does not say to wait until the checklist reaches 100 percent", () => {
    const t = text();
    expect(t).not.toMatch(/don.t file until/i);
    expect(t).not.toMatch(/hit 100%/i);
  });

  it("says filing sooner can protect the effective date", () => {
    expect(text()).toMatch(/filing sooner can protect your effective date/i);
  });

  it("says an Intent to File holds the date for one year from the day VA receives it", () => {
    expect(text()).toMatch(
      /Intent to File holds your date for one year from the day VA receives it/,
    );
  });

  it("says VA must receive a complete claim within that year", () => {
    expect(text()).toMatch(/VA must receive a complete claim within that year/);
  });

  it("says evidence can be added later and a VSO can help", () => {
    const t = text();
    expect(t).toMatch(/add evidence after you file/i);
    expect(t).toMatch(/VSO/);
  });
});

// The box around this message is coloured with a 500 step for its border, which
// is too light for text on the box's own -50 fill. jsdom has no contrast to
// measure (tests/e2e/contrast-sweep.spec.ts does), so this pins the text step.
describe("ClaimProgress in-progress message colour", () => {
  it("sets its own dark text step over the box's border colour", () => {
    localStorage.setItem(
      "vet_rate_saved_claims",
      JSON.stringify([{ conditionName: "Tinnitus" }]),
    );
    const { getByText } = render(
      <ClaimProgress conditionCode="9999" conditionName="Tinnitus" />,
    );
    const message = getByText(/your claim needs more evidence/i);
    expect(message.parentElement.className).toMatch(/text-(red|yellow)-800/);
  });
});
