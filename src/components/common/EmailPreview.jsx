import { useId } from "react";
import { useLanguage } from "../../contexts/LanguageContext";

const FIELD =
  "w-full rounded-lg border border-gray-400 bg-gray-50 px-4 py-3 font-mono text-xs text-gray-800 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200";
const LABEL =
  "mb-2 block text-sm font-semibold text-gray-700 dark:text-gray-300";

/**
 * Read-only view of the subject line and text exactly as they go into the
 * email, so what the person checks is what the link and the copy button use.
 */
export default function EmailPreview({ subject, body }) {
  const { t } = useLanguage();
  const subjectId = useId();
  const bodyId = useId();

  return (
    <div className="space-y-4">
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
          className={`${FIELD} h-72 resize-none`}
        />
      </div>
    </div>
  );
}
