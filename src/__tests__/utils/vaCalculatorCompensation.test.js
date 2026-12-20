import { describe, it, expect } from "vitest";
import { calculateCompensation } from "../../utils/vaCalculator";

// Expected values are read off VA's 2026 and 2027 rate tables (38 CFR § 3.460,
// copied in src/__tests__/fixtures/va-rates-2018-2027.json), not taken from the
// implementation's output. VA publishes one row for each mix of spouse, one
// child under 18 and dependent parents; each child after the first, each school
// child and a spouse who needs Aid & Attendance are added to that row.
const YEAR = 2026;
const calc = (rating, dependents, year = YEAR) =>
  calculateCompensation(rating, dependents, year);

describe("calculateCompensation - base rate and single dependent categories", () => {
  it("below 30% pays only the solo base rate, dependents ignored", () => {
    const result = calc(20, { married: true, childrenUnder18: 2 });
    expect(result.qualifiesForDependents).toBe(false);
    expect(result.monthlyTotal).toBeCloseTo(356.66, 5);
    expect(result.breakdown.spouseAddition).toBe(0);
    expect(result.breakdown.childrenUnder18Addition).toBe(0);
  });

  it("adds the spouse rate at 30%+", () => {
    const result = calc(30, { married: true });
    expect(result.monthlyTotal).toBeCloseTo(617.47, 5);
    expect(result.breakdown.spouseAddition).toBe(65);
  });

  it("adds spouse Aid & Attendance on top of the spouse row", () => {
    const result = calc(30, { married: true, spouseAidAttendance: true });
    expect(result.monthlyTotal).toBeCloseTo(678.47, 5);
    expect(result.breakdown.spouseAidAttendanceAddition).toBe(61);
  });

  it("does not add Aid & Attendance when there is no spouse", () => {
    expect(calc(30, { spouseAidAttendance: true }).monthlyTotal).toBeCloseTo(
      552.47,
      5,
    );
  });

  it("uses the one-parent row", () => {
    const result = calc(30, { dependentParents: 1 });
    expect(result.monthlyTotal).toBeCloseTo(604.47, 5);
    expect(result.breakdown.parentsAddition).toBe(52);
  });

  it("uses the two-parent row", () => {
    const result = calc(30, { dependentParents: 2 });
    expect(result.monthlyTotal).toBeCloseTo(656.47, 5);
    expect(result.breakdown.parentsAddition).toBe(104);
  });
});

describe("calculateCompensation - child dependent edge cases and combined totals", () => {
  it("one child under 18 gets only the child row, not the each-additional-child amount", () => {
    const result = calc(30, { childrenUnder18: 1 });
    expect(result.monthlyTotal).toBeCloseTo(596.47, 5);
    expect(result.breakdown.firstChildAddition).toBe(44);
    expect(result.breakdown.childrenUnder18Addition).toBe(0);
  });

  it("a second child under 18 adds the each-additional-child amount", () => {
    const result = calc(30, { childrenUnder18: 2 });
    expect(result.monthlyTotal).toBeCloseTo(628.47, 5);
    expect(result.breakdown.firstChildAddition).toBe(44);
    expect(result.breakdown.childrenUnder18Addition).toBe(32);
  });

  it("an under-18 child and a school child: the school child gets the school amount", () => {
    const result = calc(30, { childrenUnder18: 1, childrenSchool: 1 });
    expect(result.monthlyTotal).toBeCloseTo(701.47, 5);
    expect(result.breakdown.childrenUnder18Addition).toBe(0);
    expect(result.breakdown.childrenSchoolAddition).toBe(105);
  });

  it("a veteran whose only child is a school child gets the no-child row plus the school amount", () => {
    const result = calc(30, { childrenSchool: 1 });
    expect(result.monthlyTotal).toBeCloseTo(657.47, 5);
    expect(result.breakdown.baseRate).toBeCloseTo(552.47, 2);
    expect(result.breakdown.firstChildAddition).toBe(0);
    expect(result.breakdown.childrenSchoolAddition).toBe(105);
  });

  it("every school child gets the school amount", () => {
    expect(calc(30, { childrenSchool: 3 }).monthlyTotal).toBeCloseTo(
      552.47 + 3 * 105,
      5,
    );
  });

  it("combines every dependent category and computes the annual total", () => {
    const result = calc(70, {
      married: true,
      spouseAidAttendance: true,
      childrenUnder18: 2,
      childrenSchool: 1,
      dependentParents: 2,
    });
    // Row "child + spouse + 2 parents" 2320.45, Aid & Attendance 141, one
    // more child under 18 at 76, one school child at 246.
    expect(result.monthlyTotal).toBeCloseTo(2783.45, 5);
    expect(result.annualTotal).toBeCloseTo(2783.45 * 12, 5);
    expect(result.breakdown).toEqual({
      baseRate: 1808.45,
      spouseAddition: 153,
      spouseAidAttendanceAddition: 141,
      firstChildAddition: 113,
      childrenUnder18Addition: 76,
      childrenSchoolAddition: 246,
      parentsAddition: 246,
    });
  });

  it("the breakdown steps add up to the monthly total", () => {
    const result = calc(100, { married: true, childrenUnder18: 1 }, 2027);
    const parts = Object.values(result.breakdown).reduce((a, b) => a + b, 0);
    expect(Math.round(parts * 100)).toBe(Math.round(result.monthlyTotal * 100));
    expect(result.monthlyTotal).toBeCloseTo(4474.47, 2);
  });
});

describe("calculateCompensation - the year", () => {
  it("pays the 2027 table, effective 2026-12-01, by default", () => {
    expect(calculateCompensation(100, {}).monthlyTotal).toBeCloseTo(4080.37, 2);
  });

  it("an unknown year throws", () => {
    expect(() => calculateCompensation(50, {}, 1999)).toThrow(RangeError);
  });
});
