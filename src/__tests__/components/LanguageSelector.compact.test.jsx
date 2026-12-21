/**
 * The compact language button tells a screen reader whether its list is open
 * (aria-expanded), and the list closes when keyboard focus leaves it.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import LanguageSelector from "../../components/LanguageSelector";
import { LanguageProvider } from "../../contexts/LanguageContext";

beforeEach(() => {
  localStorage.clear();
});

function renderCompact() {
  return render(
    <LanguageProvider>
      <button type="button">before</button>
      <LanguageSelector variant="compact" />
      <button type="button">after</button>
    </LanguageProvider>,
  );
}

const toggle = () => screen.getByRole("button", { name: /^EN - / });
const listOpen = () => screen.queryByPlaceholderText("Search languages...");

describe("compact LanguageSelector", () => {
  it("reports aria-expanded as the list opens and closes", () => {
    renderCompact();
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    expect(listOpen()).toBeInTheDocument();
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(listOpen()).not.toBeInTheDocument();
  });

  it("closes the list when focus moves to something outside it", () => {
    renderCompact();
    fireEvent.click(toggle());
    fireEvent.blur(listOpen(), {
      relatedTarget: screen.getByRole("button", { name: "after" }),
    });
    expect(listOpen()).not.toBeInTheDocument();
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps the list open while focus moves within it", () => {
    renderCompact();
    fireEvent.click(toggle());
    fireEvent.blur(listOpen(), { relatedTarget: toggle() });
    expect(listOpen()).toBeInTheDocument();
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
  });
});
