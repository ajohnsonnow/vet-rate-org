import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import {
  SUPPORTED_LANGUAGES,
  LanguageProvider,
  useLanguage,
} from "../../contexts/LanguageContext";
import { APP_TRANSLATIONS } from "../../i18n/translations";
import LanguageSelector from "../../components/LanguageSelector";
import multilingualTone from "../../config/multilingualTone.json";
import { detectMultilingualCrisis } from "../../utils/toneMapper";

/**
 * S5-1: the menu offers only languages the app has translations for, decided
 * from APP_TRANSLATIONS itself. Crisis messages and keywords for every
 * language are a separate data set and stay whole whatever is selected.
 */

// Independent of the app's own coverage code: a leaf is an object with a
// string `en`; a language "has a translation" when it supplies at least half
// of the leaves.
function coverageByLanguage() {
  const counts = {};
  let total = 0;
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (typeof node.en === "string") {
      total += 1;
      for (const [code, value] of Object.entries(node)) {
        if (typeof value === "string" && value.trim()) {
          counts[code] = (counts[code] || 0) + 1;
        }
      }
      return;
    }
    Object.values(node).forEach(visit);
  };
  visit(APP_TRANSLATIONS);
  return Object.fromEntries(
    Object.entries(counts).map(([code, n]) => [code, n / total]),
  );
}

let offered = [];
let seen = null;
function Probe() {
  const ctx = useLanguage();
  offered = ctx.getAvailableLanguages();
  seen = ctx;
  return null;
}

const renderProvider = (ui = <Probe />) =>
  render(<LanguageProvider>{ui}</LanguageProvider>);

beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = "";
  document.documentElement.dir = "";
});
afterEach(cleanup);

describe("languages offered", () => {
  it("offers exactly English, Spanish, Tagalog, Vietnamese and Korean", () => {
    renderProvider();
    expect(offered.map((l) => l.code).sort()).toEqual(
      ["en", "es", "ko", "tl", "vi"].sort(),
    );
  });

  it("offers no language without a translation in the data", () => {
    const coverage = coverageByLanguage();
    renderProvider();
    for (const lang of offered) {
      if (lang.code === "en") continue;
      expect(
        coverage[lang.code] ?? 0,
        `${lang.code} is offered but has no translation`,
      ).toBeGreaterThanOrEqual(0.5);
    }
    const hidden = Object.keys(SUPPORTED_LANGUAGES).filter(
      (code) => !offered.some((l) => l.code === code),
    );
    expect(hidden).toHaveLength(Object.keys(SUPPORTED_LANGUAGES).length - 5);
    for (const code of hidden) {
      expect(coverage[code] ?? 0, `${code} has a translation`).toBeLessThan(
        0.5,
      );
    }
  });

  it("marks every offered language except English as partly translated", () => {
    renderProvider();
    for (const lang of offered) {
      expect(lang.partlyTranslated, lang.code).toBe(lang.code !== "en");
    }
  });

  it("shows five entries in the menu, each non-English one marked in its own language", () => {
    renderProvider(<LanguageSelector variant="compact" />);
    fireEvent.click(screen.getByRole("button", { name: /select language/i }));
    const entries = screen
      .getAllByRole("button")
      .filter((b) => /Switch to /.test(b.getAttribute("aria-label") || ""));
    expect(entries).toHaveLength(5);
    const marks = {
      es: "Traducción parcial",
      tl: "Bahagyang naisalin",
      vi: "Dịch một phần",
      ko: "일부 번역됨",
    };
    for (const text of Object.values(marks)) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.queryByText("Partly translated")).toBeNull();
  });

  it("no longer claims dozens of languages", () => {
    renderProvider(<LanguageSelector variant="compact" />);
    fireEvent.click(screen.getByRole("button", { name: /select language/i }));
    expect(document.body.textContent).not.toMatch(/\b\d{2}\+/);
    expect(document.body.textContent).not.toMatch(/languages supported/i);
  });
});

describe("which language the page uses", () => {
  it("a browser language without a translation never selects it", () => {
    Object.defineProperty(navigator, "language", {
      value: "ar-SA",
      configurable: true,
    });
    renderProvider();
    expect(seen.language).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("a browser language with a translation still selects it", () => {
    Object.defineProperty(navigator, "language", {
      value: "es-MX",
      configurable: true,
    });
    renderProvider();
    expect(seen.language).toBe("es");
    expect(document.documentElement.lang).toBe("es");
  });

  it("someone who saved a hidden language sees English, lang en, left to right", () => {
    Object.defineProperty(navigator, "language", {
      value: "en-US",
      configurable: true,
    });
    localStorage.setItem("vetrate_language", "fa");
    renderProvider();
    expect(seen.language).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
    expect(localStorage.getItem("vetrate_language")).toBe("fa");
  });

  it("the saved hidden language still gets the crisis message in that language", () => {
    localStorage.setItem("vetrate_language", "ar");
    renderProvider();
    expect(seen.crisisLanguage).toBe("ar");
    expect(seen.t("crisisModal", "severityCritical")).toBe(
      multilingualTone.languages.ar.crisis_message,
    );
    expect(seen.t("header", "title")).toBe(APP_TRANSLATIONS.header.title.en);
  });

  it("a saved translated language is unchanged", () => {
    localStorage.setItem("vetrate_language", "ko");
    renderProvider();
    expect(seen.language).toBe("ko");
    expect(seen.crisisLanguage).toBe("ko");
    expect(seen.t("crisisModal", "severityCritical")).toBe(
      APP_TRANSLATIONS.crisisModal.severityCritical.ko,
    );
  });

  it("choosing a hidden language is refused", () => {
    renderProvider();
    seen.setLanguage("fa");
    expect(localStorage.getItem("vetrate_language")).toBeNull();
    expect(document.documentElement.dir).toBe("ltr");
  });
});

describe("crisis data is untouched by hiding languages", () => {
  const languages = Object.entries(multilingualTone.languages);

  it("keeps a crisis message for every language that has one (40 today)", () => {
    const withMessage = languages.filter(([, v]) => v.crisis_message);
    expect(withMessage.length).toBeGreaterThanOrEqual(40);
    for (const [code, v] of withMessage) {
      expect(v.crisis_message, code).toMatch(/9-8-8|988/);
    }
  });

  it("keeps crisis keywords for every language that has them (28 groups today)", () => {
    const groups = Object.entries(multilingualTone.crisis_keywords);
    expect(groups.length).toBeGreaterThanOrEqual(28);
    for (const [code, words] of groups) {
      expect(words.length, code).toBeGreaterThan(0);
    }
  });

  it("detects a hidden language's crisis keyword whatever language is selected", () => {
    localStorage.setItem("vetrate_language", "es");
    renderProvider();
    for (const [code, words] of Object.entries(
      multilingualTone.crisis_keywords,
    )) {
      expect(
        detectMultilingualCrisis(words[0]).detected,
        `keyword for ${code}`,
      ).toBe(true);
    }
  });
});
