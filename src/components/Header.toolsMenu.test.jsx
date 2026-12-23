/**
 * The Tools menu says what each tool is: the War Game calls no AI, and the
 * Consistency Engine only compares the wording of saved statements.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider } from "../contexts/LanguageContext";
import { HelperModeProvider } from "../contexts/HelperModeContext";
import { ThemeProvider } from "../contexts/ThemeContext";
import Header from "./Header";

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ entries: [] }) })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const openTools = () => {
  render(
    <ThemeProvider>
      <HelperModeProvider>
        <LanguageProvider>
          <Header />
        </LanguageProvider>
      </HelperModeProvider>
    </ThemeProvider>,
  );
  fireEvent.click(document.querySelector('[data-e2e-menu-trigger="tools"]'));
};

describe("Header Tools menu", () => {
  it("does not label the War Game as AI", () => {
    openTools();
    const item = screen.getByRole("button", { name: /the war game/i });
    expect(item).toHaveTextContent(/stress-tests your claim/i);
    expect(item.textContent).not.toContain("AI");
  });

  it("says what the Consistency Engine checks", () => {
    openTools();
    const item = screen.getByRole("button", { name: /consistency engine/i });
    expect(item).toHaveTextContent(
      "Checks the wording of your saved statements",
    );
    expect(item).not.toHaveTextContent(/before VA finds/i);
  });
});
