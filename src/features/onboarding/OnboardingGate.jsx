import { lazy, Suspense, useEffect, useState } from "react";
import DisclaimerSplash from "../../components/DisclaimerSplash";
import ErrorBoundary from "../../components/common/ErrorBoundary";
import AffiliationPickerPrompt from "./AffiliationPickerPrompt";

// The tour and driver.js load after the first screen; the tour starts on a
// timer anyway, so nothing waits on them.
const BootCampTour = lazy(() => import("../../components/BootCampTour"));

const TOUR_COMPLETED_KEY = "vetrate-tour-completed";

// A finished tour is not loaded again until someone asks for it (the User
// Manual's "Start tour" clears the key and sends restartTour); a fresh tour
// then starts by itself.
function useTourWanted() {
  const [wanted, setWanted] = useState(
    () => localStorage.getItem(TOUR_COMPLETED_KEY) !== "true",
  );
  useEffect(() => {
    if (wanted) return undefined;
    const onRestart = () => setWanted(true);
    window.addEventListener("restartTour", onRestart);
    return () => window.removeEventListener("restartTour", onRestart);
  }, [wanted]);
  return wanted;
}

/**
 * Onboarding flow — disclaimer splash on first visit + Boot Camp tour after
 * acknowledgment. Suppresses the tour while the What's New modal is on screen
 * so the two don't fight for attention.
 *
 * Sprint 4 adds an optional one-time affiliation-picker prompt that appears
 * after the disclaimer is acknowledged, before the Boot Camp tour launches.
 * The prompt is fully skippable and non-blocking.
 *
 * Extracted from App.jsx (audit #35, B28). The DisclaimerSplash gates itself
 * internally based on localStorage, so it always mounts; the splash either
 * shows the modal or fires `onAcknowledge` immediately for return visitors.
 *
 * A tour that can't load shows nothing: an error card here would sit at the
 * top of the home screen and push the 988 link under the phone's bottom bar.
 */
export default function OnboardingGate({ whatsNewOpen }) {
  const [acknowledged, setAcknowledged] = useState(
    () => localStorage.getItem("vetrate_disclaimer-acknowledged") === "true",
  );
  const [affiliationPromptDone, setAffiliationPromptDone] = useState(
    () => localStorage.getItem("vetrate_affiliation-prompt-seen") === "true",
  );
  const tourWanted = useTourWanted();

  const handleAcknowledge = () => setAcknowledged(true);
  const handleAffiliationPromptDone = () => {
    localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
    setAffiliationPromptDone(true);
  };

  return (
    <>
      <DisclaimerSplash onAcknowledge={handleAcknowledge} />
      {acknowledged && !affiliationPromptDone && (
        <AffiliationPickerPrompt onDone={handleAffiliationPromptDone} />
      )}
      {acknowledged && affiliationPromptDone && tourWanted && !whatsNewOpen && (
        <ErrorBoundary name="Boot Camp Tour" silent>
          <Suspense fallback={null}>
            <BootCampTour />
          </Suspense>
        </ErrorBoundary>
      )}
    </>
  );
}
