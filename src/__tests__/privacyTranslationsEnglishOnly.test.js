import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { APP_TRANSLATIONS } from "../i18n/translations.js";

// Privacy-claim strings whose English was corrected stay English-only until a
// native speaker reviews the new wording; the old translations repeat the
// claim that was false. Missing languages fall back to English.
const ENGLISH_ONLY_PRIVACY_KEYS = [
  ["myPacketSection", "profileDescription"],
  ["formsHelper", "footerPrivacy"],
];

describe("corrected privacy strings are English-only", () => {
  it.each(ENGLISH_ONLY_PRIVACY_KEYS)(
    "%s.%s has no stale translation",
    (section, key) => {
      const entry = APP_TRANSLATIONS[section]?.[key];
      expect(entry, `${section}.${key} is missing`).toBeDefined();
      expect(typeof entry.en).toBe("string");
      for (const lang of ["es", "tl", "vi", "ko"]) {
        expect(
          entry[lang],
          `${section}.${key}.${lang} needs native review before it returns`,
        ).toBeUndefined();
      }
    },
  );
});

describe("Terms acceptance screen", () => {
  it("shows the same effective date as the Terms page", () => {
    const root = process.cwd();
    const html = readFileSync(
      join(root, "public/terms-of-service.html"),
      "utf8",
    );
    const modal = readFileSync(
      join(root, "src/components/TermsOfServiceModal.jsx"),
      "utf8",
    );
    const pageDate = html.match(/Effective: ([A-Z][a-z]+ \d{1,2}, \d{4})/)?.[1];
    const modalDate = modal.match(
      /Effective Date: ([A-Z][a-z]+ \d{1,2}, \d{4})/,
    )?.[1];
    expect(pageDate).toBeDefined();
    expect(modalDate).toBe(pageDate);
  });
});
