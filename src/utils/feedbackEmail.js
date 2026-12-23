/**
 * Feedback goes by email only. These helpers build the ready-made mailto: link
 * and the copy-and-paste text for every feedback form, so the link and the text
 * the person sees always say the same thing.
 */

import { FEEDBACK_EMAIL } from "../config/feedbackAddress";

export { FEEDBACK_EMAIL };

// Email apps and the operating system hand-off start to drop or refuse links
// somewhere above 2000 characters, so the whole link stays below this.
export const MAILTO_MAX_CHARS = 1800;

const SUBJECT_MAX_CHARS = 120;
const SUBJECT_MAX_ENCODED = 400;

const CUT_NOTICE =
  "\n\n[This message was cut short because it is too long for an email link. Paste the full message from the Copy button here.]";

const normalizeNewlines = (text) => text.replace(/\r\n?/g, "\n");

// A half of an emoji (a lone surrogate) makes encodeURIComponent throw, and the
// forms render this text, so it is replaced before anything is encoded.
export function wellFormed(text) {
  if (typeof text.toWellFormed === "function") return text.toWellFormed();
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    const next = text.charCodeAt(i + 1);
    if (code >= 0xd800 && code <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
      out += text[i] + text[i + 1];
      i += 1;
    } else if (code >= 0xd800 && code <= 0xdfff) {
      out += "\uFFFD";
    } else {
      out += text[i];
    }
  }
  return out;
}

// Whole characters as a person sees them (a family emoji is one), or whole
// code points where Intl.Segmenter does not exist.
function characters(text) {
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    return Array.from(
      new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text),
      (part) => part.segment,
    );
  }
  return Array.from(text);
}

// The most whole characters whose encoded form still fits `limit`.
function longestFit(chars, limit, encode) {
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (encode(chars.slice(0, middle).join("")).length <= limit) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return low;
}

// RFC 6068 wants line breaks in a mailto body written as CRLF.
const encodeBody = (text) => encodeURIComponent(text.replace(/\n/g, "\r\n"));

export function emailSubject(subject) {
  const chars = characters(wellFormed(subject)).slice(0, SUBJECT_MAX_CHARS);
  const fit = longestFit(chars, SUBJECT_MAX_ENCODED, encodeURIComponent);
  return chars.slice(0, fit).join("");
}

export function buildMailto(subject, body) {
  const head = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(
    emailSubject(subject),
  )}&body=`;
  const text = wellFormed(normalizeNewlines(body));
  const whole = head + encodeBody(text);
  if (whole.length <= MAILTO_MAX_CHARS) return { href: whole, cut: false };

  const room = MAILTO_MAX_CHARS - head.length - encodeBody(CUT_NOTICE).length;
  const chars = characters(text);
  let kept = chars.slice(0, longestFit(chars, room, encodeBody)).join("");
  const lastBreak = kept.lastIndexOf("\n");
  if (lastBreak > kept.length * 0.8) kept = kept.slice(0, lastBreak);
  return { href: head + encodeBody(kept + CUT_NOTICE), cut: true };
}

export const buildCopyText = (subject, body) =>
  wellFormed(
    `To: ${FEEDBACK_EMAIL}\nSubject: ${emailSubject(subject)}\n\n${normalizeNewlines(body)}`,
  );

// The clipboard can be blocked (no permission, an insecure page, an old
// browser); the caller shows the text for selecting by hand when this is false.
export async function copyTextToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // fall through to the older copy command
  }
  let area;
  try {
    area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    return document.execCommand("copy") === true;
  } catch {
    return false;
  } finally {
    area?.remove();
  }
}

const unboxLine = (line) =>
  line.startsWith("║") && line.endsWith("║") && line.length > 1
    ? line.slice(1, -1).trim()
    : line;

// Box-drawing rules and emoji turn into long percent-encoded runs in a link;
// plain dashes keep the email short and readable in any email app.
export const toPlainEmailText = (text) =>
  wellFormed(text)
    .split("\n")
    .map(unboxLine)
    .join("\n")
    .replace(/^[╔╚╠]═+[╗╝╣]$/gm, "----------")
    .replace(/[─═]{3,}/g, "----------")
    .replace(/\p{Extended_Pictographic}\uFE0F?[ \t]?/gu, "");

// A bug report in plain text spends most of its length on rules, bullets
// (three bytes each, nine once encoded), blank lines, sections nobody filled in
// and lines that only say none, no or zero. This drops only that framing and
// those defaults, so a normal report fits in the link.
const END_MARK = "== END OF BUG REPORT ==";

export const compactReportText = (text) => {
  const body = text
    .replace(
      /^Squash this Bug:\n+-{10}\nVET-RATE\.ORG BUG REPORT\nGenerated: ([^\n]*)\n-{10}\n/,
      "Squash this Bug - Vet-Rate.org bug report, generated $1\n",
    )
    .replace(/^-{10}\n([^\n]+)\n-{10}$/gm, "== $1 ==")
    .replace(
      /^== [A-Z ]+ ==\n\((?:No steps provided|Not specified|No description provided)\)\n+/gm,
      "",
    )
    .replace(/^\u2022 /gm, "- ")
    .replace(
      /^- (?:Search Term: \(none\)|Results Count: 0|Active Modals: None|Selected Condition: None|User Conditions Count: 0|Nexus Builder Active: No|Error Present: No|Saved Claims: 0|Saved Statements: 0)\n?/gm,
      "",
    )
    .replace(/^- [^\n:]+: ?\n/gm, "")
    .replace(/\n{3,}/g, "\n\n");
  const end = body.indexOf(END_MARK);
  return (end === -1 ? body : body.slice(0, end)).trim();
};
