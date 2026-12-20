/**
 * "Search VA's full source library": the visible switch for the setting that
 * lets the AI also search the full VA source collections (dkbGroundingFlag.js).
 * Lives in the settings menu (AccessibilityMenu, "AI Features"), which every
 * page has and which does not depend on which AI backend is loaded.
 */

import { useId, useState } from "react";
import { useLanguage } from "../contexts/LanguageContext";
import { useFullKnowledgeSearch } from "../hooks/useFullKnowledgeSearch";
import { fullSearchDownloadMB } from "../utils/fullKnowledgeSearch";

function describeFullSearch(t, courts) {
  const sizeFor = (withCourts) => ({
    size: fullSearchDownloadMB({ courts: withCourts }),
  });
  if (courts) return t("fullSearch", "descriptionCourts", sizeFor(true));
  const base = t("fullSearch", "descriptionNoCourts", sizeFor(false));
  const tail =
    courts === false
      ? t("fullSearch", "courtsLeftOut")
      : t("fullSearch", "courtsLater", sizeFor(true));
  return `${base} ${tail}`;
}

function SwitchControl({ enabled, labelId, describedBy, onToggle, stateText }) {
  return (
    <div className="flex shrink-0 flex-col items-center">
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        onClick={onToggle}
        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-gray-900 dark:focus-visible:ring-white dark:focus-visible:ring-offset-gray-800"
      >
        <span
          aria-hidden="true"
          className={`relative inline-block h-6 w-11 rounded-full border-2 transition-colors ${
            enabled
              ? "border-green-800 bg-green-800 dark:border-green-300 dark:bg-green-300"
              : "border-gray-600 bg-white dark:border-gray-300 dark:bg-gray-800"
          }`}
        >
          <span
            className={`absolute top-0.5 h-4 w-4 rounded-full transition-[left] ${
              enabled
                ? "left-[1.375rem] bg-white dark:bg-gray-900"
                : "left-0.5 bg-gray-600 dark:bg-gray-300"
            }`}
          />
        </span>
      </button>
      <span
        aria-hidden="true"
        className="text-xs font-semibold text-gray-900 dark:text-gray-100"
      >
        {stateText}
      </span>
    </div>
  );
}

export default function FullKnowledgeSwitch() {
  const { t } = useLanguage();
  const { enabled, courts, dataSaver, set } = useFullKnowledgeSearch();
  const [failed, setFailed] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const baseId = useId();
  const labelId = `${baseId}-label`;
  const descriptionId = `${baseId}-description`;
  const saveNoteId = `${baseId}-save-note`;

  const toggle = () => {
    const next = !enabled;
    if (set(next)) {
      setFailed(false);
      setAnnouncement(t("fullSearch", next ? "announceOn" : "announceOff"));
    } else {
      setFailed(true);
      setAnnouncement("");
    }
  };

  const describedBy = dataSaver
    ? `${descriptionId} ${saveNoteId}`
    : descriptionId;

  return (
    <div className="space-y-2" data-testid="full-knowledge-switch">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <span
            id={labelId}
            className="block break-words text-sm font-semibold text-gray-900 dark:text-gray-100"
          >
            {t("fullSearch", "label")}
          </span>
          <p
            id={descriptionId}
            className="mt-1 break-words text-xs text-gray-700 dark:text-gray-300"
          >
            {describeFullSearch(t, courts)}
          </p>
        </div>
        <SwitchControl
          enabled={enabled}
          labelId={labelId}
          describedBy={describedBy}
          onToggle={toggle}
          stateText={t("fullSearch", enabled ? "stateOn" : "stateOff")}
        />
      </div>

      {dataSaver && (
        <p
          id={saveNoteId}
          className="break-words rounded-lg border border-amber-700 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-400 dark:bg-amber-900/30 dark:text-amber-100"
        >
          {t("fullSearch", "dataSaver")}
        </p>
      )}

      {failed && (
        <p
          role="alert"
          className="break-words rounded-lg border border-red-700 bg-red-50 p-2 text-xs text-red-900 dark:border-red-400 dark:bg-red-900/30 dark:text-red-100"
        >
          {t("fullSearch", "saveFailed")}
        </p>
      )}

      <p role="status" className="sr-only">
        {announcement}
      </p>

      <details className="text-xs text-gray-700 dark:text-gray-300">
        <summary className="flex min-h-[44px] cursor-pointer items-center font-medium underline">
          {t("fullSearch", "moreSummary")}
        </summary>
        <p className="break-words pb-1">{t("fullSearch", "moreBody")}</p>
      </details>
    </div>
  );
}
