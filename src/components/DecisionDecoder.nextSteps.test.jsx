/**
 * After a letter is decoded the veteran is not left at a dead end: the
 * result ends with a "What to do next" section that opens the app's own tool
 * for the kind of decision that was decoded (Appeals Lane Advisor after a
 * denial, reduction or a rating they disagree with, the rating tools after a
 * grant, exam and records tools when VA deferred the claim).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";

globalThis.DOMMatrix ??= class DOMMatrix {};
globalThis.Path2D ??= class Path2D {};
globalThis.ImageData ??= class ImageData {};

vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({
  default: "pdf.worker.min.mjs",
}));

const { ResultsContent } = await import("./DecisionDecoder.jsx");
const { TOOL_EVENT_MAP } = await import("../utils/dispatchToolById.js");
const { nextStepsForDecision } = await import("../utils/decisionNextSteps.js");

const opened = [];
const listeners = [];
beforeEach(() => {
  opened.length = 0;
  for (const name of new Set(Object.values(TOOL_EVENT_MAP))) {
    const fn = () => opened.push(name);
    window.addEventListener(name, fn);
    listeners.push([name, fn]);
  }
});
afterEach(() => {
  for (const [name, fn] of listeners.splice(0)) {
    window.removeEventListener(name, fn);
  }
});

const section = () => screen.getByRole("region", { name: "What to do next" });
const renderType = (decision_type, onClose = vi.fn()) => {
  render(
    <ResultsContent
      results={{ decision_type, plain_english: "Synthetic result." }}
      onClose={onClose}
    />,
  );
  return onClose;
};

describe("Decision Decoder: What to do next", () => {
  it.each([
    ["Full Denial", "Appeals Lane Advisor", "openAppealsLaneAdvisor"],
    ["Partial Denial", "Appeals Lane Advisor", "openAppealsLaneAdvisor"],
    ["Mixed Decision", "Appeals Lane Advisor", "openAppealsLaneAdvisor"],
    ["Reduction", "Appeals Lane Advisor", "openAppealsLaneAdvisor"],
    ["Rating Continued", "Appeals Lane Advisor", "openAppealsLaneAdvisor"],
    ["Granted", "Tactical Calculator", "openTacticalCalculator"],
    ["Granted", "Web of Conditions", "openWebOfConditions"],
    ["Granted", "Appeals Lane Advisor", "openAppealsLaneAdvisor"],
    ["Deferred", "C&P Exam Simulator", "openCAPSimulator"],
    ["Deferred", "Evidence Gap Finder", "openEvidenceGapVisualizer"],
  ])("%s offers %s, which opens its tool", (type, label, eventName) => {
    const onClose = renderType(type);
    fireEvent.click(
      within(section()).getByRole("button", { name: new RegExp(label) }),
    );
    expect(opened).toEqual([eventName]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("works with no onClose given", () => {
    render(<ResultsContent results={{ decision_type: "Full Denial" }} />);
    fireEvent.click(
      within(section()).getByRole("button", { name: /Appeals Lane Advisor/ }),
    );
    expect(opened).toEqual(["openAppealsLaneAdvisor"]);
  });

  it("matches the decision type however the model cased it", () => {
    renderType("  full DENIAL ");
    expect(
      within(section()).getByRole("button", { name: /Appeals Lane Advisor/ }),
    ).toBeTruthy();
  });

  it("still offers a next step when the type is missing or not one we know", () => {
    expect(nextStepsForDecision(undefined).map((s) => s.toolId)).toEqual([
      "appeals-advisor",
    ]);
    expect(nextStepsForDecision("Something new").map((s) => s.toolId)).toEqual([
      "appeals-advisor",
    ]);
  });

  it("only links tool ids the app can open", () => {
    for (const type of [
      "Full Denial",
      "Partial Denial",
      "Mixed Decision",
      "Reduction",
      "Rating Continued",
      "Granted",
      "Deferred",
      null,
    ]) {
      for (const step of nextStepsForDecision(type)) {
        expect(TOOL_EVENT_MAP[step.toolId]).toBeTruthy();
      }
    }
  });

  it("shows nothing before there is a result", () => {
    render(<ResultsContent results={null} />);
    expect(
      screen.queryByRole("region", { name: "What to do next" }),
    ).toBeNull();
  });
});
