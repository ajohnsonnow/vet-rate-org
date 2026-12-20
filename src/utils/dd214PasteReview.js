/**
 * My Packet's "paste your DD-214" path (ADR-009).
 *
 * The AI is never asked for, and never the source of, an identifier: the
 * prompt names none, and anything the model returns outside the fields the
 * prompt asks for is dropped. What is read (by the model or by the local text
 * parser) is shown in the import review first. Only the rows the veteran
 * ticks are saved, and a saved value is never replaced by an empty one.
 */

import { VALUE_SOURCE, hasReadValue } from "./dd214ValueSources";
import { parseExplicitDate } from "./dateUtils";
import { sanitizeModelOutput } from "./dd214ModelOutputGuards";
import {
  addAward,
  getServiceHistory,
  getVeteranProfile,
  saveDD214Data,
} from "./veteranProfile";
import { reviewTourChoice, saveReviewedTour } from "./servicePeriodImport";
import { PASTED_TEXT_SOURCE } from "./tourReview";

const FIELD_TYPES = {
  branch: "string",
  mos: "string",
  mosTitle: "string",
  entryDate: "date",
  separationDate: "date",
  yearsService: "count",
  monthsService: "count",
  separationType: "string",
  characterOfService: "string",
  reenlisted: "boolean",
  foreignService: "boolean",
};

const SSN_SHAPE = /\b\d{3}[- ]?\d{2}[- ]?\d{4}\b/;

export function buildDD214PastePrompt(dd214Text) {
  return `Extract key information from this DD214 text. Return ONLY a valid JSON object with these fields:
{
  "branch": "Army/Navy/Air Force/Marines/Coast Guard/Space Force",
  "mos": "Primary MOS code",
  "mosTitle": "MOS job title",
  "entryDate": "YYYY-MM-DD or null",
  "separationDate": "YYYY-MM-DD or null",
  "yearsService": number or null,
  "monthsService": number or null,
  "separationType": "Honorable/General/Other Than Honorable/etc",
  "characterOfService": "Honorable/General/etc",
  "reenlisted": true/false,
  "foreignService": true/false
}

Do not include the veteran's name, Social Security number, service number or date of birth, or any other personal identifier.

DD214 TEXT:
${dd214Text}

Return ONLY the JSON object, no explanation.`;
}

function toIsoDate(value) {
  if (typeof value !== "string") return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (compact) {
    const [, year, month, day] = compact;
    const date = new Date(
      Date.UTC(Number(year), Number(month) - 1, Number(day)),
    );
    return date.getUTCMonth() === Number(month) - 1 &&
      date.getUTCDate() === Number(day)
      ? `${year}-${month}-${day}`
      : undefined;
  }
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (!us) return undefined;
  return `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
}

function readTypedValue(type, value) {
  if (type === "boolean") return typeof value === "boolean" ? value : undefined;
  if (type === "count") {
    return typeof value === "number" && value >= 0 && value <= 99999
      ? value
      : undefined;
  }
  if (type === "date") return toIsoDate(value);
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if (!text || text.length > 200 || SSN_SHAPE.test(text)) return undefined;
  return text;
}

function stripCodeFence(text) {
  let clean = text.trim();
  if (clean.startsWith("```json")) clean = clean.slice(7);
  if (clean.startsWith("```")) clean = clean.slice(3);
  if (clean.endsWith("```")) clean = clean.slice(0, -3);
  return clean.trim();
}

/**
 * Parse the model's reply and keep only the fields the prompt asked for, each
 * in the type it allows. An identifier under any key never gets through.
 */
export function readDD214PasteReply(replyText) {
  let parsed;
  try {
    parsed = JSON.parse(stripCodeFence(replyText));
  } catch {
    throw new Error("Could not parse DD214 data");
  }
  const picked = {};
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    for (const [key, type] of Object.entries(FIELD_TYPES)) {
      const value = readTypedValue(type, parsed[key]);
      if (value !== undefined) picked[key] = value;
    }
  }
  return sanitizeModelOutput(picked, [
    getVeteranProfile(),
    getServiceHistory().dd214Data,
  ]);
}

function onlyReadValues(fields) {
  const out = {};
  for (const [key, value] of Object.entries(fields)) {
    if (hasReadValue(value)) out[key] = value;
  }
  return out;
}

function sourcesFor(extractedData, source) {
  return Object.fromEntries(Object.keys(extractedData).map((k) => [k, source]));
}

export const NOTHING_READ_MESSAGE =
  "Nothing could be read from this text. Your pasted text is still in the box. You can check it and try again, or enter your service details manually.";

export function buildAiPasteReview(fields) {
  const extractedData = onlyReadValues(fields);
  return {
    extractedData,
    fieldSources: sourcesFor(extractedData, VALUE_SOURCE.MODEL),
    formType: "DD214",
  };
}

// The local text parser (parseServiceRecord) names a few fields differently
// from the saved DD-214 record. Its readings carry no per-field confidence,
// so every row is shown for checking and none is pre-ticked.
function parserDate(value) {
  return toIsoDate(value) ?? value;
}

export function buildParserPasteReview(parsed) {
  const awards = (parsed.awards || [])
    .map((item) => item.award?.name || item.matchedText)
    .filter(Boolean);
  const extractedData = onlyReadValues({
    fullName: parsed.veteranName,
    lastName: parsed.lastName,
    firstName: parsed.firstName,
    middleName: parsed.middleName,
    dateOfBirth: parserDate(parsed.dateOfBirth),
    branch: parsed.branch,
    rank: parsed.rank,
    payGrade: parsed.payGrade,
    mos: parsed.mos,
    mosTitle: parsed.mosTitle,
    entryDate: parserDate(parsed.serviceStartDate),
    separationDate: parserDate(parsed.serviceEndDate),
    separationType: parsed.separationType,
    characterOfService: parsed.dischargeType,
    separationAuthority: parsed.separationAuthority,
    separationCode: parsed.spdCode,
    reentryCode: parsed.reentryCode,
    narrativeReason: parsed.narrativeReason,
    foreignService:
      typeof parsed.foreignService === "boolean"
        ? parsed.foreignService
        : undefined,
    awards,
  });
  return {
    extractedData,
    fieldSources: sourcesFor(extractedData, VALUE_SOURCE.PARSER_CHECK),
    formType: parsed.formType || "DD214",
    startDateDerived: !!parsed.serviceStartDateDerived,
  };
}

const PERIOD_KEY_FOR = {
  entryDate: "serviceStartDate",
  separationDate: "serviceEndDate",
  characterOfService: "characterOfService",
};
const PERIOD_TEXT_KEYS = [
  "branch",
  "rank",
  "payGrade",
  "mos",
  "mosTitle",
  "separationType",
  "separationAuthority",
  "separationCode",
  "reentryCode",
  "narrativeReason",
];

function buildPeriod(fields, review) {
  const period = {};
  for (const key of PERIOD_TEXT_KEYS) period[key] = fields[key] || "";
  period.characterOfService = fields.characterOfService || "";
  period.serviceStartDate = fields.entryDate || "";
  period.serviceEndDate = fields.separationDate || "";
  period.serviceStartDateDerived =
    !!fields.entryDate && !!review.startDateDerived;
  if (typeof fields.foreignService === "boolean") {
    period.foreignService = fields.foreignService;
  }
  period.formType = review.formType;
  const touched = [...PERIOD_TEXT_KEYS, ...Object.keys(PERIOD_KEY_FOR)].some(
    (key) => hasReadValue(fields[key]),
  );
  return touched ? period : null;
}

const DATE_ROWS = ["entryDate", "separationDate", "dateOfBirth"];

export const UNREADABLE_DATE_MESSAGE =
  "This is not a date the tool can read. Type it as month/day/year (for example 06/01/2004), or untick this row.";

export const SAVE_FAILED_MESSAGE =
  "Some of this could not be saved. Your browser may be blocking or out of storage. This review is still open, so you can try again. Part of it may already be saved.";

export const TWO_DIGIT_YEAR_MESSAGE =
  "Please type the year with four digits (for example 06/01/2004). A two-digit year could be read as the wrong century.";

export const FUTURE_DATE_MESSAGE =
  "This date is in the future, which cannot be right for a DD-214. Check the year, or untick this row.";

const TWO_DIGIT_YEAR = /^\d{1,2}[-/]\d{1,2}[-/]\d{2}$/;

function localToday() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function readTypedDate(raw, today) {
  if (TWO_DIGIT_YEAR.test(String(raw).trim())) {
    return { problem: TWO_DIGIT_YEAR_MESSAGE };
  }
  const date = parseExplicitDate(raw);
  if (!date) return { problem: UNREADABLE_DATE_MESSAGE };
  if (date > today) return { problem: FUTURE_DATE_MESSAGE };
  return { date };
}

// A date typed into the review is saved as the calendar day it means, in the
// same form the document import uses, or refused. It is never saved as
// typed, a two-digit year is never guessed into a century, and a date that
// cannot be true (in the future, or an entry after the separation) is refused.
function checkTypedDates(fields) {
  const values = { ...fields };
  const problems = {};
  const today = localToday();
  for (const key of DATE_ROWS) {
    if (!hasReadValue(fields[key])) continue;
    const { date, problem } = readTypedDate(fields[key], today);
    if (date) values[key] = date;
    else problems[key] = problem;
  }
  if (
    !problems.entryDate &&
    !problems.separationDate &&
    values.entryDate &&
    values.separationDate &&
    values.entryDate > values.separationDate
  ) {
    problems.entryDate =
      "The entry date is after the separation date. Check both dates.";
    problems.separationDate =
      "The separation date is before the entry date. Check both dates.";
  }
  return { values, problems };
}

function pasteTour(fields) {
  return {
    start: fields.entryDate,
    end: fields.separationDate,
    branch: fields.branch,
    characterOfService: fields.characterOfService,
    sourceDocument: PASTED_TEXT_SOURCE,
  };
}

function writeRows(fields, awards, review, choice) {
  let failed = false;
  let notice = null;
  const period = buildPeriod(fields, review);
  if (period) {
    const saved = saveReviewedTour(pasteTour(fields), period, choice, {
      sourceDocument: PASTED_TEXT_SOURCE,
      confidence: 0.4,
    });
    if (saved.ok) notice = saved.notice;
    else failed = true;
  }
  const dd214Saved = saveDD214Data({
    ...fields,
    fullNameSourceForm: fields.fullName ? review.formType : null,
    confidence: 0.4,
  });
  if (!dd214Saved) failed = true;
  for (const name of awards) {
    const id = addAward({ name, devices: [] });
    if (!id || !getServiceHistory().awards.some((a) => a.id === id)) {
      failed = true;
    }
  }
  return { failed, notice };
}

/**
 * Save only the rows the veteran ticked. Nothing is written when no row was
 * ticked, when a ticked date cannot be read (the result then names the row in
 * problems, so the review can show it beside the field), or when a saved tour
 * resembles the pasted one and the veteran has not yet chosen what to do
 * (tourProblem). A saved tour is changed only by the choice "update", and a
 * write that did not take is read back and reported in message, never as a
 * success. The pasted text itself is never stored: it can hold an identifier
 * the veteran chose not to save.
 * @param {Object} ticked
 * @param {Object} review
 * @param {{action: "update"|"add", periodId?: string}|null} [choice]
 * @returns {{ok: boolean, problems: Object<string,string>, message: string|null, tourProblem: string|null, notice: string|null}}
 */
export function savePastedDD214Selection(ticked, review, choice = null) {
  const refused = (extra) => ({
    ok: false,
    problems: {},
    message: null,
    tourProblem: null,
    notice: null,
    ...extra,
  });
  const { awards = [], ...typed } = onlyReadValues(ticked);
  if (Object.keys(typed).length === 0 && awards.length === 0) {
    return refused({});
  }
  const { values: fields, problems } = checkTypedDates(typed);
  if (Object.keys(problems).length > 0) return refused({ problems });
  if (buildPeriod(fields, review)) {
    const { problem } = reviewTourChoice(pasteTour(fields), choice);
    if (problem) return refused({ tourProblem: problem });
  }
  const { failed, notice } = writeRows(fields, awards, review, choice);
  if (failed) return refused({ message: SAVE_FAILED_MESSAGE });
  return { ...refused({}), ok: true, notice };
}
