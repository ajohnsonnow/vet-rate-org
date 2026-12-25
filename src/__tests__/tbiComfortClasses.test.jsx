import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "../contexts/ThemeContext";

const rootClassesFor = (theme) => {
  localStorage.setItem("vet-rate-theme", theme);
  localStorage.setItem("vet-rate-palette", "navy");
  render(<ThemeProvider>page</ThemeProvider>);
  return [...document.documentElement.classList];
};

describe("theme classes on the page root", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("TBI Comfort carries the dark class and no branding palette", () => {
    const classes = rootClassesFor("tbi-comfort");
    expect(classes).toEqual(expect.arrayContaining(["dark", "tbi-comfort"]));
    expect(classes).not.toContain("palette-navy");
  });

  it("the dark theme keeps its branding palette", () => {
    const classes = rootClassesFor("dark");
    expect(classes).toContain("palette-navy");
    expect(classes).not.toContain("tbi-comfort");
  });
});
