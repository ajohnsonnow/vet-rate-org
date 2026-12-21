/**
 * Vet-Rate.org - Crisis check for text typed into a tool
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { detectCrisisLanguage } from "./crisisInterceptor";

// Long enough that "I want to die" is not read while "I want to diet" is still
// being typed.
export const SETTLE_MS = 900;

/** `source` names the tool. Never pass anything the veteran typed. */
export function openCrisisPage(severity, source) {
  window.dispatchEvent(
    new CustomEvent("vetrate:crisis", { detail: { severity, source } }),
  );
}

/**
 * Check an answer as it is sent, before the tool does anything with it. Opens
 * the crisis page for present danger.
 * @returns {"page"|"card"|null} on "page" the tool must stop; on either level
 *   it shows <CrisisCard>.
 */
export function checkTypedText(text, source) {
  const { level, severity } = detectCrisisLanguage(text);
  if (level === "page") openCrisisPage(severity, source);
  return level;
}

/**
 * checkTypedText for a tool with no place for the card: the 988 notice stands
 * in for it.
 * @returns {boolean} true when the tool must stop
 */
export function stopForDanger(text, source) {
  const level = checkTypedText(text, source);
  if (level === "card") {
    window.dispatchEvent(new CustomEvent("vetrate:crisis-resources"));
  }
  return level === "page";
}
