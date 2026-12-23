/**
 * Vet-Rate.org - Language Context
 * Full app-wide language switching with native language UI + English form submission
 *
 * Offers: English (en), Spanish (es), Tagalog (tl), Vietnamese (vi), Korean (ko).
 * The menu is built from the translation coverage that
 * scripts/generate-locales.mjs writes to src/generated/i18n/meta.json: a
 * language appears only if enough of src/i18n/translations.js is translated
 * into it. SUPPORTED_LANGUAGES lists more, because crisis messages and
 * keywords (multilingualTone.json) exist for each of those.
 *
 * English and the crisis strings (every language) ship with the first screen;
 * each other language loads when it is chosen. scripts/generate-locales.mjs
 * splits src/i18n/translations.js into those files.
 *
 * All VA forms are still generated and submitted in English (VA requirement).
 */

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import EN_STRINGS from "../generated/i18n/en.json";
import CRISIS_STRINGS from "../generated/i18n/crisis.json";
import LOCALE_META from "../generated/i18n/meta.json";
import multilingualTone from "../config/multilingualTone.json";

// Storage key for language preference
const LANGUAGE_STORAGE_KEY = "vetrate_language";

// A language "has a translation" when it supplies at least this share of the
// translation leaves (see scripts/generate-locales.mjs).
const MIN_TRANSLATION_COVERAGE = 0.5;

// Supported languages with metadata
// Organized by veteran population significance and military service rates
export const SUPPORTED_LANGUAGES = {
  // === PRIMARY LANGUAGES ===
  en: {
    code: "en",
    name: "English",
    nativeName: "English",
    flag: "🇺🇸",
    direction: "ltr",
    voiceCode: "en-US",
    region: "primary",
  },
  es: {
    code: "es",
    name: "Spanish",
    nativeName: "Español",
    flag: "🇲🇽",
    direction: "ltr",
    voiceCode: "es-MX",
    region: "primary",
  },

  // === PACIFIC ISLANDER (Highest per-capita military service!) ===
  ch: {
    code: "ch",
    name: "Chamorro",
    nativeName: "Chamoru",
    flag: "🇬🇺",
    direction: "ltr",
    voiceCode: "en-US", // Fallback
    region: "pacific",
    note: "Guam has the highest per-capita military service rate in the US",
  },
  sm: {
    code: "sm",
    name: "Samoan",
    nativeName: "Gagana Sāmoa",
    flag: "🇦🇸",
    direction: "ltr",
    voiceCode: "en-US", // Fallback
    region: "pacific",
    note: "American Samoa has extremely high military enlistment",
  },
  haw: {
    code: "haw",
    name: "Hawaiian",
    nativeName: "ʻŌlelo Hawaiʻi",
    flag: "🌺",
    direction: "ltr",
    voiceCode: "en-US",
    region: "pacific",
  },
  to: {
    code: "to",
    name: "Tongan",
    nativeName: "Lea Faka-Tonga",
    flag: "🇹🇴",
    direction: "ltr",
    voiceCode: "en-US",
    region: "pacific",
  },

  // === ASIAN LANGUAGES ===
  tl: {
    code: "tl",
    name: "Tagalog",
    nativeName: "Tagalog",
    flag: "🇵🇭",
    direction: "ltr",
    voiceCode: "fil-PH",
    region: "asian",
  },
  vi: {
    code: "vi",
    name: "Vietnamese",
    nativeName: "Tiếng Việt",
    flag: "🇻🇳",
    direction: "ltr",
    voiceCode: "vi-VN",
    region: "asian",
  },
  ko: {
    code: "ko",
    name: "Korean",
    nativeName: "한국어",
    flag: "🇰🇷",
    direction: "ltr",
    voiceCode: "ko-KR",
    region: "asian",
  },
  zh: {
    code: "zh",
    name: "Chinese (Mandarin)",
    nativeName: "中文",
    flag: "🇨🇳",
    direction: "ltr",
    voiceCode: "zh-CN",
    region: "asian",
  },
  ja: {
    code: "ja",
    name: "Japanese",
    nativeName: "日本語",
    flag: "🇯🇵",
    direction: "ltr",
    voiceCode: "ja-JP",
    region: "asian",
  },
  hmn: {
    code: "hmn",
    name: "Hmong",
    nativeName: "Hmoob",
    flag: "🏔️",
    direction: "ltr",
    voiceCode: "en-US",
    region: "asian",
    note: "Significant veteran community from Vietnam War era",
  },
  th: {
    code: "th",
    name: "Thai",
    nativeName: "ภาษาไทย",
    flag: "🇹🇭",
    direction: "ltr",
    voiceCode: "th-TH",
    region: "asian",
  },
  km: {
    code: "km",
    name: "Khmer",
    nativeName: "ភាសាខ្មែរ",
    flag: "🇰🇭",
    direction: "ltr",
    voiceCode: "km-KH",
    region: "asian",
  },
  lo: {
    code: "lo",
    name: "Lao",
    nativeName: "ພາສາລາວ",
    flag: "🇱🇦",
    direction: "ltr",
    voiceCode: "lo-LA",
    region: "asian",
  },
  hi: {
    code: "hi",
    name: "Hindi",
    nativeName: "हिन्दी",
    flag: "🇮🇳",
    direction: "ltr",
    voiceCode: "hi-IN",
    region: "asian",
  },
  pa: {
    code: "pa",
    name: "Punjabi",
    nativeName: "ਪੰਜਾਬੀ",
    flag: "🇮🇳",
    direction: "ltr",
    voiceCode: "pa-IN",
    region: "asian",
  },

  // === AFRICAN LANGUAGES ===
  am: {
    code: "am",
    name: "Amharic",
    nativeName: "አማርኛ",
    flag: "🇪🇹",
    direction: "ltr",
    voiceCode: "am-ET",
    region: "african",
  },
  so: {
    code: "so",
    name: "Somali",
    nativeName: "Soomaali",
    flag: "🇸🇴",
    direction: "ltr",
    voiceCode: "so-SO",
    region: "african",
    note: "Significant refugee-veteran population",
  },
  sw: {
    code: "sw",
    name: "Swahili",
    nativeName: "Kiswahili",
    flag: "🇰🇪",
    direction: "ltr",
    voiceCode: "sw-KE",
    region: "african",
  },
  ha: {
    code: "ha",
    name: "Hausa",
    nativeName: "Hausa",
    flag: "🇳🇬",
    direction: "ltr",
    voiceCode: "ha-NG",
    region: "african",
  },
  yo: {
    code: "yo",
    name: "Yoruba",
    nativeName: "Yorùbá",
    flag: "🇳🇬",
    direction: "ltr",
    voiceCode: "yo-NG",
    region: "african",
  },
  ig: {
    code: "ig",
    name: "Igbo",
    nativeName: "Igbo",
    flag: "🇳🇬",
    direction: "ltr",
    voiceCode: "ig-NG",
    region: "african",
  },
  zu: {
    code: "zu",
    name: "Zulu",
    nativeName: "isiZulu",
    flag: "🇿🇦",
    direction: "ltr",
    voiceCode: "zu-ZA",
    region: "african",
  },
  xh: {
    code: "xh",
    name: "Xhosa",
    nativeName: "isiXhosa",
    flag: "🇿🇦",
    direction: "ltr",
    voiceCode: "xh-ZA",
    region: "african",
  },

  // === MIDDLE EASTERN / ARABIC ===
  ar: {
    code: "ar",
    name: "Arabic",
    nativeName: "العربية",
    flag: "🇸🇦",
    direction: "rtl",
    voiceCode: "ar-SA",
    region: "middle-eastern",
  },
  fa: {
    code: "fa",
    name: "Farsi (Persian)",
    nativeName: "فارسی",
    flag: "🇮🇷",
    direction: "rtl",
    voiceCode: "fa-IR",
    region: "middle-eastern",
  },
  prs: {
    code: "prs",
    name: "Dari",
    nativeName: "دری",
    flag: "🇦🇫",
    direction: "rtl",
    voiceCode: "fa-AF",
    region: "middle-eastern",
    note: "Afghan interpreters and SIV holders",
  },
  ps: {
    code: "ps",
    name: "Pashto",
    nativeName: "پښتو",
    flag: "🇦🇫",
    direction: "rtl",
    voiceCode: "ps-AF",
    region: "middle-eastern",
    note: "Afghan interpreters and SIV holders",
  },

  // === NATIVE AMERICAN (Honoring Code Talker Heritage) ===
  nv: {
    code: "nv",
    name: "Navajo (Diné)",
    nativeName: "Diné bizaad",
    flag: "🏜️",
    direction: "ltr",
    voiceCode: "en-US",
    region: "native-american",
    note: "Honoring the Navajo Code Talkers legacy",
  },
  chr: {
    code: "chr",
    name: "Cherokee",
    nativeName: "ᏣᎳᎩ",
    flag: "🪶",
    direction: "ltr",
    voiceCode: "en-US",
    region: "native-american",
  },
  lkt: {
    code: "lkt",
    name: "Lakota",
    nativeName: "Lakȟótiyapi",
    flag: "🦅",
    direction: "ltr",
    voiceCode: "en-US",
    region: "native-american",
  },

  // === CARIBBEAN ===
  ht: {
    code: "ht",
    name: "Haitian Creole",
    nativeName: "Kreyòl Ayisyen",
    flag: "🇭🇹",
    direction: "ltr",
    voiceCode: "ht-HT",
    region: "caribbean",
  },

  // === EUROPEAN ===
  de: {
    code: "de",
    name: "German",
    nativeName: "Deutsch",
    flag: "🇩🇪",
    direction: "ltr",
    voiceCode: "de-DE",
    region: "european",
  },
  fr: {
    code: "fr",
    name: "French",
    nativeName: "Français",
    flag: "🇫🇷",
    direction: "ltr",
    voiceCode: "fr-FR",
    region: "european",
  },
  pt: {
    code: "pt",
    name: "Portuguese",
    nativeName: "Português",
    flag: "🇧🇷",
    direction: "ltr",
    voiceCode: "pt-BR",
    region: "european",
  },
  ru: {
    code: "ru",
    name: "Russian",
    nativeName: "Русский",
    flag: "🇷🇺",
    direction: "ltr",
    voiceCode: "ru-RU",
    region: "european",
  },
  pl: {
    code: "pl",
    name: "Polish",
    nativeName: "Polski",
    flag: "🇵🇱",
    direction: "ltr",
    voiceCode: "pl-PL",
    region: "european",
  },
  it: {
    code: "it",
    name: "Italian",
    nativeName: "Italiano",
    flag: "🇮🇹",
    direction: "ltr",
    voiceCode: "it-IT",
    region: "european",
  },
  uk: {
    code: "uk",
    name: "Ukrainian",
    nativeName: "Українська",
    flag: "🇺🇦",
    direction: "ltr",
    voiceCode: "uk-UA",
    region: "european",
  },
  ro: {
    code: "ro",
    name: "Romanian",
    nativeName: "Română",
    flag: "🇷🇴",
    direction: "ltr",
    voiceCode: "ro-RO",
    region: "european",
    note: "NATO coalition partner - Afghanistan & Iraq operations",
  },
  cs: {
    code: "cs",
    name: "Czech",
    nativeName: "Čeština",
    flag: "🇨🇿",
    direction: "ltr",
    voiceCode: "cs-CZ",
    region: "european",
    note: "NATO coalition partner",
  },
  sk: {
    code: "sk",
    name: "Slovak",
    nativeName: "Slovenčina",
    flag: "🇸🇰",
    direction: "ltr",
    voiceCode: "sk-SK",
    region: "european",
    note: "NATO coalition partner",
  },
  bg: {
    code: "bg",
    name: "Bulgarian",
    nativeName: "Български",
    flag: "🇧🇬",
    direction: "ltr",
    voiceCode: "bg-BG",
    region: "european",
    note: "NATO coalition partner",
  },
  sq: {
    code: "sq",
    name: "Albanian",
    nativeName: "Shqip",
    flag: "🇦🇱",
    direction: "ltr",
    voiceCode: "sq-AL",
    region: "european",
    note: "NATO coalition partner",
  },
  ka: {
    code: "ka",
    name: "Georgian",
    nativeName: "ქართული",
    flag: "🇬🇪",
    direction: "ltr",
    voiceCode: "ka-GE",
    region: "european",
    note: "Coalition partner in Afghanistan & Iraq",
  },
  hr: {
    code: "hr",
    name: "Croatian",
    nativeName: "Hrvatski",
    flag: "🇭🇷",
    direction: "ltr",
    voiceCode: "hr-HR",
    region: "european",
    note: "NATO coalition partner",
  },
  sr: {
    code: "sr",
    name: "Serbian",
    nativeName: "Српски",
    flag: "🇷🇸",
    direction: "ltr",
    voiceCode: "sr-RS",
    region: "european",
  },
  bs: {
    code: "bs",
    name: "Bosnian",
    nativeName: "Bosanski",
    flag: "🇧🇦",
    direction: "ltr",
    voiceCode: "bs-BA",
    region: "european",
  },
  mk: {
    code: "mk",
    name: "Macedonian",
    nativeName: "Македонски",
    flag: "🇲🇰",
    direction: "ltr",
    voiceCode: "mk-MK",
    region: "european",
    note: "NATO coalition partner",
  },
  et: {
    code: "et",
    name: "Estonian",
    nativeName: "Eesti",
    flag: "🇪🇪",
    direction: "ltr",
    voiceCode: "et-EE",
    region: "european",
    note: "NATO coalition partner",
  },
  lv: {
    code: "lv",
    name: "Latvian",
    nativeName: "Latviešu",
    flag: "🇱🇻",
    direction: "ltr",
    voiceCode: "lv-LV",
    region: "european",
    note: "NATO coalition partner",
  },
  lt: {
    code: "lt",
    name: "Lithuanian",
    nativeName: "Lietuvių",
    flag: "🇱🇹",
    direction: "ltr",
    voiceCode: "lt-LT",
    region: "european",
    note: "NATO coalition partner",
  },
  da: {
    code: "da",
    name: "Danish",
    nativeName: "Dansk",
    flag: "🇩🇰",
    direction: "ltr",
    voiceCode: "da-DK",
    region: "european",
    note: "NATO coalition partner - significant Afghanistan presence",
  },
  no: {
    code: "no",
    name: "Norwegian",
    nativeName: "Norsk",
    flag: "🇳🇴",
    direction: "ltr",
    voiceCode: "no-NO",
    region: "european",
    note: "NATO coalition partner",
  },
  sv: {
    code: "sv",
    name: "Swedish",
    nativeName: "Svenska",
    flag: "🇸🇪",
    direction: "ltr",
    voiceCode: "sv-SE",
    region: "european",
    note: "Coalition partner in Afghanistan",
  },
  fi: {
    code: "fi",
    name: "Finnish",
    nativeName: "Suomi",
    flag: "🇫🇮",
    direction: "ltr",
    voiceCode: "fi-FI",
    region: "european",
    note: "Coalition partner in Afghanistan",
  },
  nl: {
    code: "nl",
    name: "Dutch",
    nativeName: "Nederlands",
    flag: "🇳🇱",
    direction: "ltr",
    voiceCode: "nl-NL",
    region: "european",
    note: "NATO coalition partner",
  },
  el: {
    code: "el",
    name: "Greek",
    nativeName: "Ελληνικά",
    flag: "🇬🇷",
    direction: "ltr",
    voiceCode: "el-GR",
    region: "european",
    note: "NATO coalition partner",
  },
  tr: {
    code: "tr",
    name: "Turkish",
    nativeName: "Türkçe",
    flag: "🇹🇷",
    direction: "ltr",
    voiceCode: "tr-TR",
    region: "european",
    note: "NATO coalition partner",
  },
  hu: {
    code: "hu",
    name: "Hungarian",
    nativeName: "Magyar",
    flag: "🇭🇺",
    direction: "ltr",
    voiceCode: "hu-HU",
    region: "european",
    note: "NATO coalition partner",
  },
  sl: {
    code: "sl",
    name: "Slovenian",
    nativeName: "Slovenščina",
    flag: "🇸🇮",
    direction: "ltr",
    voiceCode: "sl-SI",
    region: "european",
    note: "NATO coalition partner",
  },
};

const LOCALE_FILES = import.meta.glob("../generated/i18n/lang/*.json", {
  import: "default",
});
const localeCache = { en: EN_STRINGS };
const localePending = {};

/** The strings for `code`, loading its file the first time. */
export function loadLocale(code) {
  if (localeCache[code]) return Promise.resolve(localeCache[code]);
  const load = LOCALE_FILES[`../generated/i18n/lang/${code}.json`];
  if (!load) {
    return Promise.reject(new Error(`No translation file for "${code}"`));
  }
  localePending[code] ??= load().then(
    (strings) => {
      localeCache[code] = strings;
      delete localePending[code];
      return strings;
    },
    (err) => {
      delete localePending[code];
      throw err;
    },
  );
  return localePending[code];
}

// Share of translation leaves that each language has a non-empty value for,
// worked out at build time. English is the source, so it is always 1.
export function getLanguageCoverage() {
  return LOCALE_META.coverage;
}

// The label for a language that is only partly translated, in that language
// where the data has a string for it, otherwise in English.
function partlyTranslatedLabel(code) {
  const labels = LOCALE_META.partlyTranslated;
  return labels?.[code] || labels?.en || "";
}

let offeredLanguages = null;
export function getOfferedLanguages() {
  if (offeredLanguages) return offeredLanguages;
  const coverage = getLanguageCoverage();
  offeredLanguages = Object.values(SUPPORTED_LANGUAGES)
    .filter((lang) => (coverage[lang.code] ?? 0) >= MIN_TRANSLATION_COVERAGE)
    .map((lang) => {
      const partly = coverage[lang.code] < 1;
      return {
        ...lang,
        partlyTranslated: partly,
        partlyTranslatedLabel: partly ? partlyTranslatedLabel(lang.code) : "",
      };
    });
  return offeredLanguages;
}

const isOfferedLanguage = (code) =>
  getOfferedLanguages().some((lang) => lang.code === code);

// Resolve dot-notation format: t('section.key') or t('section.key', { params })
// into { section, actualKey, interpolationParams }.
function resolveSectionAndKey(sectionOrPath, keyOrParams, params) {
  let section = sectionOrPath;
  let actualKey = keyOrParams;
  let interpolationParams = params;

  if (typeof sectionOrPath === "string" && sectionOrPath.includes(".")) {
    // Check if second param is interpolation object (not a string key)
    if (
      keyOrParams === undefined ||
      (typeof keyOrParams === "object" && keyOrParams !== null)
    ) {
      const parts = sectionOrPath.split(".");
      section = parts[0];
      actualKey = parts.slice(1).join("."); // Support nested keys like 'section.sub.key'
      interpolationParams = keyOrParams; // Second param is interpolation params
    }
  }

  return { section, actualKey, interpolationParams };
}

// Resolve a section/key lookup (with dot-notation support and interpolation)
// for the given language. Pure/hook-free so it can be extracted out of the
// t() useCallback body.
const CRISIS_BODY_KEYS = new Set([
  "severityCritical",
  "severityHigh",
  "severityMedium",
]);

// The crisis modal follows the language the person saved even when that
// language is not offered (it then shows English), so the crisis message is
// never lost by hiding a language. Its body falls back to the crisis message
// in multilingualTone.json for that language.
function resolveCrisisText(keyData, key, language, crisisLanguage) {
  const own = keyData[crisisLanguage];
  if (own) return { text: own, lang: crisisLanguage };
  const message = CRISIS_BODY_KEYS.has(key)
    ? multilingualTone.languages[crisisLanguage]?.crisis_message
    : undefined;
  if (message) return { text: message, lang: crisisLanguage };
  if (keyData[language]) return { text: keyData[language], lang: language };
  return { text: keyData.en || key, lang: "en" };
}

// The language code a crisis text is written in: the saved language when the
// text exists in it, otherwise the one it falls back to. Marks the text so a
// screen reader pronounces it in that language, not the page's.
function crisisTextLanguage(key, language, crisisLanguage, section) {
  const keyData = CRISIS_STRINGS[section]?.[key];
  if (!keyData) return language;
  if (section === "crisisModal") {
    return resolveCrisisText(keyData, key, language, crisisLanguage).lang;
  }
  return crisisLeafLanguage(keyData, language, crisisLanguage);
}

function crisisLeafLanguage(leaf, language, crisisLanguage) {
  if (leaf[crisisLanguage]) return crisisLanguage;
  if (leaf[language]) return language;
  return "en";
}

function resolveTranslation(
  language,
  crisisLanguage,
  sectionOrPath,
  keyOrParams,
  params,
) {
  const { section, actualKey, interpolationParams } = resolveSectionAndKey(
    sectionOrPath,
    keyOrParams,
    params,
  );

  // Handle empty or invalid keys silently
  if (
    !section ||
    !actualKey ||
    (typeof actualKey === "string" && actualKey.trim() === "")
  ) {
    return actualKey || sectionOrPath || "";
  }

  const sectionData = EN_STRINGS[section];
  if (!sectionData) {
    console.warn(`Translation section not found: ${sectionOrPath}`);
    return typeof actualKey === "string" ? actualKey : sectionOrPath;
  }
  if (!Object.hasOwn(sectionData, actualKey)) {
    console.warn(`Translation key not found: ${section}.${actualKey}`);
    return typeof actualKey === "string" ? actualKey : sectionOrPath;
  }
  // Get translation for current language, fallback to English
  const result =
    section === "crisisModal"
      ? resolveCrisisText(
          CRISIS_STRINGS.crisisModal[actualKey],
          actualKey,
          language,
          crisisLanguage,
        ).text
      : stringFor(language, crisisLanguage, section, actualKey) || actualKey;

  return interpolateParams(result, interpolationParams);
}

// A string in `language`, else English. Every crisis, 988 and Quick Exit
// string comes from the copy that ships in every language, in the crisis
// language, so it never waits for, or falls back with, a language file.
function stringFor(language, crisisLanguage, section, key) {
  const crisisLeaf = CRISIS_STRINGS[section]?.[key];
  if (crisisLeaf) {
    return crisisLeaf[crisisLeafLanguage(crisisLeaf, language, crisisLanguage)];
  }
  return localeCache[language]?.[section]?.[key] || EN_STRINGS[section]?.[key];
}

// Replace {placeholder} with values from params
function interpolateParams(text, params) {
  if (!params || typeof params !== "object") return text;
  let result = text;
  for (const [paramKey, paramValue] of Object.entries(params)) {
    result = result.replace(
      new RegExp(String.raw`\{${paramKey}\}`, "g"),
      String(paramValue),
    );
  }
  return result;
}

// The saved choice, offered or not: a language hidden since it was saved still
// decides the crisis message.
function getSavedLanguage() {
  const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
  return saved && SUPPORTED_LANGUAGES[saved] ? saved : null;
}

function getInitialLanguage() {
  // A saved or browser language only counts when the app is translated into it
  const saved = getSavedLanguage();
  if (saved && isOfferedLanguage(saved)) {
    return saved;
  }
  const browserLang = navigator.language?.split("-")[0];
  if (browserLang && isOfferedLanguage(browserLang)) {
    return browserLang;
  }
  return "en";
}

// Create context
const LanguageContext = createContext(null);

/**
 * useLanguage hook - Access language functionality
 */
export const useOptionalLanguage = () => useContext(LanguageContext);

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return context;
};

// Get translation for a key
// Supports both t('section', 'key') and t('section.key') formats
// Also supports interpolation: t('section.key', { param: value })
function useTranslators(language, crisisLanguage) {
  const t = useCallback(
    (sectionOrPath, keyOrParams, params) =>
      resolveTranslation(
        language,
        crisisLanguage,
        sectionOrPath,
        keyOrParams,
        params,
      ),
    [language, crisisLanguage],
  );
  const crisisTextLang = useCallback(
    (key, section = "crisisModal") =>
      crisisTextLanguage(key, language, crisisLanguage, section),
    [language, crisisLanguage],
  );
  return { t, crisisTextLang };
}

// How long start-up waits for the saved language's file before showing the
// app in English; the file still switches in when it arrives.
export const LOCALE_WAIT_MS = 3000;

/**
 * The language whose strings are on screen (`language`), plus the one being
 * loaded (`pendingLanguage`) and one whose file failed to load
 * (`failedLanguage`). `language` only changes once its strings are here, so
 * the text and the page's lang attribute always agree.
 */
function useLocaleLoading(requested) {
  const [language, setLanguageState] = useState(() =>
    localeCache[requested] ? requested : "en",
  );
  const [pendingLanguage, setPendingLanguage] = useState(() =>
    localeCache[requested] ? null : requested,
  );
  const [failedLanguage, setFailedLanguage] = useState(null);
  // False only while start-up waits for the saved language's file.
  const [startupSettled, setStartupSettled] = useState(
    () => !!localeCache[requested],
  );

  useEffect(() => {
    if (!pendingLanguage) return undefined;
    let current = true;
    loadLocale(pendingLanguage).then(
      () => {
        if (!current) return;
        setLanguageState(pendingLanguage);
        setPendingLanguage(null);
        setStartupSettled(true);
      },
      (err) => {
        console.warn(`Could not load the ${pendingLanguage} strings:`, err);
        if (!current) return;
        setLanguageState("en");
        setFailedLanguage(pendingLanguage);
        setPendingLanguage(null);
        setStartupSettled(true);
      },
    );
    return () => {
      current = false;
    };
  }, [pendingLanguage]);

  useEffect(() => {
    if (startupSettled) return undefined;
    const timer = setTimeout(() => setStartupSettled(true), LOCALE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [startupSettled]);

  const showLanguage = useCallback((code) => {
    setFailedLanguage(null);
    if (localeCache[code]) {
      setLanguageState(code);
      setPendingLanguage(null);
    } else {
      setPendingLanguage(code);
    }
  }, []);

  return {
    language,
    pendingLanguage,
    failedLanguage,
    localeReady: startupSettled,
    showLanguage,
  };
}

// Get all translations for a section
function useSectionGetter(language, crisisLanguage) {
  return useCallback(
    (section) => {
      const result = {};
      for (const key of Object.keys(EN_STRINGS[section] || {})) {
        result[key] = stringFor(language, crisisLanguage, section, key) || key;
      }
      return result;
    },
    [language, crisisLanguage],
  );
}

/**
 * LanguageProvider Component
 * Provides app-wide language switching
 */
export const LanguageProvider = ({ children }) => {
  const [crisisLanguage, setCrisisLanguage] = useState(
    () => getSavedLanguage() || getInitialLanguage(),
  );
  const {
    language,
    pendingLanguage,
    failedLanguage,
    localeReady,
    showLanguage,
  } = useLocaleLoading(getInitialLanguage());

  // The crisis language switches at once; other strings when their file loads.
  const setLanguage = useCallback(
    (newLang) => {
      if (isOfferedLanguage(newLang)) {
        setCrisisLanguage(newLang);
        localStorage.setItem(LANGUAGE_STORAGE_KEY, newLang);
        showLanguage(newLang);
        // eslint-disable-next-line no-console
        console.log(
          `🌐 Language changed to: ${SUPPORTED_LANGUAGES[newLang].nativeName}`,
        );
      }
    },
    [showLanguage],
  );

  const { t, crisisTextLang } = useTranslators(language, crisisLanguage);

  const getSection = useSectionGetter(language, crisisLanguage);

  // Get current language metadata
  const getCurrentLanguage = useCallback(() => {
    return SUPPORTED_LANGUAGES[language];
  }, [language]);

  // Languages the app is translated into (what the menu offers)
  const getAvailableLanguages = useCallback(() => getOfferedLanguages(), []);

  const isEnglish = language === "en";

  // Set document language whenever the strings on screen change language
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = SUPPORTED_LANGUAGES[language].direction;
  }, [language]);

  const value = useMemo(
    () => ({
      language,
      crisisLanguage,
      pendingLanguage,
      failedLanguage,
      localeReady,
      setLanguage,
      t,
      crisisTextLang,
      getSection,
      getCurrentLanguage,
      getAvailableLanguages,
      isEnglish,
      SUPPORTED_LANGUAGES,
    }),
    [
      language,
      crisisLanguage,
      pendingLanguage,
      failedLanguage,
      localeReady,
      setLanguage,
      t,
      crisisTextLang,
      getSection,
      getCurrentLanguage,
      getAvailableLanguages,
      isEnglish,
    ],
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
};

export default LanguageProvider;
