import { useLanguage } from "../contexts/LanguageContext";
import { CRISIS_RESOURCES } from "../utils/crisisInterceptor";
import { useFirstRunSafetyBarVisible } from "../utils/firstRunSafety";

const LINK =
  "flex min-h-[44px] items-center justify-center rounded-md border border-red-300 bg-red-700 px-2 py-1.5 text-center text-xs font-medium leading-tight text-white shadow-lg hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:px-3 sm:text-sm";

/**
 * The crisis line, tappable above every first-run dialog and the tour.
 *
 * The page's own banner sits under those dialogs (blurred and blocked), so
 * this dock is fixed in the top gutter every dialog already leaves clear for
 * Quick Exit: beside it below 640px, on the left from 640px where Quick Exit
 * moves right. The call link dials 988 and works offline. It stays one line
 * high, whatever the text size: the label shortens as the room beside Quick
 * Exit shrinks (index.css), so it never reaches the dialog's close button.
 * From 640px there is room for the text line and the online chat too.
 */
export default function FirstRunCrisisLink() {
  const visible = useFirstRunSafetyBarVisible();
  const { t } = useLanguage();

  if (!visible) return null;

  const [full, textLine, chatLine] = t("header", "crisisBannerText").split(
    " | ",
  );
  const short = full.split(", ")[0];
  const name = t("header", "crisisBanner");

  return (
    <div className="first-run-dock fixed left-[calc(6.5rem+env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] top-[max(0.75rem,env(safe-area-inset-top))] z-[100002] sm:left-[max(0.75rem,env(safe-area-inset-left))] sm:right-auto sm:flex sm:gap-2">
      <a
        href={CRISIS_RESOURCES.phone.tel}
        aria-label={`${name}: ${full}`}
        data-testid="first-run-crisis-link"
        data-safety-control
        className={LINK}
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
        className={`hidden sm:flex ${LINK}`}
      >
        {textLine}
      </a>
      <a
        href={CRISIS_RESOURCES.chat.url}
        target="_blank"
        rel="noopener noreferrer"
        data-testid="first-run-crisis-chat"
        data-safety-control
        className={`hidden sm:flex ${LINK}`}
      >
        {chatLine}
      </a>
    </div>
  );
}
