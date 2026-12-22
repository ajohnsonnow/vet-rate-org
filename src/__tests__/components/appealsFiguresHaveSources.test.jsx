/**
 * No undated statistics on the three tools the audit named (S3-3).
 *
 * The rule: a dollar amount, percentage, length of time or large count on a
 * screen must sit inside an element carrying data-source and data-as-of, or be
 * one of the legal windows listed below. The Appeals Lane Advisor holds no
 * official, dated source for any processing time, success rate or backlog
 * count, so it must render none.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import AppealsLaneAdvisor from "../../components/AppealsLaneAdvisor.jsx";
import { APPEALS_LANE_DATA } from "../../data/bvaSuccessData.js";
import {
  figuresInDom,
  figuresInText,
  stringLiteralsIn,
} from "../helpers/figureScan.js";

vi.mock("../../utils/veteranKnowledgeBase.js", () => ({
  loadVKB: () => Promise.resolve({ vaClaimsHistory: { claims: [] } }),
}));

// Filing window for a Supplemental Claim, Higher-Level Review or Board appeal
// that keeps the original effective date: 1 year from the decision
// (38 CFR 3.2500(h)(1)). It is a legal window, not a statistic.
const LEGAL_WINDOWS = ["1 year"];

beforeEach(() => {
  localStorage.clear();
  cleanup();
});

const click = (name) => fireEvent.click(screen.getByRole("button", { name }));

const fragment = (html) =>
  new DOMParser().parseFromString(html, "text/html").body;

describe("the figure scanner", () => {
  it("flags an unsourced figure", () => {
    const el = fragment("<p>Supplementals average 64 days.</p>");
    expect(figuresInDom(el).map((f) => f.text)).toEqual(["64 days"]);
  });

  it("flags every kind of figure", () => {
    const kinds = figuresInText(
      "It cost $1,000 and took 140 days, 28% of 3M+ or 467,000 cases.",
    ).map((f) => f.kind);
    expect([...new Set(kinds)].sort()).toEqual([
      "count",
      "dollar",
      "duration",
      "percent",
    ]);
  });

  it("accepts a figure with both a source and an as-of date", () => {
    const el = fragment(
      '<p><span data-source="VA MMWR" data-as-of="2025-11-03">64 days</span></p>',
    );
    expect(figuresInDom(el)).toEqual([]);
  });

  it("rejects a figure with a source but no date", () => {
    const el = fragment('<p><span data-source="VA MMWR">64 days</span></p>');
    expect(figuresInDom(el)).toHaveLength(1);
  });

  it("accepts a listed legal window only", () => {
    const el = fragment("<p>File within 1 year, not 64 days.</p>");
    expect(
      figuresInDom(el, { allow: LEGAL_WINDOWS }).map((f) => f.text),
    ).toEqual(["64 days"]);
  });
});

describe("Appeals Lane Advisor shows no unsourced figure", () => {
  const figuresOnScreen = () =>
    figuresInDom(document.body, { allow: LEGAL_WINDOWS }).map(
      (f) => `${f.text}: ${f.sentence}`,
    );

  it("opens with none", () => {
    render(<AppealsLaneAdvisor onClose={() => {}} />);
    expect(figuresOnScreen()).toEqual([]);
  });

  it.each([
    [
      "new evidence, under a year",
      "✓ Yes, I have new evidence",
      "Under 1 year ✓",
    ],
    [
      "new evidence, over a year",
      "✓ Yes, I have new evidence",
      "Over 1 year ⚠️",
    ],
  ])("recommends a Supplemental Claim with none: %s", (_label, yes, time) => {
    render(<AppealsLaneAdvisor onClose={() => {}} />);
    click(yes);
    click(/Records but no nexus letter/);
    click(time);
    expect(screen.getAllByText(/Supplemental Claim/).length).toBeGreaterThan(0);
    expect(figuresOnScreen()).toEqual([]);
  });

  it("recommends a Higher-Level Review with none", () => {
    render(<AppealsLaneAdvisor onClose={() => {}} />);
    click("✗ No new evidence yet");
    click("Yes, clear error");
    click("Under 1 year ✓");
    expect(screen.getAllByText(/Higher Level Review/).length).toBeGreaterThan(
      0,
    );
    expect(figuresOnScreen()).toEqual([]);
  });

  it("recommends gathering evidence with none", () => {
    render(<AppealsLaneAdvisor onClose={() => {}} />);
    click("✗ No new evidence yet");
    click("Not sure it was wrong");
    click("Under 1 year ✓");
    expect(screen.getByText(/Gather Evidence First/)).toBeInTheDocument();
    expect(figuresOnScreen()).toEqual([]);
  });

  it("lists the lanes and the effective-date examples with none", () => {
    render(<AppealsLaneAdvisor onClose={() => {}} />);
    click(/All Appeals Lanes Comparison/);
    click(/Effective Date Rules/);
    expect(screen.getByText("Board of Veterans Appeals")).toBeInTheDocument();
    expect(figuresOnScreen()).toEqual([]);
  });

  it("holds none in its lane data or in any string literal in the component", () => {
    expect(
      figuresInText(JSON.stringify(Object.values(APPEALS_LANE_DATA)))
        .map((f) => f.text)
        .filter((t) => !LEGAL_WINDOWS.includes(t.toLowerCase())),
    ).toEqual([]);

    const source = fs.readFileSync(
      path.join(process.cwd(), "src/components/AppealsLaneAdvisor.jsx"),
      "utf-8",
    );
    const literals = stringLiteralsIn(source).join("\n");
    expect(
      figuresInText(literals)
        .map((f) => f.text)
        .filter((t) => !LEGAL_WINDOWS.includes(t.toLowerCase())),
    ).toEqual([]);
  });

  it("does not say new evidence gets a Higher-Level Review kicked out", () => {
    render(<AppealsLaneAdvisor onClose={() => {}} />);
    click("✗ No new evidence yet");
    click("Yes, clear error");
    click("Under 1 year ✓");
    const text = document.body.textContent;
    expect(text).not.toMatch(/kicked out/i);
    expect(text).toMatch(/won't consider new evidence/);
  });
});
