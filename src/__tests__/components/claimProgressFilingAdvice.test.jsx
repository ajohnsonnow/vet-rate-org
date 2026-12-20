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

  it("says an Intent to File holds the date for one year", () => {
    expect(text()).toMatch(/Intent to File holds that date for one year/);
  });

  it("says evidence can be added later and a VSO can help", () => {
    const t = text();
    expect(t).toMatch(/add evidence after you file/i);
    expect(t).toMatch(/VSO/);
  });
});
