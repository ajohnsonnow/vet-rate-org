import { useLanguage } from "../contexts/LanguageContext";

/**
 * Says when a chosen language is still downloading, or couldn't be loaded and
 * the app is showing English instead. English and the crisis strings ship with
 * the app; every other language loads when it is chosen.
 */
export default function LanguageLoadNotice() {
  const { pendingLanguage, failedLanguage, setLanguage, SUPPORTED_LANGUAGES } =
    useLanguage();
  const name = (code) => SUPPORTED_LANGUAGES[code]?.nativeName ?? code;

  if (pendingLanguage) {
    return (
      <p
        role="status"
        className="above-mobile-nav fixed bottom-4 left-1/2 -translate-x-1/2 z-50 rounded-full bg-gray-900 text-white px-4 py-2 text-sm shadow-lg"
      >
        Loading {name(pendingLanguage)}…
      </p>
    );
  }

  if (failedLanguage) {
    return (
      <div
        role="alert"
        className="above-mobile-nav fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 rounded-xl bg-gray-900 text-white px-4 py-2 text-sm shadow-lg max-w-[calc(100vw-2rem)]"
      >
        <span>
          {name(failedLanguage)} could not be loaded, so the app is showing
          English.
        </span>
        <button
          type="button"
          onClick={() => setLanguage(failedLanguage)}
          className="min-h-[44px] px-3 rounded-lg border border-white/60 font-semibold"
        >
          Try again
        </button>
      </div>
    );
  }

  return null;
}
