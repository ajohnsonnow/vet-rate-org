/**
 * The Remand Risk Checker quotes no Board outcome rate or count (S3-3).
 *
 * It held no official, dated source for the grant, remand, denial and favorable
 * rates it showed, for the per-reason case counts, or for the "favorable
 * outcome rate" in its prior-denial message, so it must render none of them.
 * The one number it does show, the checklist score, is computed from the
 * veteran's own answers and is marked data-computed.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import RemandRiskChecker from "../../components/RemandRiskChecker.jsx";
import {
  domText,
  figuresInDom,
  figuresInText,
  performanceClaims,
  stringLiteralsIn,
} from "../helpers/figureScan.js";

const figuresOnScreen = () =>
  figuresInDom(document.body).map((f) => `${f.text}: ${f.sentence}`);

const answerAll = (label) =>
  screen
    .getAllByRole("button", { name: label })
    .forEach((button) => fireEvent.click(button));

beforeEach(() => {
  localStorage.clear();
});

describe("Remand Risk Checker figures", () => {
  it("opens with no figure and no performance claim", () => {
    render(<RemandRiskChecker onClose={() => {}} />);
    expect(figuresOnScreen()).toEqual([]);
    expect(performanceClaims(domText(document.body))).toEqual([]);
  });

  it.each([0, 1, 2, 3, 6])(
    "shows no figure in the persistence message after %i prior denials",
    (denials) => {
      render(<RemandRiskChecker onClose={() => {}} />);
      fireEvent.change(screen.getByRole("spinbutton"), {
        target: { value: String(denials) },
      });
      expect(figuresOnScreen()).toEqual([]);
      expect(performanceClaims(domText(document.body))).toEqual([]);
    },
  );

  it.each([
    ["every answer yes", /✓ Yes/],
    ["every answer no", /✗ No/],
  ])("shows no figure but its own checklist score: %s", (_label, button) => {
    render(<RemandRiskChecker onClose={() => {}} />);
    answerAll(button);
    expect(document.querySelector("[data-computed]")).not.toBeNull();
    expect(figuresOnScreen()).toEqual([]);
    expect(performanceClaims(domText(document.body))).toEqual([]);
  });

  it("lists remand and denial reasons without counts", () => {
    render(<RemandRiskChecker onClose={() => {}} />);
    fireEvent.click(screen.getByText(/Remand & Denial Reasons to Check/));
    expect(screen.getByText("Remand Reasons to Check")).toBeInTheDocument();
    expect(screen.getByText("Inadequate examination")).toBeInTheDocument();
    expect(figuresOnScreen()).toEqual([]);
  });

  it("holds no figure in any string literal of the component", () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), "src/components/RemandRiskChecker.jsx"),
      "utf-8",
    );
    expect(
      figuresInText(stringLiteralsIn(source).join("\n")).map((f) => f.text),
    ).toEqual([]);
  });
});
