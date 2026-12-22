/**
 * Vet-Rate.org - no square-bracket blank leaves the app in a statement
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * The writing tools build drafts with square-bracket blanks ("[Veteran]",
 * "[date the symptoms began]") for the veteran to fill in on screen. A copy
 * or a downloaded file is what the veteran hands to VA or a witness, so
 * before either is made the veteran's name is filled in from the saved
 * profile, locally, and any blank still standing stops the export with a
 * message that names it. The text the veteran typed is only ever shown back
 * to them on screen; it is not logged or sent anywhere.
 */
import { listPlaceholders } from "./writerTemplates.js";
import {
  resolveVeteranDisplayName,
  substituteVeteranNamePlaceholder,
} from "./veteranNamePlaceholder.js";

const VETERAN_TOKEN = /\[Veteran(?:['’]s\s+Name|\s+Name|['’]s)?\]/i;
const SHOWN_BLANKS = 5;
const BLANK_NAME_LIMIT = 70;

export class UnfilledBlanksError extends Error {
  constructor(blanks) {
    super(unfilledBlanksMessage(blanks));
    this.name = "UnfilledBlanksError";
    this.blanks = blanks;
  }
}

/** Each distinct bracketed blank in `text`, in order. A bare number is a citation, not a blank. */
export const findUnfilledBlanks = (text) => [
  ...new Set(
    listPlaceholders(text).filter((blank) => !/^\[\d+\]$/.test(blank)),
  ),
];

const shown = (blank) =>
  blank.length > BLANK_NAME_LIMIT
    ? `${blank.slice(0, BLANK_NAME_LIMIT - 3)}...]`
    : blank;

function unfilledBlanksMessage(blanks) {
  const named = blanks.slice(0, SHOWN_BLANKS).map(shown).join(", ");
  const rest = blanks.length - SHOWN_BLANKS;
  const more = rest > 0 ? `, and ${rest} more` : "";
  return (
    "Fill in the blanks before you copy or download this. " +
    `Still to fill in: ${named}${more}. ` +
    "Replace each one, brackets included, with your own details in the text box."
  );
}

/**
 * `text` with the veteran's name filled in from the saved profile.
 * @throws {UnfilledBlanksError} when any square-bracket blank is left,
 *   including the name when none is saved.
 */
export async function readyForExport(text) {
  const draft = String(text ?? "");
  const named = VETERAN_TOKEN.test(draft)
    ? substituteVeteranNamePlaceholder(draft, await resolveVeteranDisplayName())
    : draft;
  const blanks = findUnfilledBlanks(named);
  if (blanks.length > 0) throw new UnfilledBlanksError(blanks);
  return named;
}

/** Copy `text` to the clipboard once no blank is left. */
export async function copyDraftText(text) {
  await navigator.clipboard.writeText(await readyForExport(text));
}

/** What to tell the veteran: the blanks message, else the tool's own `fallback`. */
export const exportFailureMessage = (error, fallback) =>
  error instanceof UnfilledBlanksError ? error.message : fallback;
