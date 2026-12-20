/**
 * Vet-Rate.org - Tone Mapper
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * 🎭 Compassionate Tone Transformation System
 *
 * Transforms cold, clinical VA jargon into warm, veteran-friendly "Vet-Speak"
 * for the voice engine. This is the heart of the compassionate peer experience.
 */

import toneMap from "../config/toneMap.json";
import multilingualTone from "../config/multilingualTone.json";

/**
 * Apply compassionate tone transformation to text
 * @param {string} text - Raw text from LLM
 * @param {string} sourceModel - Source model (AUDITOR, SCRIBE, RATER)
 * @param {string} langCode - Language code (en, es, tl, vi, ko)
 * @param {string} branch - Military branch for honorific
 * @returns {string} - Transformed text ready for speech
 */
export const applyCompassionateTone = (
  text,
  sourceModel = "GENERAL",
  langCode = "en",
  branch = null,
) => {
  if (!text) return "";

  let processedText = text;

  // 1. Replace technical terms with spoken replacements
  toneMap.mappings.forEach((mapping) => {
    const regex = new RegExp(
      String.raw`\b${escapeRegex(mapping.technical_term)}\b`,
      "gi",
    );
    processedText = processedText.replace(regex, mapping.spoken_replacement);
  });

  // 2. Clean up legal citations for speech
  processedText = cleanCitationsForSpeech(processedText);

  // 3. Clean up abbreviations
  processedText = expandAbbreviationsForSpeech(processedText);

  // 4. Remove symbols that sound awkward when spoken
  processedText = cleanSymbolsForSpeech(processedText);

  // 5. Add conversational anchors based on model
  const starter = getModelStarter(sourceModel);

  // 6. Add branch honorific if applicable
  const honorific = branch ? getBranchHonorific(branch, langCode) : "";

  // Combine: honorific + starter + processed text
  return `${honorific} ${starter} ${processedText}`.trim();
};

/**
 * Escape special regex characters
 * @param {string} str - String to escape
 * @returns {string}
 */
const escapeRegex = (str) => {
  return str.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
};

/**
 * Clean legal citations for natural speech
 * @param {string} text
 * @returns {string}
 */
const cleanCitationsForSpeech = (text) => {
  let cleaned = text;

  // § → "Section"
  cleaned = cleaned.replace(/§\s*/g, "Section ");

  // 38 CFR § 3.309 → "Section 3 point 3 0 9 of the VA regulations"
  cleaned = cleaned.replace(
    /38\s{0,10}CFR\s{0,10}§?\s{0,10}(\d{1,4})\.(\d{1,4})/gi,
    (match, part, section) =>
      `Section ${part} point ${section.split("").join(" ")} of the VA regulations`,
  );

  // Handle remaining section numbers like "(a)(1)(i)"
  cleaned = cleaned.replace(/\([a-z]\)\(\d+\)\([ivxlcdm]+\)/gi, "");
  cleaned = cleaned.replace(/\([a-z]\)\(\d+\)/gi, "");
  cleaned = cleaned.replace(/\([ivxlcdm]+\)/gi, "");

  return cleaned;
};

/**
 * Expand abbreviations for natural speech
 * @param {string} text
 * @returns {string}
 */
const expandAbbreviationsForSpeech = (text) => {
  const abbreviations = {
    VA: "V-A",
    MOS: "M-O-S",
    DD214: "D-D 2-1-4",
    TDIU: "T-D-I-U",
    SMC: "S-M-C",
    BVA: "Board of Veterans Appeals",
    DRO: "decision review officer",
    FDC: "fully developed claim",
    HLR: "higher level review",
    CUE: "clear and unmistakable error",
    ROM: "range of motion",
    TBI: "T-B-I",
    PTSD: "P-T-S-D",
    MST: "military sexual trauma",
    IMO: "independent medical opinion",
    ACE: "acceptable clinical evidence",
    DBQ: "D-B-Q",
    eCFR: "electronic code of federal regulations",
    PACT: "PACT",
  };

  let processed = text;

  Object.entries(abbreviations).forEach(([abbr, expansion]) => {
    const regex = new RegExp(String.raw`\b${abbr}\b`, "g");
    processed = processed.replace(regex, expansion);
  });

  return processed;
};

/**
 * Clean symbols that sound awkward when spoken
 * @param {string} text
 * @returns {string}
 */
const cleanSymbolsForSpeech = (text) => {
  let cleaned = text;

  // Percentages: 70% → "70 percent"
  cleaned = cleaned.replace(/(\d{1,3})%/g, "$1 percent");

  // Bullets and special characters
  cleaned = cleaned.replace(/[•·◦▪►→←↑↓]/g, "");

  // Multiple spaces
  cleaned = cleaned.replace(/\s+/g, " ");

  // Remove markdown-style formatting
  cleaned = cleaned.replaceAll("**", "");
  cleaned = cleaned.replaceAll("*", "");
  cleaned = cleaned.replace(/#{1,10} /g, "");

  return cleaned.trim();
};

/**
 * Get a conversational starter based on model type
 * @param {string} model - AUDITOR, SCRIBE, RATER, DKB, GENERAL
 * @returns {string}
 */
const getModelStarter = (model) => {
  const modelKey = model?.toLowerCase() || "general";
  const starters =
    toneMap.phrase_starters[modelKey] || toneMap.phrase_starters.general;

  // Return random starter for variety
  return starters[Math.floor(Math.random() * starters.length)];
};

/**
 * Get branch-specific honorific
 * @param {string} branch - Marine, Army, Navy, Air Force, Coast Guard, Space Force
 * @param {string} langCode - Language code
 * @returns {string}
 */
export const getBranchHonorific = (branch, langCode = "en") => {
  const branchKey = capitalizeFirst(branch);
  const honorifics =
    toneMap.branch_honorifics[branchKey] || toneMap.branch_honorifics.default;
  return honorifics[langCode] || honorifics.en || "";
};

/**
 * Capitalize first letter
 * @param {string} str
 * @returns {string}
 */
const capitalizeFirst = (str) => {
  if (!str) return "";
  return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
};

/**
 * Get a random validation phrase for empathy
 * @returns {string}
 */
export const getValidationPhrase = () => {
  const phrases = toneMap.validation_phrases;
  return phrases[Math.floor(Math.random() * phrases.length)];
};

/**
 * Get check-in phrase for specific context
 * @param {string} context - heavy_topic, after_denial, idle, long_session, sensitive_content
 * @returns {string}
 */
export const getCheckInPhrase = (context) => {
  return toneMap.check_in_phrases[context] || toneMap.check_in_phrases.idle;
};

/**
 * Get closing phrase for model
 * @param {string} model - AUDITOR, SCRIBE, RATER, GENERAL
 * @returns {string}
 */
export const getClosingPhrase = (model) => {
  const key = model?.toLowerCase() || "general";
  return toneMap.closing_phrases[key] || toneMap.closing_phrases.general;
};

/**
 * Translate technical term to spoken form in target language
 * @param {string} term - Technical term
 * @param {string} langCode - Language code
 * @returns {string}
 */
export const translateTerm = (term, langCode = "en") => {
  const langData = multilingualTone.languages[langCode];
  if (!langData?.terms) return term;

  const termKey = term.toLowerCase().replace(/[^a-z_]/g, "_");
  return langData.terms[termKey] || term;
};

/**
 * Get support phrase in target language
 * @param {string} phraseKey - greeting, working, found, validation, encouragement, closing
 * @param {string} langCode - Language code
 * @returns {string}
 */
export const getSupportPhrase = (phraseKey, langCode = "en") => {
  const langData = multilingualTone.languages[langCode];
  if (!langData?.support_phrases) {
    return multilingualTone.languages.en.support_phrases[phraseKey] || "";
  }
  return langData.support_phrases[phraseKey] || "";
};

/**
 * Get branch greeting in target language
 * @param {string} branch - Military branch
 * @param {string} langCode - Language code
 * @returns {string}
 */
export const getBranchGreeting = (branch, langCode = "en") => {
  const branchKey = capitalizeFirst(branch);
  const greetings = multilingualTone.branch_greetings[branchKey];
  if (!greetings) return "";
  return greetings[langCode] || greetings.en || "";
};

/**
 * Get auditor explanation in target language
 * @param {string} explanationType - lack_of_nexus, missing_evidence, presumptive_eligible
 * @param {string} langCode - Language code
 * @returns {string}
 */
export const getAuditorExplanation = (explanationType, langCode = "en") => {
  const explanations = multilingualTone.auditor_explanations[langCode];
  if (!explanations) return "";
  return explanations[explanationType] || "";
};

/**
 * Get privacy promise in target language
 * @param {string} langCode - Language code
 * @returns {string}
 */
export const getPrivacyPromise = (langCode = "en") => {
  return (
    multilingualTone.privacy_promise[langCode] ||
    multilingualTone.privacy_promise.en
  );
};

/**
 * Get speech recognition language code
 * @param {string} langCode - Our internal language code
 * @returns {string} - Browser-compatible language code
 */
export const getSpeechRecognitionLang = (langCode = "en") => {
  return multilingualTone.speech_recognition_lang_codes[langCode] || "en-US";
};

const LETTER = String.raw`[\p{L}\p{M}]`;
// Languages whose phrases are matched as whole words, and typed without
// accents as often as with them ("no puedo mas").
const WHOLE_WORD_LANGUAGES = new Set(["es", "fr", "pt", "it", "de"]);
const ACCENT_FREE_LANGUAGES = new Set(["es", "fr", "pt", "it"]);

const withoutAccents = (s) => s.normalize("NFD").replace(/\p{M}/gu, "");

// One spelling for letters that Arabic, Persian, Dari and Pashto keyboards
// type differently, without vowel marks.
const plainLetters = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[\u064A\u0649]/g, "\u06CC")
    .replace(/\u0643/g, "\u06A9")
    .replace(/[\u0622\u0623\u0625]/g, "\u0627");

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

const spell = (s) =>
  escapeRegExp(s)
    .replaceAll("\u200C", String.raw`[\s\u200C]*`)
    .replaceAll(" ", String.raw`[\s\u200C]+`);

/**
 * A short word is matched whole, so Hausa "mutu" is not found in "mutual".
 * A zero-width joiner may be typed as such, as a space, or left out.
 */
function keywordPatterns(langCode, keyword, level) {
  const fold = ACCENT_FREE_LANGUAGES.has(langCode) ? withoutAccents : String;
  const whole =
    /^\p{Script=Latin}/u.test(keyword) &&
    (keyword.length <= 5 ||
      (keyword.includes(" ") && WHOLE_WORD_LANGUAGES.has(langCode)));
  const before = multilingualTone.crisis_keywords_harmless_before[keyword];
  const harmlessBefore = (f) =>
    before
      ? `(?!${LETTER}*\\s+(?:${before.map((s) => spell(f(plainLetters(s)))).join("|")})(?!${LETTER}))`
      : "";
  const body = spell(fold(plainLetters(keyword)));
  const inside = multilingualTone.crisis_keywords_harmless_inside[keyword];
  const notInside = inside
    ? `(?!${inside.map((s) => spell(plainLetters(s))).join("|")})`
    : "";
  if (!whole) {
    return [
      {
        pattern: new RegExp(notInside + body + harmlessBefore(fold), "u"),
        level,
      },
    ];
  }
  // With an ending, or a prefix on a single word, it may still be the same
  // word ("me matare", "amekufa"), so it gets the card. Read with its accents:
  // without them too many ordinary words look the same. Hausa adds endings
  // only, and Tagalog "tumutulong" (helping) holds its word for dying.
  const start =
    keyword.includes(" ") || langCode === "ha" ? `(?<!${LETTER})` : "";
  return [
    {
      pattern: new RegExp(
        `(?<!${LETTER})${body}(?!${LETTER})${harmlessBefore(fold)}`,
        "u",
      ),
      level,
    },
    {
      pattern: new RegExp(
        `${start}${notInside}${spell(plainLetters(keyword))}${harmlessBefore(String)}`,
        "u",
      ),
      level: "card",
      accents: true,
    },
  ];
}

const CRISIS_KEYWORDS = Object.entries(multilingualTone.crisis_keywords).map(
  ([language, keywords]) => {
    const ambiguous = new Set(
      multilingualTone.crisis_keywords_ambiguous[language],
    );
    return {
      language,
      patterns: keywords.flatMap((keyword) =>
        keywordPatterns(
          language,
          keyword,
          ambiguous.has(keyword) ? "card" : "page",
        ),
      ),
    };
  },
);

// Languages written without spaces: a wrapped line breaks inside a phrase.
const WRAPPED =
  /(?<=[\u3040-\u30FF\u3400-\u9FFF])\r?\n(?=[\u3040-\u30FF\u3400-\u9FFF])/g;

/**
 * Check if text contains crisis keywords in any supported language.
 * @param {string} text - Text to check
 * @param {{includeUniversal?: boolean}} [options] - the "universal" list is
 *   broad English ("no point"). A caller with its own English rules leaves it
 *   out, so an English phrase cannot hide one in another language.
 * @returns {{detected: boolean, language: string|null,
 *   level: "page"|"card"|null}} the most serious match
 */
export const detectMultilingualCrisis = (
  text,
  { includeUniversal = true } = {},
) => {
  const none = { detected: false, language: null, level: null };
  if (!text) return none;

  const plain = plainLetters(text).replace(WRAPPED, "");
  const accentFree = withoutAccents(plain);
  const matches = CRISIS_KEYWORDS.filter(
    ({ language }) => includeUniversal || language !== "universal",
  ).flatMap(({ language, patterns }) => {
    const typed = ACCENT_FREE_LANGUAGES.has(language) ? accentFree : plain;
    return patterns
      .filter(({ pattern, accents }) => pattern.test(accents ? plain : typed))
      .map(({ level }) => ({ detected: true, language, level }));
  });

  return matches.find(({ level }) => level === "page") ?? matches[0] ?? none;
};

/**
 * Format text for bilingual display (native + English)
 * @param {string} nativeText - Text in native language
 * @param {string} englishText - Text in English
 * @returns {Object} - { native, english, combined }
 */
export const formatBilingualText = (nativeText, englishText) => {
  return {
    native: nativeText,
    english: englishText,
    combined: `${nativeText}\n\n---\n\n${englishText}`,
  };
};

export default {
  applyCompassionateTone,
  getBranchHonorific,
  getValidationPhrase,
  getCheckInPhrase,
  getClosingPhrase,
  translateTerm,
  getSupportPhrase,
  getBranchGreeting,
  getAuditorExplanation,
  getPrivacyPromise,
  getSpeechRecognitionLang,
  detectMultilingualCrisis,
  formatBilingualText,
};
