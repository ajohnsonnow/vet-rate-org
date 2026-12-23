import { SUPPORTED_LANGUAGES, useLanguage } from "../contexts/LanguageContext";
import { CRISIS_RESOURCES } from "../utils/crisisInterceptor";
import { useFirstRunSafetyBarVisible } from "../utils/firstRunSafety";

const LINK =
  "flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-md border border-red-300 bg-red-700 px-2 py-1.5 text-center text-xs font-medium leading-tight text-white shadow-lg hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white";

/**
 * The crisis line, tappable above every first-run dialog and the tour.
 *
 * The page's own banner sits under those dialogs (blurred and blocked), so
 * this dock is fixed in the top gutter every dialog already leaves clear for
 * Quick Exit: beside it below 640px, on the left from 640px where Quick Exit
 * moves right. The call link dials 988 and works offline. The dock stops short
 * of Quick Exit at every width and text size, and stays one line high. What
 * fits is decided by the dock's own width in rem (index.css): the call label
 * shortens, and the text line and then the online chat drop out, as it
 * narrows. The call link always stays. Where the screen itself is under 10 rem
 * wide (a phone at 300% text) the dock drops to its own row under Quick Exit.
 */
export default function FirstRunCrisisLink() {
  const visible = useFirstRunSafetyBarVisible();
  const { t, crisisTextLang } = useLanguage();

  if (!visible) return null;

  const [full, textLine, chatLine] = t("header", "crisisBannerText").split(
    " | ",
  );
  const short = full.split(", ")[0];
  const name = t("header", "crisisBanner");
  const dockLang = crisisTextLang("crisisBannerText", "header");

  return (
    <div className="first-run-dock-frame pointer-events-none fixed inset-x-0 top-0 z-[100002]">
      <div
        lang={dockLang}
        dir={SUPPORTED_LANGUAGES[dockLang]?.direction}
        className="first-run-dock pointer-events-auto absolute left-[calc(6.5rem+env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] top-[max(0.75rem,env(safe-area-inset-top))] z-[100002] flex gap-2 overflow-hidden sm:left-[max(0.75rem,env(safe-area-inset-left))] sm:right-[calc(max(0.75rem,env(safe-area-inset-right))+7rem)]"
      >
        <a
          href={CRISIS_RESOURCES.phone.tel}
          aria-label={`${name}: ${full}`}
          data-testid="first-run-crisis-link"
          data-safety-control
          className={`first-run-dock-call ${LINK}`}
        >
          <span className="first-run-dock-full">{full}</span>
          <span className="first-run-dock-short">{short}</span>
          <span className="first-run-dock-number">
            {CRISIS_RESOURCES.phone.primary}
          </span>
        </a>
        <a
          href={`sms:${CRISIS_RESOURCES.text.number}`}
          data-testid="first-run-crisis-text"
          data-safety-control
          className={`first-run-dock-text ${LINK}`}
        >
          {textLine}
        </a>
        <a
          href={CRISIS_RESOURCES.chat.url}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="first-run-crisis-chat"
          data-safety-control
          className={`first-run-dock-chat ${LINK}`}
        >
          {chatLine}
        </a>
      </div>
    </div>
  );
}
