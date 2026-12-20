import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { APP_TRANSLATIONS } from "../i18n/translations";
import AboutUs from "../components/AboutUs.jsx";
import { LanguageProvider } from "../contexts/LanguageContext.jsx";
import { ThemeProvider } from "../contexts/ThemeContext.jsx";

const { about } = APP_TRANSLATIONS;

describe("About page: what was checked in the rating criteria", () => {
  it.each(["en", "es", "tl", "vi", "ko"])(
    "%s makes no 100% claim and names the regulation and its date",
    (lang) => {
      const text = `${about.ratingCriteriaValidated[lang]} ${about.ratingCriteriaDesc[lang]}`;
      expect(text).not.toContain("100%");
      expect(text).toContain("38 CFR");
      expect(text).toContain("2026");
    },
  );

  it("shows the date of the comparison with Part 4 only", () => {
    window.matchMedia = () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    });
    const { container } = render(
      <ThemeProvider>
        <LanguageProvider>
          <AboutUs onClose={vi.fn()} />
        </LanguageProvider>
      </ThemeProvider>,
    );
    expect(container.ownerDocument.body.textContent).toContain(
      "Last validated: December 19, 2026 against eCFR Title 38, Part 4",
    );
  });
});
