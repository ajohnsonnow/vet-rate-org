import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { APP_TRANSLATIONS } from "../../contexts/LanguageContext";

/**
 * The app has not been audited to a conformance level and has known gaps, so
 * nothing the visitor can read may claim WCAG or Section 508 compliance. The
 * accessibility menu says what is true instead: the app works toward
 * WCAG 2.2 AA and has known gaps.
 */

const ROOT = process.cwd();

const CLAIMS = [
  /WCAG[^\n]{0,40}\bcompli(?:ant|ance)\b/i,
  /\bcompli(?:ant|ance)\b[^\n]{0,20}WCAG/i,
  /508[^\n]{0,30}\bcompli(?:ant|ance)\b/i,
  /\bcompli(?:ant|ance)\b[^\n]{0,30}508/i,
  /WCAG[^\n]{0,20}AAA[^\n]{0,20}\bcompli/i,
  // "meets WCAG AA standards" claims conformance too
  /\bmeet(?:s|ing)?\s+(?:the\s+)?(?:WCAG|508)/i,
  // Translated forms of "compliant" next to the standards
  /(?:cumple|준수|tuân thủ)[^\n]{0,30}(?:508|WCAG)/i,
  /(?:508|WCAG)[^\n]{0,30}(?:cumple|준수|tuân thủ)/i,
];

const publicHtml = readdirSync(join(ROOT, "public"))
  .filter((name) => name.endsWith(".html"))
  .map((name) => join("public", name));

// Comments in the source count too: they are read as the project's own claim.
// vaGovRatingParser.js is left out: it matches the text of VA.gov pages and
// has a pattern for their "508 compliance" notice, which is not a claim.
function sourceFiles(dir) {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const rel = join(dir, name);
    if (statSync(join(ROOT, rel)).isDirectory()) {
      return name === "__tests__" ? [] : sourceFiles(rel);
    }
    const skip = rel === join("src", "utils", "vaGovRatingParser.js");
    return /\.(jsx?|css)$/.test(name) && !/\.test\./.test(name) && !skip
      ? [rel]
      : [];
  });
}

const FILES = ["README.md", "index.html", ...sourceFiles("src"), ...publicHtml];

function claimsIn(text) {
  return text
    .split("\n")
    .flatMap((line, i) =>
      CLAIMS.some((re) => re.test(line)) ? [`${i + 1}: ${line.trim()}`] : [],
    );
}

describe("no accessibility conformance claims", () => {
  it.each(FILES)("%s makes none", (file) => {
    const found = claimsIn(readFileSync(join(ROOT, file), "utf8"));
    expect(found).toEqual([]);
  });

  it("no translated string in any language makes one", () => {
    const found = [];
    const visit = (node, path) => {
      if (!node || typeof node !== "object") return;
      if (typeof node.en === "string") {
        for (const [code, value] of Object.entries(node)) {
          if (
            typeof value === "string" &&
            CLAIMS.some((re) => re.test(value))
          ) {
            found.push(`${path}.${code}: ${value}`);
          }
        }
        return;
      }
      for (const [key, child] of Object.entries(node)) {
        visit(child, path ? `${path}.${key}` : key);
      }
    };
    visit(APP_TRANSLATIONS, "");
    expect(found).toEqual([]);
  });

  it("the accessibility menu states in all five languages that it works toward WCAG 2.2 AA", () => {
    for (const key of ["complianceNote", "complianceFooter"]) {
      for (const code of ["en", "es", "tl", "vi", "ko"]) {
        expect(
          APP_TRANSLATIONS.accessibility[key][code],
          `${key}.${code}`,
        ).toContain("WCAG 2.2 AA");
      }
    }
    expect(APP_TRANSLATIONS.accessibility.complianceFooter.en).toMatch(
      /known gaps/i,
    );
  });
});
