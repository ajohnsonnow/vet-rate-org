/**
 * Decision (F): no identifier inside a file name leaves the report. The email
 * text takes the veteran's own text and the app error from the form, and is
 * built with the real report builders. Fixture names are synthetic.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("../utils/veteranProfile", () => ({ getVeteranProfile: () => ({}) }));

const { _buildBugEmail } = await import("./BugSquasher.jsx");

const NAME = "Faketon_John_6789.pdf";
const formData = {
  severity: { value: "low", label: "Low" },
  category: "Bug",
  module: "DD214Analyzer",
  diagnosticCode: "",
  userDescription: `${NAME} would not upload`,
  stepsToReproduce: `1. drop C:\\scans\\${NAME}`,
  expectedBehavior: `${NAME} reads`,
  actualBehavior: `error on ${NAME}`,
  additionalContext: `file ${NAME}`,
  includeSystemInfo: false,
  includeAppState: true,
  includeStorageInfo: false,
  includeConsoleErrors: false,
  veteranEmail: "",
};
const appState = { error: `Cannot read ${NAME}` };

const clean = (value) => {
  const text = JSON.stringify(value);
  expect(text).not.toMatch(/faketon/i);
  expect(text).not.toContain("6789");
};

describe("the text of the email", () => {
  it("has no file name in any part of the report", () => {
    const { subject, body } = _buildBugEmail(formData, appState, "BUG-1");
    clean({ subject, body });
    expect(body).toContain("would not upload");
    expect(body).toContain("[file name]");
  });
});
