/**
 * Plain legal wording the S3-3 source check settled for the Appeals Lane
 * Advisor, so the wrong versions cannot come back: Higher-Level Review
 * (38 CFR 3.2601, 38 U.S.C. 5104B), effective dates (38 CFR 3.2500) and
 * Intent to File (38 CFR 3.155).
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import AppealsLaneAdvisor from "../../components/AppealsLaneAdvisor.jsx";
import { domText } from "../helpers/figureScan.js";

vi.mock("../../utils/veteranKnowledgeBase.js", () => ({
  loadVKB: () => Promise.resolve({ vaClaimsHistory: { claims: [] } }),
}));

const click = (name) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  localStorage.clear();
});

const WRONG_ADVISOR_PHRASES = [
  /kicked out/i,
  /senior reviewer/i,
  /clear rater errors/i,
  /won't help/i,
  /may not change the outcome/i,
  /only for clear/i,
  /preserves your original effective date/i,
];

function advisorTextAfter(...clicks) {
  render(<AppealsLaneAdvisor onClose={() => {}} />);
  for (const name of clicks) click(name);
  click(/All Appeals Lanes Comparison/);
  click(/Effective Date Rules/);
  return domText(document.body);
}

describe("Appeals Lane Advisor legal wording", () => {
  it.each([
    [
      "clear error",
      ["✗ No new evidence yet", "Yes, clear error", "Under 1 year ✓"],
    ],
    [
      "just disagree",
      ["✗ No new evidence yet", "Yes, I just disagree", "Under 1 year ✓"],
    ],
  ])(
    "recommends a Higher-Level Review on the no-new-evidence path: %s",
    (_label, clicks) => {
      const text = advisorTextAfter(...clicks);
      expect(screen.getAllByText(/Higher Level Review/).length).toBeGreaterThan(
        0,
      );
      expect(screen.queryByText(/Gather Evidence First/)).toBeNull();
      expect(text).toMatch(/difference of opinion/);
      expect(text).toMatch(
        /experienced reviewer who didn't take part in the earlier decision/,
      );
      expect(text).toMatch(/won't consider new evidence/);
      expect(text).toMatch(
        /missed a duty-to-assist step before the decision and can't grant the full benefit, the claim goes back to fix it and gets a new decision/,
      );
      for (const wrong of WRONG_ADVISOR_PHRASES)
        expect(text).not.toMatch(wrong);
    },
  );

  it("keeps a veteran who is not sure the decision was wrong on gather-evidence, with the right effective-date advice", () => {
    const text = advisorTextAfter(
      "✗ No new evidence yet",
      "Not sure it was wrong",
      "Under 1 year ✓",
    );
    expect(screen.getByText(/Gather Evidence First/)).toBeInTheDocument();
    expect(text).toMatch(
      /After a decision, an Intent to File won't hold your date; filing a review within 1 year does/,
    );
    for (const wrong of WRONG_ADVISOR_PHRASES) expect(text).not.toMatch(wrong);
  });

  it.each([["Under 1 year ✓"], ["Over 1 year ⚠️"]])(
    "states the Supplemental Claim effective date rule: %s",
    (time) => {
      const text = advisorTextAfter(
        "✓ Yes, I have new evidence",
        /Records but no nexus letter/,
        time,
      );
      if (time.startsWith("Under")) {
        expect(text).toMatch(
          /keeps your original claim date as the starting point for your effective date/,
        );
      } else {
        expect(text).toMatch(
          /no earlier than the date VA receives your Supplemental Claim/,
        );
      }
      for (const wrong of WRONG_ADVISOR_PHRASES)
        expect(text).not.toMatch(wrong);
    },
  );
});

describe("Appeals Lane Advisor Intent to File wording", () => {
  it("never says an Intent to File protects a denied claim or a Supplemental Claim", () => {
    const paths = [
      [
        "✓ Yes, I have new evidence",
        /Records but no nexus letter/,
        "Under 1 year ✓",
      ],
      ["✗ No new evidence yet", "Yes, clear error", "Under 1 year ✓"],
      ["✗ No new evidence yet", "Not sure it was wrong", "Under 1 year ✓"],
      ["✗ No new evidence yet", "Yes, clear error", "Over 1 year ⚠️"],
    ];
    for (const path of paths) {
      const text = advisorTextAfter(...path);
      for (const sentence of text.split(/(?<=[.!?])\s+/)) {
        if (/intent to file/i.test(sentence)) {
          expect(sentence).toMatch(/won't hold your date/);
        }
      }
      cleanup();
    }
  });
});
