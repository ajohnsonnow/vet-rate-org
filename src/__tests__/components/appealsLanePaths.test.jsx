/**
 * The Appeals Lane Advisor shows no recommendation until every question on
 * the veteran's path is answered, including how long ago the decision was,
 * and never recommends a Higher-Level Review or a Board appeal after the
 * 1-year window (38 CFR 3.2500(a)).
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import AppealsLaneAdvisor from "../../components/AppealsLaneAdvisor.jsx";
import { domText } from "../helpers/figureScan.js";

vi.mock("../../utils/veteranKnowledgeBase.js", () => ({
  loadVKB: () => Promise.resolve({ vaClaimsHistory: { claims: [] } }),
}));

beforeEach(() => {
  localStorage.clear();
  cleanup();
});

const click = (name) => fireEvent.click(screen.getByRole("button", { name }));

const NO_NEW_EVIDENCE = "✗ No new evidence yet";
const NEW_EVIDENCE = "✓ Yes, I have new evidence";
const EVIDENCE_TYPE = /Records but no nexus letter/;
const UNDER = "Under 1 year";
const OVER = "Over 1 year";

const recommendationShown = () =>
  /confidence recommendation/.test(document.body.textContent);

const ONE_YEAR_HLR =
  /You must ask for a Higher-Level Review within 1 year of the decision notice/;

function run(...clicks) {
  render(<AppealsLaneAdvisor onClose={() => {}} />);
  for (const name of clicks) click(name);
  return domText(document.body);
}

describe("no recommendation until every question on the path is answered", () => {
  it.each([
    ["nothing answered", []],
    ["new evidence only", [NEW_EVIDENCE]],
    ["new evidence and its type", [NEW_EVIDENCE, EVIDENCE_TYPE]],
    ["new evidence and the time", [NEW_EVIDENCE, UNDER]],
    ["no new evidence only", [NO_NEW_EVIDENCE]],
    [
      "no new evidence and the error answer",
      [NO_NEW_EVIDENCE, "Yes, clear error"],
    ],
    ["no new evidence and the time", [NO_NEW_EVIDENCE, UNDER]],
    [
      "no new evidence, disagree, no time",
      [NO_NEW_EVIDENCE, "Yes, I just disagree"],
    ],
    [
      "no new evidence, not sure, no time",
      [NO_NEW_EVIDENCE, "Not sure it was wrong"],
    ],
    ["no new evidence, over a year, no error answer", [NO_NEW_EVIDENCE, OVER]],
  ])("shows no recommendation card: %s", (_label, clicks) => {
    run(...clicks);
    expect(recommendationShown()).toBe(false);
  });
});

describe("within 1 year, no new evidence", () => {
  it.each([
    ["clear error", "Yes, clear error"],
    ["just disagree", "Yes, I just disagree"],
  ])(
    "recommends a Higher-Level Review and states the 1-year limit: %s",
    (_l, answer) => {
      const text = run(NO_NEW_EVIDENCE, answer, UNDER);
      expect(recommendationShown()).toBe(true);
      expect(
        screen.getByText(/Higher Level Review \(HLR\)/, { selector: "div" }),
      ).toBeInTheDocument();
      expect(text).toMatch(ONE_YEAR_HLR);
    },
  );

  it("keeps the unsure veteran on gather-evidence and limits the Higher-Level Review to 1 year", () => {
    const text = run(NO_NEW_EVIDENCE, "Not sure it was wrong", UNDER);
    expect(screen.getByText(/Gather Evidence First/)).toBeInTheDocument();
    expect(text).toMatch(
      /you can ask for a Higher-Level Review, but only within 1 year of the decision notice/,
    );
  });
});

describe("over 1 year", () => {
  it.each([
    ["clear error", "Yes, clear error"],
    ["just disagree", "Yes, I just disagree"],
    ["not sure", "Not sure it was wrong"],
  ])(
    "recommends a Supplemental Claim and neither a Higher-Level Review nor a Board appeal: %s",
    (_l, answer) => {
      const text = run(NO_NEW_EVIDENCE, answer, OVER);
      expect(recommendationShown()).toBe(true);
      expect(screen.queryByText(/Gather Evidence First/)).toBeNull();
      expect(screen.getAllByText("Supplemental Claim").length).toBeGreaterThan(
        0,
      );
      expect(text).toMatch(/no longer open to you for this decision/);
      expect(text).toMatch(
        /no earlier than the date VA receives your Supplemental Claim/,
      );
      expect(screen.queryByText("Higher Level Review (HLR)")).toBeNull();
      expect(screen.queryByText("Board of Veterans Appeals")).toBeNull();
      expect(text).not.toMatch(/File a Higher-Level Review/);
      expect(text).not.toMatch(/Consider a Board Appeal/);
    },
  );
});

describe("the lane comparison states each lane's filing limit", () => {
  it("shows the 1-year limit on the Higher-Level Review and Board rows", () => {
    const text = run(/All Appeals Lanes Comparison/);
    expect(text).toMatch(ONE_YEAR_HLR);
    expect(text).toMatch(
      /You must file a Board appeal within 1 year of the decision notice/,
    );
    expect(text).toMatch(/You can file a Supplemental Claim at any time/);
  });
});

describe("the new-evidence helper text", () => {
  it("uses the 38 CFR 3.2501(a) wording for new and relevant", () => {
    const text = run();
    expect(text).toMatch(/not already in the record VA considered/);
    expect(text).toMatch(
      /tends to prove or disprove something at issue in your claim \(including a new theory for why you qualify\)/,
    );
    expect(text).not.toMatch(/point the decision turned on/);
  });
});

describe("the disagree answer", () => {
  it("is not styled as a warning when selected", () => {
    run(NO_NEW_EVIDENCE, "Yes, I just disagree");
    const button = screen.getByRole("button", { name: "Yes, I just disagree" });
    expect(button.className).not.toMatch(/red/);
  });
});

describe("no warning before every question is answered", () => {
  it.each([
    ["new evidence", NEW_EVIDENCE],
    ["no new evidence", NO_NEW_EVIDENCE],
  ])(
    "shows no warning mark or alert after only the first answer: %s",
    (_l, first) => {
      run(first);
      expect(document.body.textContent).not.toMatch(/⚠/);
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );

  it("does not mark either time answer as good or bad", () => {
    run(NEW_EVIDENCE);
    const under = screen.getByRole("button", { name: "Under 1 year" });
    const over = screen.getByRole("button", { name: "Over 1 year" });
    fireEvent.click(over);
    expect(over.className).not.toMatch(/orange|red|amber/);
    fireEvent.click(under);
    expect(under.className).not.toMatch(/green/);
  });
});
