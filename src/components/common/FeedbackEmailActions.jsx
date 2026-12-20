import { useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "../../contexts/LanguageContext";
import {
  FEEDBACK_EMAIL,
  buildMailto,
  buildCopyText,
  copyTextToClipboard,
} from "../../utils/feedbackEmail";

const BUTTON =
  "inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-5 py-2 text-base font-semibold focus:outline-none focus-visible:ring-4 focus-visible:ring-offset-2 focus-visible:ring-blue-500";
const PRIMARY = `${BUTTON} bg-blue-700 text-white hover:bg-blue-800`;
const SECONDARY = `${BUTTON} border border-gray-400 bg-white text-gray-900 hover:bg-slate-200 hover:underline dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-slate-700`;
const DISABLED = `${BUTTON} cursor-not-allowed bg-gray-300 text-gray-600`;

const STATUS_KEYS = {
  opened: "statusOpened",
  copied: "statusCopied",
  copyFailed: "statusCopyFailed",
};

function statusText(status, t) {
  const key = STATUS_KEYS[status];
  return key ? t("feedbackEmail", key, { address: FEEDBACK_EMAIL }) : "";
}

function ActionButtons({ href, disabled, hintId, onOpen, onCopy, t }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      {disabled ? (
        <button
          type="button"
          disabled
          aria-describedby={hintId}
          className={DISABLED}
        >
          {t("feedbackEmail", "openEmail")}
        </button>
      ) : (
        <a href={href} onClick={onOpen} className={PRIMARY}>
          {t("feedbackEmail", "openEmail")}
        </a>
      )}
      <button
        type="button"
        onClick={onCopy}
        disabled={disabled}
        aria-describedby={disabled ? hintId : undefined}
        className={disabled ? DISABLED : SECONDARY}
      >
        {t("feedbackEmail", "copyMessage")}
      </button>
    </div>
  );
}

function CopyByHandBox({ text, t }) {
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
        {t("feedbackEmail", "copyByHandLabel")}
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
  const { t } = useLanguage();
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
      aria-label={t("feedbackEmail", "sectionLabel")}
    >
      <p className="text-sm text-gray-800 dark:text-gray-200">
        {t("feedbackEmail", "addressBefore")}{" "}
        <strong className="break-all select-all">{FEEDBACK_EMAIL}</strong>
        {t("feedbackEmail", "addressAfter")}
      </p>

      <ActionButtons
        href={href}
        disabled={disabled}
        hintId={hintId}
        onOpen={handleOpen}
        onCopy={handleCopy}
        t={t}
      />

      {disabled && disabledHint && (
        <p id={hintId} className="text-sm text-gray-700 dark:text-gray-300">
          {disabledHint}
        </p>
      )}

      {cut && !disabled && (
        <p className="text-sm text-amber-900 dark:text-amber-200">
          {t("feedbackEmail", "longNote")}
        </p>
      )}

      <p
        role="status"
        className="min-h-[1.5rem] text-sm font-medium text-gray-900 dark:text-gray-100"
      >
        {statusText(status, t)}
      </p>

      {status === "copyFailed" && <CopyByHandBox text={copyText} t={t} />}
    </section>
  );
}
