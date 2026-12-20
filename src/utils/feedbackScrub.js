/**
 * One scrub for all four feedback forms (Contact Us, Feature Request, Bug
 * Squasher, Community Roadmap). Subject and text both go through here, so no
 * form can forget it. Names are not removed; the screen tells the person so.
 */
import { scrubText } from "./piiScrubber";
import { emailSubject, wellFormed } from "./feedbackEmail";

// A veteran is an adult, so a date this early can be a birth date. Later dates
// (an app version, "since 2025-11-02") are left alone; a date before 2009
// cannot be told from a birth date by its shape, so it is removed. A two-digit
// year follows the same rule: 00-08 and 27-99 can be a birth year, 09-26 is
// taken as a recent date.
const BIRTH_YEAR = String.raw`(?:19\d{2}|200[0-8])`;
const BIRTH_YY = String.raw`(?:0[0-8]|2[7-9]|[3-9]\d)`;
// Month names and abbreviations in English, Spanish and Tagalog, plus French
// and German. Vietnamese and Korean write the month as a number with a word
// (tháng, 월), so they have their own patterns below.
const MONTH = String.raw`(?:jan(?:uary|uar|vier)?|ene(?:ro)?|feb(?:ruary|ruar|rero)?|f[ée]vrier|pebrero|peb|mar(?:ch|zo|so|s)?|m[äa]rz|apr(?:il)?|abr(?:il)?|may(?:o)?|mai|jun(?:e|io|i)?|juin|hunyo|jul(?:y|io|i)?|juillet|hulyo|aug(?:ust)?|ago(?:sto)?|ao[uû]t|sep(?:t(?:ember|iembre|embre|yembre)?)?|setiembre|setyembre|oct(?:ober|ubre)?|okt(?:ubre|ober)?|nov(?:ember|iembre|embre)?|nob(?:yembre)?|dec(?:ember)?|dic(?:iembre)?|d[ée]cembre|dez(?:ember)?|dis(?:yembre)?)`;
const DAY = String.raw`\d{1,2}(?:st|nd|rd|th)?`;

const dates = (...sources) => sources.map((src) => new RegExp(src, "gi"));

const EARLY_DATES = dates(
  // 1984-04-16, 1984/04/16, 1984.04.16 and the spaced "1984. 3. 15."
  String.raw`\b${BIRTH_YEAR}(?:[-/.]|\.[ \t])\d{1,2}(?:[-/.]|\.[ \t])\d{1,2}\b`,
  // 15/03/1984, 3-15-1984, 15.03.1984
  String.raw`\b\d{1,2}[-/.]\d{1,2}[-/.]${BIRTH_YEAR}\b`,
  // 3-15-84 and 3/15/84
  String.raw`\b(?:0?[1-9]|1[0-2])[-/](?:0?[1-9]|[12]\d|3[01])[-/]\d{2}\b`,
  // 15.03.84 (both parts two digits, so a version such as 2.11.24 stays)
  String.raw`(?<![\w.])(?:0[1-9]|[12]\d|3[01])\.(?:0[1-9]|1[0-2])\.${BIRTH_YY}(?![\w.])`,
  // March 15, 1984 / marzo 15, 1984 / Marso 15 de 1984
  String.raw`\b${MONTH}\.?[ \t-]{1,3}${DAY},?[ \t]{1,3}(?:(?:de|del)[ \t]{1,3})?${BIRTH_YEAR}\b`,
  // 15 March 1984, 15-Mar-1984, 15 de marzo de 1984, ika-15 ng Marso, 1984
  String.raw`\b${DAY}\.?(?:[ \t]{1,3}(?:of|de|ng))?[ \t-]{1,3}${MONTH}\.?,?[ \t-]{1,3}(?:(?:of|de|del)[ \t]{1,3})?${BIRTH_YEAR}\b`,
  // 15 Mar. 84, 15-Mar-84
  String.raw`\b${DAY}[ \t-]{1,3}${MONTH}\.?[ \t,-]{1,3}['\u2019]?${BIRTH_YY}\b(?![\d:])`,
  // March 15 '84, Mar 15, 84
  String.raw`\b${MONTH}\.?[ \t]{1,3}${DAY}(?:,[ \t]{0,3}|[ \t]{1,3}['\u2019])${BIRTH_YY}\b(?![\d:])`,
  // ngày 15 tháng 3 năm 1984, 15 tháng 3, 1984
  String.raw`\b(?:ngày[ \t]{1,3})?\d{1,2}[ \t]{1,3}tháng[ \t]{1,3}\d{1,2}(?:,|[ \t]{1,3}năm)?[ \t]{1,3}${BIRTH_YEAR}\b`,
  // tháng 3 ngày 15 năm 1984
  String.raw`\btháng[ \t]{1,3}\d{1,2}[ \t]{1,3}(?:ngày[ \t]{1,3})?\d{1,2}(?:,|[ \t]{1,3}năm)?[ \t]{1,3}${BIRTH_YEAR}\b`,
  // 1984년 3월 15일
  String.raw`\b${BIRTH_YEAR}[ \t]{0,2}년[ \t]{0,2}\d{1,2}[ \t]{0,2}월(?:[ \t]{0,2}\d{1,2}[ \t]{0,2}일)?`,
  // 3월 15일 1984
  String.raw`\b\d{1,2}[ \t]{0,2}월[ \t]{0,2}\d{1,2}[ \t]{0,2}일,?[ \t]{0,3}${BIRTH_YEAR}\b`,
);

export function scrubFeedbackText(text) {
  const scrubbed = scrubText(wellFormed(text));
  return EARLY_DATES.reduce(
    (out, pattern) => out.replace(pattern, "[REDACTED_DOB]"),
    scrubbed,
  );
}

const looksLikeEmail = (value) => {
  const parts = value.split("@");
  if (parts.length !== 2 || /\s/.test(value)) return false;
  const [local, domain] = parts;
  const dot = domain.indexOf(".");
  return local !== "" && dot > 0 && !domain.endsWith(".");
};

// The reply address is typed on purpose in its own field, so it is kept. A
// field that holds anything else is treated as free text.
const replyAddress = (value) =>
  looksLikeEmail(value) ? value : scrubFeedbackText(value);

/**
 * The subject and text exactly as the link, the copy and the preview use them.
 * The reply address goes on the first line, so a long message that is cut
 * short for the link never loses it.
 */
export function prepareFeedbackEmail({ subject, body, replyEmail = "" }) {
  const reply = replyEmail.trim();
  const head = reply ? `Reply email: ${replyAddress(reply)}\n\n` : "";
  return {
    subject: emailSubject(scrubFeedbackText(subject)),
    body: head + scrubFeedbackText(body),
  };
}
