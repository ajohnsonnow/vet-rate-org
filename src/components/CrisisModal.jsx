/**
 * Vet-Rate.org - Crisis Resources Modal
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * SAFETY-CRITICAL COMPONENT: Full-screen emergency modal for crisis intervention
 * Displays when self-harm language is detected. It covers the app until the
 * veteran says they are safe, then hands the screen back exactly as it was.
 */

import { useEffect, useRef, useState } from "react";
import { CRISIS_RESOURCES } from "../utils/crisisInterceptor";
import { useBodyScrollLock } from "../utils/useBodyScrollLock";
import useFocusTrap from "../hooks/useFocusTrap";
import { useLanguage } from "../contexts/LanguageContext";

// Severity → localized message key. Routed through t() so a non-English veteran
// sees the crisis body in their language, not English (C-C01). Unknown severities
// fall back to "medium", preserving the prior getCrisisMessage() default.
const SEVERITY_MESSAGE_KEYS = {
  critical: "severityCritical",
  high: "severityHigh",
  medium: "severityMedium",
};

/**
 * CrisisListener keeps this mounted once it has opened, so it also listens for
 * the event itself: a later detection has to bring the page back after the
 * veteran has closed it.
 */
const CrisisModal = ({ severity = "high" }) => {
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const reopen = () => setDismissed(false);
    window.addEventListener("vetrate:crisis", reopen);
    return () => window.removeEventListener("vetrate:crisis", reopen);
  }, []);

  if (dismissed) return null;
  return <CrisisPage severity={severity} onGoBack={() => setDismissed(true)} />;
};

const CrisisPage = ({ severity, onGoBack }) => {
  const { t } = useLanguage();
  const containerRef = useRef(null);

  // Lock background scroll when modal is open
  useBodyScrollLock(true);

  // onEscape is intentionally omitted. An Escape that closes a dialog does not
  // count toward the triple-Escape Quick Exit, so closing here would make
  // leaving in a hurry take a fourth press. autoFocus lands the keyboard user
  // on the Call button.
  useFocusTrap(containerRef, { active: true });

  const message = t(
    "crisisModal",
    SEVERITY_MESSAGE_KEYS[severity] || SEVERITY_MESSAGE_KEYS.medium,
  );

  const handleCallClick = () => {
    // Direct dial link - mobile devices will open phone app
    window.location.href = CRISIS_RESOURCES.phone.tel;
  };

  const handleChatClick = () => {
    // Open chat in new window
    window.open(CRISIS_RESOURCES.chat.url, "_blank", "noopener,noreferrer");
  };

  return (
    <div
      ref={containerRef}
      // pt-20 below `sm` reserves the same Quick Exit gutter as
      // ResponsiveModal.jsx (see D3, 52a1edd8) so the fixed top-left Quick
      // Exit button never sits over the title glyphs. `overflow-y-auto`:
      // content taller than a short viewport (320x568) has to scroll, or the
      // call/text/chat actions are cut off with no way to reach them.
      className="fixed inset-0 z-[9999] bg-red-900 flex items-start justify-center overflow-y-auto p-4 pt-20 sm:pt-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="crisis-modal-title"
      aria-describedby="crisis-modal-description"
    >
      {/* Content Container */}
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-2xl max-w-2xl w-full p-5 sm:p-8 border-4 border-red-600 my-auto">
        <CrisisModalHeader t={t} />

        {/* Message */}
        <div id="crisis-modal-description" className="mb-4 sm:mb-8 text-center">
          <p className="text-lg text-gray-700 dark:text-gray-300 mb-2 sm:mb-4">
            {message}
          </p>
          <p className="text-base text-gray-600 dark:text-gray-400">
            {t("crisisModal", "applicationPaused")}
          </p>
          <p className="mt-2 text-base text-gray-600 dark:text-gray-400">
            {t("crisisModal", "worriedAboutSomeone")}
          </p>
        </div>

        <CrisisModalCallAction t={t} handleCallClick={handleCallClick} />
        <CrisisModalAlternateContacts t={t} handleChatClick={handleChatClick} />

        <div className="mt-4 sm:mt-6 text-center">
          <button
            type="button"
            onClick={onGoBack}
            className="min-h-[48px] w-full rounded-lg border-2 border-gray-700 bg-white px-6 py-3 text-lg font-semibold text-gray-900 hover:bg-gray-100 dark:border-gray-300 dark:bg-gray-800 dark:text-white dark:hover:bg-gray-700"
          >
            {t("crisisModal", "goBack")}
          </button>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            {t("crisisModal", "typedTextIsKept")}
          </p>
        </div>

        {/* Footer Message */}
        <div className="mt-8 p-4 bg-gray-100 dark:bg-gray-700 rounded-lg">
          <p className="text-sm text-gray-700 dark:text-gray-300 text-center">
            {t("crisisModal", "youMatter")}
          </p>
        </div>

        <CrisisModalOverseas t={t} />
      </div>

      {/* Screen Reader Announcement */}
      <div className="sr-only" role="status" aria-live="assertive">
        {t("crisisModal", "screenReaderAnnouncement")}
      </div>
    </div>
  );
};

const CrisisModalHeader = ({ t }) => (
  <div className="text-center mb-4 sm:mb-8">
    <div className="hidden sm:inline-flex items-center justify-center w-20 h-20 bg-red-100 dark:bg-red-900 rounded-full mb-4">
      <svg
        className="w-12 h-12 text-red-600 dark:text-red-400"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"
        />
      </svg>
    </div>
    <h1
      id="crisis-modal-title"
      className="text-3xl font-bold text-gray-900 dark:text-white mb-2"
    >
      {t("crisisModal", "weCareAboutYou")}
    </h1>
    <p className="text-xl font-semibold text-red-600 dark:text-red-400">
      {t("crisisModal", "youAreNotAlone")}
    </p>
  </div>
);

const CrisisModalCallAction = ({ t, handleCallClick }) => (
  <div className="mb-4 sm:mb-6">
    <button
      onClick={handleCallClick}
      className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-4 sm:py-6 px-4 sm:px-8 rounded-lg text-2xl flex items-center justify-center gap-3 transition-all duration-200 transform hover:scale-105 shadow-lg"
      aria-label="Call Veterans Crisis Line"
    >
      <svg
        className="w-8 h-8"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"
        />
      </svg>
      <div className="text-left">
        <div className="text-xl">{t("crisisModal", "veteransCrisisLine")}</div>
        <div className="text-2xl sm:text-3xl font-extrabold tracking-wide">
          {CRISIS_RESOURCES.phone.display}
        </div>
      </div>
    </button>
    <p className="text-center text-sm text-gray-500 dark:text-gray-400 mt-2">
      {t("crisisModal", "available247")}
    </p>
  </div>
);

const CrisisModalAlternateContacts = ({ t, handleChatClick }) => (
  <div className="border-t border-gray-200 dark:border-gray-700 pt-4 sm:pt-6 space-y-3 sm:space-y-4">
    <p className="text-center text-sm font-semibold text-gray-600 dark:text-gray-400 mb-3">
      {t("crisisModal", "otherWaysToConnect")}
    </p>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
      {/* Text Option */}
      <a
        href={`sms:${CRISIS_RESOURCES.text.number}`}
        className="flex items-center justify-center gap-2 bg-blue-100 hover:bg-blue-200 dark:bg-blue-900 dark:hover:bg-blue-800 text-blue-900 dark:text-blue-100 font-semibold py-4 px-6 rounded-lg transition-colors duration-200"
        aria-label="Text Veterans Crisis Line"
      >
        <svg
          className="w-5 h-5 shrink-0"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"
          />
        </svg>
        <div>
          <div className="text-xs">{t("crisisModal", "textNow")}</div>
          <div className="font-bold">{CRISIS_RESOURCES.text.number}</div>
        </div>
      </a>

      {/* Chat Option */}
      <button
        onClick={handleChatClick}
        className="flex items-center justify-center gap-2 bg-green-100 hover:bg-green-200 dark:bg-green-900 dark:hover:bg-green-800 text-green-900 dark:text-green-100 font-semibold py-4 px-6 rounded-lg transition-colors duration-200"
        aria-label="Start online chat with Veterans Crisis Line"
      >
        <svg
          className="w-5 h-5 shrink-0"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
          />
        </svg>
        <div>
          <div className="text-xs">{t("crisisModal", "onlineChat")}</div>
          <div className="font-bold text-sm">
            {t("crisisModal", "chatWebsite")}
          </div>
        </div>
      </button>
    </div>
  </div>
);

const CrisisModalOverseas = ({ t }) => {
  const { regions, onBase, chat } = CRISIS_RESOURCES.overseas;
  const link =
    "inline-block py-1 font-semibold underline hover:text-red-700 dark:hover:text-red-300";
  return (
    <div className="mt-6 text-sm text-gray-700 dark:text-gray-300">
      <p className="font-semibold">{t("crisisModal", "internationalUsers")}</p>
      <ul className="mt-1 grid gap-x-6 sm:grid-cols-2">
        {regions.map(({ command, area, display, tel }) => (
          <li key={command}>
            {area} ({command}){" "}
            <a href={tel} className={link}>
              {display}
            </a>
          </li>
        ))}
        <li className="py-1">
          {t("crisisModal", "onBase")}{" "}
          <span className="font-semibold">{onBase}</span>
        </li>
        <li>
          {t("crisisModal", "onlineChat")}{" "}
          <a
            href={CRISIS_RESOURCES.chat.url}
            target="_blank"
            rel="noopener noreferrer"
            className={link}
          >
            {chat}
          </a>
        </li>
      </ul>
      <p className="mt-2">{t("crisisModal", "ttyUsers")}</p>
    </div>
  );
};

export default CrisisModal;
