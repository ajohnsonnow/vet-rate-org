import { useOptionalLanguage } from "../contexts/LanguageContext";

// The name of a close button: in the chosen language, or in English where the
// component renders outside the language provider.
export default function useCloseLabel() {
  return useOptionalLanguage()?.t("common", "close") ?? "Close";
}
