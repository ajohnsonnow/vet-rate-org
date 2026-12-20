/**
 * Vet-Rate.org - Crisis Interceptor
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * SAFETY-CRITICAL SYSTEM: This interceptor detects self-harm language
 * and prevents AI engagement, redirecting to immediate human crisis support.
 *
 * This is not a "nice to have" - this is a lifesaving feature.
 */

import { readFloor } from "./crisisFloor";
import { readEnglish } from "./crisisPhrases";
import { detectMultilingualCrisis } from "./toneMapper";

/**
 * Veterans Crisis Line Contact Information
 * Primary: 988 then Press 1
 * Text: 838255
 * Chat: VeteransCrisisLine.net/Chat
 */
export const CRISIS_RESOURCES = {
  phone: {
    primary: "988",
    extension: "1",
    display: "Dial 988, then Press 1",
    tel: "tel:988",
  },
  text: {
    number: "838255",
    display: "Text 838255",
  },
  chat: {
    url: "https://www.veteranscrisisline.net/get-help-now/chat/",
    display: "Chat at VeteransCrisisLine.net",
  },
  // As published on veteranscrisisline.net for people outside the US.
  overseas: {
    regions: [
      {
        command: "PACOM",
        area: "Pacific",
        display: "+1 844-702-5493",
        tel: "tel:+18447025493",
      },
      {
        command: "EUCOM",
        area: "Europe",
        display: "+1 844-702-5495",
        tel: "tel:+18447025495",
      },
      {
        command: "CENTCOM",
        area: "Central",
        display: "+1 855-422-7719",
        tel: "tel:+18554227719",
      },
      {
        command: "AFRICOM",
        area: "Africa",
        display: "+1 888-482-6054",
        tel: "tel:+18884826054",
      },
      {
        command: "SOUTHCOM",
        area: "South",
        display: "+1 866-989-9599",
        tel: "tel:+18669899599",
      },
    ],
    onBase: "DSN 988",
    chat: "VeteransCrisisLine.net/Chat",
  },
};

const NO_CRISIS = {
  isCrisis: false,
  level: null,
  severity: null,
  matchedPattern: null,
  danger: 0,
};

/**
 * Scan text for crisis indicators. The result names the rule that matched and
 * never carries any of the text.
 * @param {string} text - User input to analyze
 * @returns {{isCrisis: boolean, level: "page"|"card"|null,
 *   severity: "critical"|"high"|"medium"|null, matchedPattern: string|null,
 *   danger: number}} "page" is clear present danger and opens the crisis
 *   page; "card" is history, a quote or low mood and shows the inline card.
 *   `danger` counts the sentences that speak of present danger.
 */
export function detectCrisisLanguage(text) {
  if (!text || typeof text !== "string") return NO_CRISIS;

  const english = readEnglish(text);
  const other = detectMultilingualCrisis(text, { includeUniversal: false });
  const floor = readFloor(text);

  if (other.level === "page" && english.level !== "page") {
    return {
      isCrisis: true,
      level: "page",
      severity: "high",
      matchedPattern: `multilingual:${other.language}`,
      danger: 1,
    };
  }
  if (floor === "page" && english.level !== "page") {
    return {
      isCrisis: true,
      level: "page",
      severity: "high",
      matchedPattern: "plain-phrase",
      danger: 1,
    };
  }
  if (english.level) {
    return {
      isCrisis: true,
      level: english.level,
      severity: english.severity,
      matchedPattern: english.rule,
      danger: english.danger,
    };
  }
  if (other.level === "card") {
    return {
      isCrisis: true,
      level: "card",
      severity: "medium",
      matchedPattern: `multilingual:${other.language}`,
      danger: 0,
    };
  }
  if (floor) {
    return {
      isCrisis: true,
      level: "card",
      severity: "medium",
      matchedPattern: "plain-phrase",
      danger: 0,
    };
  }
  return NO_CRISIS;
}

function showCrisisNotice() {
  if (typeof window !== "undefined" && window.dispatchEvent) {
    window.dispatchEvent(new CustomEvent("vetrate:crisis-resources"));
  }
}

/**
 * AIS-05: Non-blocking crisis scan for UPLOADED DOCUMENT text. Unlike
 * interceptBeforeAICall (used on live user input, which BLOCKS the AI call), this
 * NEVER blocks document analysis — it only surfaces a passive, dismissible
 * crisis-resources banner (via the `vetrate:crisis-resources` event) when the
 * document itself contains crisis language (e.g. ideation history in a C-file or
 * health record). Document paths previously passed `skipCrisisCheck` and so
 * silently no-op'd safety on exactly the records most likely to mention crisis.
 * Browser-guarded; safe to call from utils. Returns whether crisis text was found.
 * @param {string} text - Extracted document text to scan
 * @returns {boolean}
 */
export function scanDocumentForCrisis(text) {
  const { isCrisis } = detectCrisisLanguage(text);
  if (isCrisis) showCrisisNotice();
  return isCrisis;
}

const SCAN_SLICE = 50_000;

/**
 * scanDocumentForCrisis for a whole C-File. It stops at the first find, and
 * lets the page respond between pieces.
 */
export async function scanLongDocumentForCrisis(text) {
  for (let i = 0; i < text.length; i += SCAN_SLICE) {
    // A little overlap, so that no statement is cut in two.
    if (scanDocumentForCrisis(text.slice(i, i + SCAN_SLICE + 500))) return true;
    await new Promise((resolve) => {
      setTimeout(resolve);
    });
  }
  return false;
}

/**
 * Each form answer is its own thought, so only an answer read by itself can
 * open the page. Read together they can still get the card.
 */
function readAnswers(values) {
  const answers = values.filter((value) => typeof value === "string");
  const results = answers.map(detectCrisisLanguage);
  const worst =
    results.find(({ level }) => level === "page") ??
    results.find(({ level }) => level === "card");
  if (worst) return worst;
  // Also as one line, so that no distance or line break between two answers
  // keeps a means in one from a plan in the other.
  const together = [
    answers.join("\n\n"),
    answers.join(" ").replace(/\s+/g, " "),
  ]
    .map(detectCrisisLanguage)
    .find(({ level }) => level);
  return together
    ? { ...together, level: "card", severity: "medium" }
    : NO_CRISIS;
}

/**
 * Pre-flight check before ANY AI API call
 * This MUST be called before sending text to external AI services
 *
 * Only present danger stops the call. For the "card" level the calm 988
 * notice is shown from here and the call goes on.
 *
 * @param {string|Object} userInput - Text or form data to check
 * @returns {{shouldBlock: boolean, crisisDetected: boolean,
 *   severity: string|null, matchedPattern: string|null}}
 */
export function interceptBeforeAICall(userInput) {
  const result =
    typeof userInput === "string"
      ? detectCrisisLanguage(userInput)
      : readAnswers(Object.values(userInput ?? {}));
  if (result.level === "card") showCrisisNotice();

  return {
    shouldBlock: result.level === "page",
    crisisDetected: result.isCrisis,
    severity: result.severity,
    matchedPattern: result.matchedPattern,
  };
}
