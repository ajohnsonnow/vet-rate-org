import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("../utils/unifiedAIService", async (importOriginal) => ({
  ...(await importOriginal()),
  isAnyAIAvailable: () => false,
  getAIStatus: () => ({ statusText: "No AI" }),
}));

const { default: TDIUBuilder } = await import("./TDIUBuilder.jsx");

describe("TDIU Builder introduction", () => {
  const intro = () => {
    render(<TDIUBuilder onClose={() => {}} />);
    return screen.getByText("What is TDIU?").parentElement.textContent;
  };

  it("does not promise a result", () => {
    const text = intro();
    expect(text).not.toMatch(/You qualify if/);
    expect(text).not.toMatch(/pays you at the 100% rate/);
  });

  it("says VA may grant it, names the 4.16 thresholds and says VA decides on its evidence", () => {
    const text = intro();
    expect(text).toMatch(/can pay at the 100% rate/);
    expect(text).toMatch(/VA may grant it/);
    expect(text).toContain("38 CFR § 4.16");
    expect(text).toMatch(/VA decides each claim on its own evidence/);
  });
});
