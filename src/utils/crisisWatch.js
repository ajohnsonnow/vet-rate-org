/**
 * Vet-Rate.org - Crisis check for text typed into a tool
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { detectCrisisLanguage } from "./crisisInterceptor";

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
