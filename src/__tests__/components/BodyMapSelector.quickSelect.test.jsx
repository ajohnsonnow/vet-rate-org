/**
 * Each Quick Select button says on screen which body part it selects, and its
 * accessible name contains that text (WCAG 2.5.3).
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import BodyMapSelector from "../../components/BodyMapSelector";

describe("BodyMapSelector Quick Select", () => {
  it("names the body part on every button", () => {
    render(<BodyMapSelector onClose={() => {}} />);
    const panel = screen.getByText(/^Quick Select/).parentElement;
    const buttons = [...panel.querySelectorAll("button")];

    expect(buttons.map((b) => b.textContent)).toContain("Left Knee");
    for (const button of buttons) {
      expect(button.getAttribute("aria-label")).toContain(button.textContent);
    }
    expect(new Set(buttons.map((b) => b.textContent)).size).toBe(
      buttons.length,
    );
  });
});
