import { useOptionalLanguage } from "../contexts/LanguageContext";

// The name of a close button: in the chosen language, or in English where the
// component renders outside the language provider. A longer label names its
// own "common" key and its English words.
export default function useCloseLabel(key = "close", english = "Close") {
  return useOptionalLanguage()?.t("common", key) ?? english;
}
