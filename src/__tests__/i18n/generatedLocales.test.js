/**
 * src/generated/i18n/* is written from src/i18n/translations.js by
 * scripts/generate-locales.mjs. This rebuilds them and compares, so an edit
 * to translations.js without a regenerate fails here.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildLocales, serialize } from "../../../scripts/generate-locales.mjs";
import { APP_TRANSLATIONS } from "../../i18n/translations";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const OUT = path.join(ROOT, "src/generated/i18n");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const expected = buildLocales(APP_TRANSLATIONS);

describe("src/generated/i18n", () => {
  it("matches a fresh split of translations.js, file for file", () => {
    const onDisk = [
      ...fs.readdirSync(OUT).filter((f) => f.endsWith(".json")),
      ...fs.readdirSync(path.join(OUT, "lang")).map((f) => `lang/${f}`),
    ].sort();
    expect(onDisk).toEqual(Object.keys(expected).sort());
    for (const [file, data] of Object.entries(expected)) {
      expect(
        fs.readFileSync(path.join(OUT, file), "utf8"),
        `${file} is stale: run npm run generate-locales`,
      ).toBe(serialize(data));
    }
  });

  it("has a file for every translated language", () => {
    for (const code of ["es", "tl", "vi", "ko"]) {
      expect(expected[`lang/${code}.json`], code).toBeDefined();
    }
  });

  it("keeps every crisis, 988 and Quick Exit string in every language", () => {
    const crisis = expected["crisis.json"];
    expect(crisis.crisisModal).toEqual(APP_TRANSLATIONS.crisisModal);
    expect(crisis.crisis).toEqual(APP_TRANSLATIONS.crisis);
    expect(crisis.common.quickExit).toEqual(APP_TRANSLATIONS.common.quickExit);
    expect(crisis.safety.panicKeyInfo).toEqual(
      APP_TRANSLATIONS.safety.panicKeyInfo,
    );
    for (const [section, keys] of Object.entries(APP_TRANSLATIONS)) {
      for (const [key, leaf] of Object.entries(keys)) {
        if (/\b988\b/.test(leaf.en)) {
          expect(crisis[section]?.[key], `${section}.${key}`).toEqual(leaf);
        }
      }
    }
  });

  it("is what the first screen reads, never translations.js itself", () => {
    const context = read("src/contexts/LanguageContext.jsx");
    expect(context).toContain('from "../generated/i18n/en.json"');
    expect(context).toContain('from "../generated/i18n/crisis.json"');
    expect(context).not.toMatch(/from "\.\.\/i18n\/translations"/);
    expect(read("src/App.jsx")).toContain(
      "renderBootScreen(boot, localeReady)",
    );
  });

  it("is rebuilt by every build and before the dev server starts", () => {
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.scripts["generate-locales"]).toBe(
      "node scripts/generate-locales.mjs",
    );
    expect(pkg.scripts.build).toContain("npm run generate-locales");
    expect(pkg.scripts.predev).toContain("npm run generate-locales");
  });
});
