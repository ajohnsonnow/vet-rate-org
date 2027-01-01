import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import useClaimProgress from "./useClaimProgress";

// A label is the objective's name where the full title does not fit: the
// chips on the home screen's Mission Readiness card, five to a row.
describe("useClaimProgress objective labels", () => {
  const milestones = () =>
    renderHook(() => useClaimProgress()).result.current.milestones;

  it("gives every objective a label that fits a chip", () => {
    for (const milestone of milestones()) {
      expect(milestone.label, milestone.id).toMatch(/^\S.*\S$/);
      expect(milestone.label.length, milestone.id).toBeLessThanOrEqual(20);
    }
  });

  it("gives no two objectives the same label", () => {
    const labels = milestones().map((milestone) => milestone.label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});
