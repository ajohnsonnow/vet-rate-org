import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { getSmcSAboveHundredPercent } from "../../data/vaSmcRatesHistorical";

describe("what SMC-S pays above the 100% rate", () => {
  it("is 4,567.24 - 4,080.37 = 486.87 for a veteran alone from 2026-12-01", () => {
    expect(
      Math.round(getSmcSAboveHundredPercent(new Date(2026, 11, 19)) * 100),
    ).toBe(48687);
  });

  it("the CAP Simulator glossary example uses it, not a rounded 400", () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), "src/components/CAPSimulator.jsx"),
      "utf-8",
    );
    expect(source).toContain("getSmcSAboveHundredPercent");
    expect(source).not.toMatch(/~\$400/);
  });
});
