/**
 * Split src/i18n/translations.js (the source of truth, one { en, es, … } leaf
 * per string) into the files the app loads:
 *
 *   src/generated/i18n/en.json         English, on the first screen
 *   src/generated/i18n/crisis.json     crisis, 988 and Quick Exit strings in
 *                                      every language, on the first screen
 *   src/generated/i18n/meta.json       how much of each language is translated,
 *                                      and its "partly translated" label
 *   src/generated/i18n/lang/<code>.json  one file per other language, loaded
 *                                      when that language is chosen
 *
 * All five languages together are about 220 kB compressed; English alone is
 * about 55 kB. Edit translations.js, never these files: the build runs this
 * script, and src/__tests__/i18n/generatedLocales.test.js fails when they
 * are stale.
 *
 * Run: npm run generate-locales
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(root, "src/i18n/translations.js");
export const OUT_DIR = join(root, "src/generated/i18n");

// Whole sections that are crisis text, plus any string whose key or English
// text is about the crisis line, 988, Quick Exit or the panic key.
const CRISIS_SECTIONS = new Set(["crisisModal", "crisis"]);
const CRISIS_TEXT = /crisis|988|quick ?exit|veterans crisis line|suicid|panic/i;

const isCrisisLeaf = (section, key, leaf) =>
  CRISIS_SECTIONS.has(section) ||
  CRISIS_TEXT.test(key) ||
  CRISIS_TEXT.test(leaf.en);

const hasText = (value) => typeof value === "string" && value.trim() !== "";

function assertLeaf(section, key, leaf) {
  if (!leaf || typeof leaf !== "object" || typeof leaf.en !== "string") {
    throw new Error(
      `translations.js: ${section}.${key} is not a { en: "…" } leaf`,
    );
  }
}

function setIn(target, [first, ...rest], value) {
  if (rest.length === 0) {
    target[first] = value;
    return;
  }
  target[first] ??= {};
  setIn(target[first], rest, value);
}

function addLeaf(acc, section, key, leaf) {
  assertLeaf(section, key, leaf);
  acc.total += 1;
  setIn(acc.en, [section, key], leaf.en);
  if (isCrisisLeaf(section, key, leaf)) setIn(acc.crisis, [section, key], leaf);
  for (const [code, value] of Object.entries(leaf)) {
    if (!hasText(value)) continue;
    acc.counts[code] = (acc.counts[code] || 0) + 1;
    if (code !== "en") setIn(acc.byLanguage, [code, section, key], value);
  }
}

/** Every file this script writes, as { relativePath: data }. */
export function buildLocales(translations) {
  const acc = { en: {}, crisis: {}, byLanguage: {}, counts: {}, total: 0 };
  for (const [section, keys] of Object.entries(translations)) {
    acc.en[section] = {};
    for (const [key, leaf] of Object.entries(keys)) {
      addLeaf(acc, section, key, leaf);
    }
  }

  const coverage = Object.fromEntries(
    Object.keys(acc.counts)
      .sort()
      .map((code) => [code, code === "en" ? 1 : acc.counts[code] / acc.total]),
  );
  const files = {
    "en.json": acc.en,
    "crisis.json": acc.crisis,
    "meta.json": {
      coverage,
      partlyTranslated: translations.language?.partlyTranslated ?? {},
    },
  };
  for (const [code, data] of Object.entries(acc.byLanguage)) {
    files[`lang/${code}.json`] = data;
  }
  return files;
}

export const serialize = (data) => `${JSON.stringify(data, null, 2)}\n`;

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { APP_TRANSLATIONS } = await import(pathToFileURL(SOURCE).href);
  const files = buildLocales(APP_TRANSLATIONS);
  mkdirSync(join(OUT_DIR, "lang"), { recursive: true });
  for (const stale of readdirSync(join(OUT_DIR, "lang"))) {
    if (!files[`lang/${stale}`]) rmSync(join(OUT_DIR, "lang", stale));
  }
  for (const [file, data] of Object.entries(files)) {
    writeFileSync(join(OUT_DIR, file), serialize(data));
  }
  process.stdout.write(
    `Generated src/generated/i18n: ${Object.keys(files).join(", ")}\n`,
  );
}
