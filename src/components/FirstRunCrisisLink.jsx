import { useLanguage } from "../contexts/LanguageContext";
import { useFirstRunSafetyBarVisible } from "../utils/firstRunSafety";

/**
 * The crisis line, tappable above every first-run dialog and the tour.
 *
 * The page's own banner sits under those dialogs (blurred and blocked), so
 * this link is fixed in the top gutter every dialog already leaves clear for
 * Quick Exit: beside it below 640px, on the left from 640px where Quick Exit
 * moves right. Same destination as the page banner.
 */
export default function FirstRunCrisisLink() {
  const visible = useFirstRunSafetyBarVisible();
  const { t } = useLanguage();

  if (!visible) return null;

  return (
    <a
      href="https://www.veteranscrisisline.net/"
      target="_blank"
      rel="noopener noreferrer"
      data-testid="first-run-crisis-link"
      data-safety-control
      className="fixed left-[6.5rem] right-3 top-3 z-[100002] flex min-h-[44px] items-center justify-center rounded-md border border-red-300 bg-red-700 px-3 py-1.5 text-center text-xs font-medium leading-tight text-white shadow-lg hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:left-3 sm:right-auto sm:text-sm"
    >
      <span>
        {t("header", "crisisBanner")}: {t("header", "crisisBannerText")}
      </span>
    </a>
  );
}
