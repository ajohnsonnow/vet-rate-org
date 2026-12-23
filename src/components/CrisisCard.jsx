/**
 * Vet-Rate.org - Inline Veterans Crisis Line card
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { useEffect, useRef } from "react";
import { CRISIS_RESOURCES } from "../utils/crisisInterceptor";
import { SUPPORTED_LANGUAGES, useLanguage } from "../contexts/LanguageContext";

const LINK =
  "inline-flex min-h-[44px] items-center font-semibold underline hover:no-underline";

/**
 * Scrolls itself into view when it appears, and again when `keepInView`
 * changes, for a tool that adds content above it.
 */
export default function CrisisCard({ keepInView }) {
  const { t, language, crisisTextLang } = useLanguage();
  const cardLang = crisisTextLang("title", "crisis");
  const card = useRef(null);
  useEffect(() => {
    card.current?.scrollIntoView?.({ block: "nearest" });
  }, [keepInView]);
  const { phone, text, chat } = CRISIS_RESOURCES;
  return (
    <div
      ref={card}
      data-crisis-help
      role="status"
      aria-label={t("crisis", "title")}
      lang={cardLang}
      dir={SUPPORTED_LANGUAGES[cardLang]?.direction}
      className="my-3 rounded-lg border-2 border-blue-700 bg-blue-50 p-3 text-sm text-blue-950 dark:border-blue-400 dark:bg-blue-950 dark:text-blue-50"
    >
      <p className="font-semibold">{t("crisis", "youAreNotAlone")}</p>
      <p>{t("crisis", "message")}</p>
      <div
        lang={language}
        dir={SUPPORTED_LANGUAGES[language]?.direction}
        className="flex flex-wrap gap-x-5"
      >
        <a href={phone.tel} className={LINK}>
          {phone.display}
        </a>
        <a href={`sms:${text.number}`} className={LINK}>
          {text.display}
        </a>
        <a
          href={chat.url}
          target="_blank"
          rel="noopener noreferrer"
          className={LINK}
        >
          {chat.display}
        </a>
      </div>
    </div>
  );
}
