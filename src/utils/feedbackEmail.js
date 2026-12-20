/**
 * Feedback goes by email only. These helpers build the ready-made mailto: link
 * and the copy-and-paste text for every feedback form, so the link and the text
 * the person sees always say the same thing.
 */

export const FEEDBACK_EMAIL = "Anth@StructuredForGrowth.com";

// Email apps and the operating system hand-off start to drop or refuse links
// somewhere above 2000 characters, so the whole link stays below this.
export const MAILTO_MAX_CHARS = 1800;

const SUBJECT_MAX_CHARS = 120;

const CUT_NOTICE =
  "\n\n[This message was cut short because it is too long for an email link. Paste the full message from the Copy button here.]";

const normalizeNewlines = (text) => text.replace(/\r\n?/g, "\n");

// RFC 6068 wants line breaks in a mailto body written as CRLF.
const encodeBody = (text) => encodeURIComponent(text.replace(/\n/g, "\r\n"));

export function buildMailto(subject, body) {
  const head = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(
    subject.slice(0, SUBJECT_MAX_CHARS),
  )}&body=`;
  const text = normalizeNewlines(body);
  const whole = head + encodeBody(text);
  if (whole.length <= MAILTO_MAX_CHARS) return { href: whole, cut: false };

  const room = MAILTO_MAX_CHARS - head.length - encodeBody(CUT_NOTICE).length;
  const chars = Array.from(text);
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (encodeBody(chars.slice(0, middle).join("")).length <= room) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  let kept = chars.slice(0, low).join("");
  const lastBreak = kept.lastIndexOf("\n");
  if (lastBreak > kept.length * 0.8) kept = kept.slice(0, lastBreak);
  return { href: head + encodeBody(kept + CUT_NOTICE), cut: true };
}

export const buildCopyText = (subject, body) =>
  `To: ${FEEDBACK_EMAIL}\nSubject: ${subject}\n\n${normalizeNewlines(body)}`;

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
  text
    .split("\n")
    .map(unboxLine)
    .join("\n")
    .replace(/^[╔╚╠]═+[╗╝╣]$/gm, "----------")
    .replace(/[─═]{3,}/g, "----------")
    .replace(/\p{Extended_Pictographic}\uFE0F?[ \t]?/gu, "");
