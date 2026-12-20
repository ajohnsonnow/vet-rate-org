import { useId } from "react";
import { useLanguage } from "../../contexts/LanguageContext";
import { buildMailto } from "../../utils/feedbackEmail";

const FIELD =
  "w-full rounded-lg border border-gray-400 bg-gray-50 px-4 py-3 font-mono text-xs text-gray-800 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200";
const LABEL =
  "mb-2 block text-sm font-semibold text-gray-700 dark:text-gray-300";

/**
 * Read-only view of the subject line and text as they go into the email, so
 * what the person checks is what the link and the copy button use. `kind` is
 * "request", "report" or "message". When the link has to cut the text, the
 * intro says so instead of claiming the preview is exactly what will be in it.
 */
export default function EmailPreview({
  kind,
  subject,
  body,
  bodyHeight = "h-72",
}) {
  const { t } = useLanguage();
  const subjectId = useId();
  const bodyId = useId();
  const { cut } = buildMailto(subject, body);

  return (
    <div className="space-y-4">
      <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
        {t("feedbackEmail", cut ? `${kind}IntroCut` : `${kind}Intro`)}
      </p>
      <p className="text-sm text-gray-800 dark:text-gray-200">
        {t("feedbackEmail", "scrubNote")}
      </p>
      <div>
        <label htmlFor={subjectId} className={LABEL}>
          {t("feedbackEmail", "subjectLabel")}
        </label>
        <input
          id={subjectId}
          type="text"
          readOnly
          value={subject}
          className={FIELD}
        />
      </div>
      <div>
        <label htmlFor={bodyId} className={LABEL}>
          {t("feedbackEmail", "fullTextLabel")}
        </label>
        <textarea
          id={bodyId}
          readOnly
          value={body}
          className={`${FIELD} ${bodyHeight} resize-none`}
        />
      </div>
    </div>
  );
}
