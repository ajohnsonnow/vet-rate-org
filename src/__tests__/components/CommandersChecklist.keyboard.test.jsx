import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import CommandersChecklist from "../../components/CommandersChecklist";

// The Mission Readiness card on the home screen is the only way into the
// Commander's Checklist, so it has to work without a mouse.
describe("Mission Readiness card, keyboard use", () => {
  const card = () =>
    screen.getByRole("button", { name: /^Mission Readiness: \d+%$/ });

  it("has a button that Tab stops on, inside its heading", () => {
    render(<CommandersChecklist isEmbedded />);
    expect(card()).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("heading", { level: 3 })).toContainElement(card());
  });

  // Speech control needs the words on the button to be its name (WCAG 2.5.3).
  it("is named by exactly the words it shows", () => {
    render(<CommandersChecklist isEmbedded />);
    expect(card().textContent).toMatch(/^Mission Readiness: \d+%$/);
    expect(card()).not.toHaveAttribute("aria-label");
    expect(card()).not.toHaveAttribute("aria-labelledby");
  });

  it.each([
    ["Enter", "Enter"],
    ["Space", " "],
  ])("opens the checklist on %s", (_name, key) => {
    render(<CommandersChecklist isEmbedded />);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(card(), { key });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("keeps Space from also scrolling the page", () => {
    render(<CommandersChecklist isEmbedded />);
    const notPrevented = fireEvent.keyDown(card(), { key: " " });
    expect(notPrevented).toBe(false);
  });

  it("leaves other keys alone", () => {
    render(<CommandersChecklist isEmbedded />);
    const notPrevented = fireEvent.keyDown(card(), { key: "Tab" });
    expect(notPrevented).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("still opens on a click on the button", () => {
    render(<CommandersChecklist isEmbedded />);
    fireEvent.click(card());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("still opens on a click anywhere else on the card", () => {
    render(<CommandersChecklist isEmbedded />);
    fireEvent.click(screen.getByText(/objectives complete/));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
