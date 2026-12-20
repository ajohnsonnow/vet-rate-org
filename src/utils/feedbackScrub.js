/**
 * One scrub for all four feedback forms (Contact Us, Feature Request, Bug
 * Squasher, Community Roadmap). Subject and text both go through here, so no
 * form can forget it. Names are not removed; the screen tells the person so.
 */
import { scrubText } from "./piiScrubber";
import { emailSubject, wellFormed } from "./feedbackEmail";

// A veteran is an adult, so a date this early can be a birth date. Later dates
// (an app version, "since 2025-11-02") are left alone; a date before 2009
// cannot be told from a birth date by its shape, so it is removed.
const BIRTH_YEAR = String.raw`(?:19\d{2}|200[0-8])`;
const MONTH = String.raw`(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)`;

const EARLY_DATES = [
  new RegExp(String.raw`\b${BIRTH_YEAR}[-/.]\d{1,2}[-/.]\d{1,2}\b`, "g"),
  new RegExp(String.raw`\b\d{1,2}[-/.]\d{1,2}[-/.]${BIRTH_YEAR}\b`, "g"),
  new RegExp(
    String.raw`\b(?:0?[1-9]|1[0-2])[-/](?:0?[1-9]|[12]\d|3[01])[-/]\d{2}\b`,
    "g",
  ),
  new RegExp(
    String.raw`\b${MONTH}\.?[ \t]{1,3}\d{1,2}(?:st|nd|rd|th)?,?[ \t]{1,3}${BIRTH_YEAR}\b`,
    "gi",
  ),
  new RegExp(
    String.raw`\b\d{1,2}(?:st|nd|rd|th)?[ \t]{1,3}(?:of[ \t]{1,3})?${MONTH}\.?,?[ \t]{1,3}${BIRTH_YEAR}\b`,
    "gi",
  ),
];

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
