/**
 * VA Form 21-4142 authorizations stay valid for 12 months from the date of
 * signature (VA's private-provider key points page), not 180 days. Every
 * place Forms Helper states the period must agree.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  _generateFormsHelperContent,
  _getFormStepsForForm,
} from "../../components/FormsHelper.jsx";

const source = readFileSync(
  join(process.cwd(), "src", "components", "FormsHelper.jsx"),
  "utf8",
);

describe("medical release authorization period", () => {
  const text = _generateFormsHelperContent({ id: "medical-release" }, {});

  it("says 12 months from the date of signature in the worksheet", () => {
    expect(text).toMatch(/expires 12 months from the date of signature/);
  });

  it("does not tell the veteran it expires in 180 days", () => {
    expect(text).not.toMatch(/180/);
    expect(text).toMatch(/Authorization is valid for 12 months/);
  });

  it("acknowledgement checkbox names 12 months", () => {
    const labels = _getFormStepsForForm({ id: "medical-release" })
      .flatMap((step) => step.fields)
      .map((field) => field.label);
    expect(labels).toContain(
      "I understand this authorization expires 12 months from signature",
    );
  });

  it("has no 180-day claim anywhere in the Forms Helper source", () => {
    expect(source).not.toMatch(/180[- ]days?/i);
  });

  it("the form list tip says 12 months", () => {
    expect(source).toContain("Valid for 12 months from signature");
  });
});
