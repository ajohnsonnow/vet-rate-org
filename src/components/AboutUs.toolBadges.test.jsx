import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { LanguageProvider } from "../contexts/LanguageContext";
import { ThemeProvider } from "../contexts/ThemeContext";
import AboutUs from "./AboutUs";

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  document.body.classList.remove("modal-open");
});

describe("About page tool list", () => {
  it("marks no tool as new", () => {
    render(
      <ThemeProvider>
        <LanguageProvider>
          <AboutUs onClose={() => {}} />
        </LanguageProvider>
      </ThemeProvider>,
    );
    expect(screen.getByText("The War Game:")).toBeInTheDocument();
    expect(screen.queryAllByText(/^NEW$/)).toHaveLength(0);
  });
});
