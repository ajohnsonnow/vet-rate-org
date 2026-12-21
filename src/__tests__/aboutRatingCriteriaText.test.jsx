import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { CODES_WITHOUT_ENTRY } from "../../scripts/rating-criteria/exceptions.mjs";
import { APP_TRANSLATIONS } from "../i18n/translations";
import {
  KEY_REGULATIONS_SUMMARY,
  VET_RATE_APP_CONTEXT,
} from "../utils/aiSystemPrompts";
import AboutUs from "../components/AboutUs.jsx";
import { LanguageProvider } from "../contexts/LanguageContext.jsx";
import { ThemeProvider } from "../contexts/ThemeContext.jsx";

const { about } = APP_TRANSLATIONS;

const LANGUAGES = ["en", "es", "tl", "vi", "ko"];

describe("About page: what was checked in the rating criteria", () => {
  it.each(LANGUAGES)(
    "%s makes no 100% claim and names the regulation and its date",
    (lang) => {
      const text = `${about.ratingCriteriaValidated[lang]} ${about.ratingCriteriaDesc[lang]}`;
      expect(text).not.toContain("100%");
      expect(text).toContain("38 CFR");
      expect(text).toContain("2026");
    },
  );

  it.each(LANGUAGES)("%s names the codes the app does not have", (lang) => {
    for (const code of Object.keys(CODES_WITHOUT_ENTRY))
      expect(about.cfrPart4Desc[lang]).toContain(code);
  });

  it.each(LANGUAGES)("%s does not call the whole database verified", (lang) => {
    const text = [
      about.dataSourcesIntro,
      about.cfrPart3Verified,
      about.cfrPart3Desc,
      about.cfrPart4Verified,
      about.cfrPart4Desc,
    ]
      .map((t) => t[lang])
      .join(" ");
    expect(text).not.toMatch(
      /validated|verified|cross-referenced|every diagnostic|validada|verificado|na-validate|xác (thực|minh)|검증/i,
    );
  });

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

describe("other places that say what was checked", () => {
  const texts = {
    "README.md": readFileSync("README.md", "utf8"),
    "docs/index.md": readFileSync("docs/index.md", "utf8"),
    "docs/search/rating-criteria.md": readFileSync(
      "docs/search/rating-criteria.md",
      "utf8",
    ),
    "AI app context": VET_RATE_APP_CONTEXT,
    "AI regulations summary": KEY_REGULATIONS_SUMMARY,
    "AI chat": readFileSync("src/components/AIAssistant.jsx", "utf8"),
  };

  it.each(Object.keys(texts))("%s makes no old claim", (name) => {
    expect(texts[name]).not.toMatch(
      /fully validated|100% Rating Criteria|validated:?\*{0,2} January 2026|validation:?\*{0,2} January 2026/i,
    );
    expect(texts[name]).toContain("December 19, 2026");
  });
});

describe("every other page that counts the conditions says what was compared", () => {
  const SAYS_VALIDATED =
    /validated (conditions|VA |against|rating)|ecfr validated|verified against 38|validating|Validated Conditions|\*\*Data Validation\*\*/i;
  const pages = [
    "README.md",
    "AGENTIC_VALUE_PROPOSITION.md",
    "docs/AI_ASSISTANT_NAVIGATOR.md",
    "public/faq.html",
    "public/support.html",
    "src/components/AIAssistant.jsx",
    "src/data/dynamicCopy.json",
    "src/utils/changelogGenerator.js",
    "scripts/update-docs.js",
    "scripts/update-stats.js",
  ];

  it.each(pages)("%s does not call the conditions validated", (page) => {
    expect(readFileSync(page, "utf8")).not.toMatch(SAYS_VALIDATED);
  });

  it.each([
    "README.md",
    "AGENTIC_VALUE_PROPOSITION.md",
    "docs/AI_ASSISTANT_NAVIGATOR.md",
    "public/faq.html",
    "public/support.html",
  ])("%s gives the date of the comparison", (page) => {
    expect(readFileSync(page, "utf8")).toMatch(
      /(July 2026 text|2026-12-19|December 19, 2026)/,
    );
  });
});
