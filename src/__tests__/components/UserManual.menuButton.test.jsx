/**
 * On a phone the Field Manual's menu (hamburger) button has a name and says
 * whether the section list is open.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import UserManual from "../../components/UserManual";
import { LanguageProvider } from "../../contexts/LanguageContext";
import { ThemeProvider } from "../../contexts/ThemeContext";

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  window.HTMLElement.prototype.scrollIntoView = () => {};
});

describe("UserManual mobile header menu button", () => {
  it("is named and reports whether the section list is open", () => {
    render(
      <LanguageProvider>
        <ThemeProvider>
          <UserManual onClose={() => {}} />
        </ThemeProvider>
      </LanguageProvider>,
    );
    const menu = screen.getByRole("button", { name: "Field Manual menu" });
    expect(menu).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(menu);
    expect(menu).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(menu);
    expect(menu).toHaveAttribute("aria-expanded", "true");
  });
});
