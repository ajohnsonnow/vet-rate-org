import { useOptionalLanguage } from "../contexts/LanguageContext";
import { APP_TRANSLATIONS } from "../i18n/translations";
import { getRateTableFreshness } from "../data/vaPayRatesHistorical";
import { formatRateDate } from "../utils/rateFormat";

/**
 * Tells the reader that VA has probably published newer rates than the table
 * the screen uses. Shows nothing until the next December 1 after that table
 * has passed.
 */
export default function RateTableNotice() {
  const languageContext = useOptionalLanguage();
  const language = languageContext?.language ?? "en";
  const { newerRatesMayExist, newestEffectiveDate } = getRateTableFreshness();
  if (!newerRatesMayExist) return null;

  const text = (
    APP_TRANSLATIONS.tacticalCalc.newerRatesMayExist[language] ??
    APP_TRANSLATIONS.tacticalCalc.newerRatesMayExist.en
  ).replace("{date}", formatRateDate(newestEffectiveDate, language));

  return (
    <p
      role="note"
      className="rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900"
    >
      {text}
    </p>
  );
}
