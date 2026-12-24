import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { LanguageProvider } from "../../contexts/LanguageContext";
import { ThemeProvider } from "../../contexts/ThemeContext";
import { TOOLKIT_CATEGORIES, getTotalToolCount } from "../../data/toolkitData";
import AboutUs from "../../components/AboutUs";
import UserManual from "../../components/UserManual";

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

const show = (ui) =>
  render(
    <ThemeProvider>
      <LanguageProvider>{ui}</LanguageProvider>
    </ThemeProvider>,
  );

/** The first cell of every table row under a heading, up to the next one. */
function rowsUnder(heading) {
  const names = [];
  for (let el = heading.nextElementSibling; el; el = el.nextElementSibling) {
    if (el.tagName === "H2") break;
    for (const cell of el.querySelectorAll("tbody tr td:first-child")) {
      names.push(cell.textContent);
    }
  }
  return names;
}

describe("the tool count shown to veterans", () => {
  it("lists every tool once in the Field Manual, and counts them", () => {
    show(<UserManual onClose={() => {}} />);

    const rows = rowsUnder(
      screen.getByRole("heading", {
        name: `${getTotalToolCount()} Tools at a Glance`,
      }),
    );

    expect(rows).toHaveLength(getTotalToolCount());
    expect([...rows].sort()).toEqual(
      TOOLKIT_CATEGORIES.flatMap((c) => c.tools.map((t) => t.name)).sort(),
    );
  });

  // The toolkit list leaves some tools out, so About Us gives it as "at least".
  it("gives that number in About Us as a lower bound", () => {
    show(<AboutUs onClose={() => {}} />);

    const text = document.body.textContent;
    expect(text).toContain(`(${getTotalToolCount()}+ professional tools`);
    expect(text.split(`${getTotalToolCount()}+`)).toHaveLength(7);
    expect(text).not.toMatch(
      new RegExp(`${getTotalToolCount()} (professional )?tools`, "i"),
    );
  });
});
