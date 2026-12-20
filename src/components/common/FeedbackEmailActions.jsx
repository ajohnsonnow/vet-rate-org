import { useEffect, useId, useRef, useState } from "react";
import {
  FEEDBACK_EMAIL,
  buildMailto,
  buildCopyText,
  copyTextToClipboard,
} from "../../utils/feedbackEmail";

const BUTTON =
  "inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-5 py-2 text-base font-semibold focus:outline-none focus-visible:ring-4 focus-visible:ring-offset-2 focus-visible:ring-blue-500";
const PRIMARY = `${BUTTON} bg-blue-700 text-white hover:bg-blue-800`;
const SECONDARY = `${BUTTON} border border-gray-400 bg-white text-gray-900 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700`;
const DISABLED = `${BUTTON} cursor-not-allowed bg-gray-300 text-gray-600`;

function statusText(status) {
  if (status === "opened") {
    return "Your email is ready in your email app. Press Send there to finish. If no email app opened, use Copy message instead.";
  }
  if (status === "copied") {
    return `Message copied. Paste it into an email to ${FEEDBACK_EMAIL}, then press Send.`;
  }
  if (status === "copyFailed") {
    return `Your browser would not copy the message. It is selected in the box below. Copy it by hand (Ctrl+C, or touch and hold on a phone), then paste it into an email to ${FEEDBACK_EMAIL}.`;
  }
  return "";
}

function ActionButtons({ href, disabled, hintId, onOpen, onCopy }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      {disabled ? (
        <button
          type="button"
          disabled
          aria-describedby={hintId}
          className={DISABLED}
        >
          Open email
        </button>
      ) : (
        <a href={href} onClick={onOpen} className={PRIMARY}>
          Open email
        </a>
      )}
      <button
        type="button"
        onClick={onCopy}
        disabled={disabled}
        aria-describedby={disabled ? hintId : undefined}
        className={disabled ? DISABLED : SECONDARY}
      >
        Copy message
      </button>
    </div>
  );
}

function CopyByHandBox({ text }) {
  const boxRef = useRef(null);
  const boxId = useId();

  useEffect(() => {
    boxRef.current?.focus();
    boxRef.current?.select();
  }, []);

  return (
    <div>
      <label
        htmlFor={boxId}
        className="mb-1 block text-sm font-semibold text-gray-800 dark:text-gray-200"
      >
        Full message to copy by hand
      </label>
      <textarea
        id={boxId}
        ref={boxRef}
        readOnly
        value={text}
        rows={8}
        className="w-full rounded-lg border border-gray-400 bg-white p-3 font-mono text-sm text-gray-900 dark:bg-gray-900 dark:text-gray-100"
      />
    </div>
  );
}

/**
 * The only way feedback leaves the app: a ready email in the person's own
 * email app, or text to copy into any email. Nothing is sent from here.
 * `onOpen` runs when the person opens the email. `disabled` greys both
 * buttons until the message is worth sending.
 */
export default function FeedbackEmailActions({
  subject,
  body,
  disabled = false,
  disabledHint = "",
  onOpen,
}) {
  const [status, setStatus] = useState("idle");
  const hintId = useId();
  const { href, cut } = buildMailto(subject, body);
  const copyText = buildCopyText(subject, body);

  useEffect(() => {
    setStatus("idle");
  }, [href, copyText]);

  const handleCopy = async () => {
    const copied = await copyTextToClipboard(copyText);
    setStatus(copied ? "copied" : "copyFailed");
  };

  const handleOpen = () => {
    setStatus("opened");
    onOpen?.();
  };

  return (
    <section
      className="space-y-3 rounded-lg border border-gray-300 p-4 dark:border-gray-600"
      aria-label="Send by email"
    >
      <p className="text-sm text-gray-800 dark:text-gray-200">
        This goes by email to{" "}
        <strong className="break-all select-all">{FEEDBACK_EMAIL}</strong>.
        Nothing leaves this page until you press Send in your email app.
      </p>

      <ActionButtons
        href={href}
        disabled={disabled}
        hintId={hintId}
        onOpen={handleOpen}
        onCopy={handleCopy}
      />

      {disabled && disabledHint && (
        <p id={hintId} className="text-sm text-gray-700 dark:text-gray-300">
          {disabledHint}
        </p>
      )}

      {cut && !disabled && (
        <p className="text-sm text-amber-900 dark:text-amber-200">
          This message is too long for an email link, so the email will open
          with only the first part and a note where it stops. Press Copy
          message, then paste the full message into the email in place of the
          draft.
        </p>
      )}

      <p
        role="status"
        className="min-h-[1.5rem] text-sm font-medium text-gray-900 dark:text-gray-100"
      >
        {statusText(status)}
      </p>

      {status === "copyFailed" && <CopyByHandBox text={copyText} />}
    </section>
  );
}
