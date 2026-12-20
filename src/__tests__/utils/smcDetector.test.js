/**
 * TDIU (38 CFR § 4.16(a)) and SMC-S (38 U.S.C. § 1114(s)) detection tests.
 * Synthetic ground-truth set: 9 conditions, combined 70%, highest single 40%
 * - schedular TDIU eligible via the 70/40 prong.
 */

import { describe, it, expect } from "vitest";
import {
  checkTDIUEligibility,
  evaluateTdiuThresholds,
  checkSMCSHousebound,
} from "../../utils/smcDetector";
import { calculateVARating } from "../../utils/vaCalculator";

const SAMPLE_CONDITIONS = [
  { name: "Migraine Headaches", rating: 40 },
  { name: "Cervical Strain", rating: 10 },
  { name: "Neuropathy, Upper Extremity, Left", rating: 10 },
  { name: "Neuropathy, Upper Extremity, Right", rating: 20 },
  { name: "Shoulder, Limitation of Motion, Left", rating: 10 },
  { name: "Shoulder, Limitation of Motion, Right", rating: 10 },
  { name: "Knee, Limitation of Extension, Left", rating: 0 },
  { name: "Hammer Toe, Bilateral", rating: 0 },
  { name: "Irritable Bowel Syndrome", rating: 10 },
];

describe("evaluateTdiuThresholds - 38 CFR § 4.16(a)", () => {
  it.each([
    [60, 60, true, "single60"],
    [60, 100, true, "single60"],
    [59, 70, true, "combined70"],
    [59, 60, false, null],
    [40, 70, true, "combined70"],
    [50, 80, true, "combined70"],
    [40, 60, false, null],
    [30, 90, false, null],
    [0, 0, false, null],
  ])("highest %i, combined %i", (highest, combined, eligible, basis) => {
    expect(evaluateTdiuThresholds(highest, combined)).toEqual({
      eligible,
      basis,
    });
  });

  it("checkTDIUEligibility reports the same verdict as the shared thresholds", () => {
    const out = checkTDIUEligibility([
      { rating: 50 },
      { rating: 30 },
      { rating: 20 },
    ]);
    expect(out).toMatchObject(
      evaluateTdiuThresholds(out.highest, out.combined),
    );
  });
});

describe("checkTDIUEligibility - 38 CFR § 4.16(a)", () => {
  it("Synthetic 9-condition set → eligible via 70/40 prong (combined 70, highest 40)", () => {
    const result = checkTDIUEligibility(SAMPLE_CONDITIONS);
    expect(result.eligible).toBe(true);
    expect(result.basis).toBe("combined70");
    expect(result.combined).toBe(70);
    expect(result.highest).toBe(40);
  });

  it("single 60% alone → eligible via single-60 prong", () => {
    const result = checkTDIUEligibility([{ name: "Back", rating: 60 }]);
    expect(result.eligible).toBe(true);
    expect(result.basis).toBe("single60");
    expect(result.highest).toBe(60);
  });

  it("combined 60% with highest 30% → not eligible", () => {
    const result = checkTDIUEligibility([
      { rating: 30 },
      { rating: 30 },
      { rating: 20 },
    ]);
    expect(result.combined).toBe(60);
    expect(result.highest).toBe(30);
    expect(result.eligible).toBe(false);
    expect(result.basis).toBeNull();
  });

  it("accepts a plain ratings array", () => {
    expect(checkTDIUEligibility([70, 40]).eligible).toBe(true);
  });

  it("empty array → not eligible, zeroed", () => {
    expect(checkTDIUEligibility([])).toEqual({
      eligible: false,
      basis: null,
      combined: 0,
      highest: 0,
      highestDisability: 0,
    });
  });

  it("tolerates null/invalid input", () => {
    expect(checkTDIUEligibility(null).eligible).toBe(false);
    expect(checkTDIUEligibility(undefined).eligible).toBe(false);
    expect(
      checkTDIUEligibility([{ rating: 200 }, null, "junk", { rating: "50" }])
        .eligible,
    ).toBe(false);
  });
});

describe("checkTDIUEligibility - limbs count as one disability (38 CFR § 4.16(a))", () => {
  const knee = (side, rating) => ({
    name: `Knee Limitation of Motion ${side}`,
    bodyPart: "knee",
    side: side.toLowerCase(),
    rating,
  });
  const shoulder = (side, rating) => ({
    name: `Shoulder Limitation of Motion ${side}`,
    bodyPart: "shoulder",
    side: side.toLowerCase(),
    rating,
  });

  it("knees 40 left and 40 right give 70% combined and meet the threshold", () => {
    const result = checkTDIUEligibility([knee("Left", 40), knee("Right", 40)]);
    expect(result.combined).toBe(70);
    expect(result.eligible).toBe(true);
    expect(result.highest).toBe(40);
    expect(result.highestDisability).toBe(70);
    expect(result.basis).toBe("single60");
  });

  it("two lower-limb entries of 40 and 30 count as one 60% disability", () => {
    const result = checkTDIUEligibility([
      { name: "Left knee", bodyPart: "knee", side: "left", rating: 40 },
      { name: "Left ankle", bodyPart: "ankle", side: "left", rating: 30 },
    ]);
    expect(result.highest).toBe(40);
    expect(result.highestDisability).toBe(60);
    expect(result.eligible).toBe(true);
    expect(result.basis).toBe("single60");
  });

  it("an arm and a leg of 40 are not joined to each other", () => {
    const result = checkTDIUEligibility([
      { name: "Left knee", bodyPart: "knee", side: "left", rating: 40 },
      {
        name: "Right shoulder",
        bodyPart: "shoulder",
        side: "right",
        rating: 40,
      },
    ]);
    expect(result.highestDisability).toBe(40);
    expect(result.combined).toBe(60);
    expect(result.eligible).toBe(false);
  });

  it("shoulders 40 and 40 and a knee of 30: arms group, leg stays apart", () => {
    const result = checkTDIUEligibility([
      shoulder("Left", 40),
      shoulder("Right", 40),
      knee("Left", 30),
    ]);
    expect(result.highestDisability).toBe(70);
    expect(result.eligible).toBe(true);
  });

  it("entries that are not limbs stay separate", () => {
    const result = checkTDIUEligibility([
      { name: "Migraines", rating: 30 },
      { name: "Back strain", bodyPart: "back", rating: 30 },
    ]);
    expect(result.highestDisability).toBe(30);
    expect(result.eligible).toBe(false);
  });
});

describe("checkSMCSHousebound - 38 U.S.C. § 1114(s)", () => {
  it("100% plus separate 60% → potentially eligible", () => {
    const result = checkSMCSHousebound([{ rating: 100 }, { rating: 60 }]);
    expect(result.potentiallyEligible).toBe(true);
  });

  it("100% single only → not eligible", () => {
    const result = checkSMCSHousebound([{ rating: 100 }]);
    expect(result.potentiallyEligible).toBe(false);
  });

  it("100% plus separate ratings combining below 60% → not eligible", () => {
    const result = checkSMCSHousebound([
      { rating: 100 },
      { rating: 30 },
      { rating: 10 },
    ]);
    expect(result.potentiallyEligible).toBe(false);
  });

  it("no 100% rating → not eligible even at combined 100", () => {
    const result = checkSMCSHousebound([{ rating: 90 }, { rating: 90 }]);
    expect(result.potentiallyEligible).toBe(false);
  });

  it("counts the bilateral factor when the remaining disabilities combine", () => {
    const remaining = [
      { name: "Left knee", bodyPart: "knee", side: "left", rating: 30 },
      { name: "Right knee", bodyPart: "knee", side: "right", rating: 30 },
    ];
    const result = checkSMCSHousebound([{ rating: 100 }, ...remaining]);
    expect(calculateVARating(remaining).combinedRating).toBe(60);
    expect(result.potentiallyEligible).toBe(true);
    expect(result.reason).toContain("combinable to 60%");
  });

  it("reports the same combined rating the calculator gives for the remaining disabilities", () => {
    const remaining = [
      { name: "Left knee", bodyPart: "knee", side: "left", rating: 20 },
      { name: "Right knee", bodyPart: "knee", side: "right", rating: 20 },
    ];
    const result = checkSMCSHousebound([{ rating: 100 }, ...remaining]);
    expect(result.potentiallyEligible).toBe(false);
    expect(result.reason).toContain(
      `combine to ${calculateVARating(remaining).combinedRating}%`,
    );
  });

  it("tolerates empty/invalid input", () => {
    expect(checkSMCSHousebound([]).potentiallyEligible).toBe(false);
    expect(checkSMCSHousebound(null).potentiallyEligible).toBe(false);
  });
});
