import { useState, useEffect } from "react";
import UpdateBanner from "../../components/UpdateBanner";
import ServiceWorkerUpdateNotice from "../../components/ServiceWorkerUpdateNotice";
import { useServiceWorkerUpdate } from "./useServiceWorkerUpdate";
import WhatsNewModal from "../../components/WhatsNewModal";
import { APP_VERSION, LAST_SEEN_VERSION_KEY } from "../../utils/version";
import {
  startUpdateChecker,
  stopUpdateChecker,
  applyUpdate,
} from "../../utils/updateChecker";
import { generateWhatsNewChangelog } from "../../utils/changelogGenerator";

/**
 * Live-ops update + What's-New orchestrator.
 *
 * Owns all state, lifecycle, and JSX for the update banner and the "What's New"
 * changelog modal so App.jsx no longer has to. Returns the two pieces of JSX
 * plus a `whatsNewOpen` flag the caller can read to gate other UI (e.g. the
 * onboarding BootCampTour, which suppresses itself while the modal is visible).
 *
 * Extracted from App.jsx (audit #35, B25). Behavior preserved verbatim:
 *   1. On mount, if TOS already accepted and current version unseen, open modal.
 *   2. Subscribe to `tosAccepted` event for first-time acceptance.
 *   3. Run the SW update checker; surface a dismissible banner when an update
 *      is available; "Apply" forces a hard reload.
 *   4. Show a small dismissible notice when a new service worker is waiting
 *      (`sw-update-available`); see useServiceWorkerUpdate.
 */
async function openWhatsNew(setReleaseNotes, setShowWhatsNew) {
  // Open before the notes arrive: the guided tour waits on this flag.
  setShowWhatsNew(true);
  try {
    const notes = await generateWhatsNewChangelog();
    if (notes?.changelog.length) {
      setReleaseNotes(notes);
      return;
    }
  } catch (err) {
    console.warn("Could not load the changelog:", err);
  }
  setShowWhatsNew(false);
}

export function useUpdateOrchestrator() {
  const [updateAvailable, setUpdateAvailable] = useState(null);
  const [showUpdateBanner, setShowUpdateBanner] = useState(false);
  const [showWhatsNew, setShowWhatsNew] = useState(false);
  const [releaseNotes, setReleaseNotes] = useState(null);

  // On mount: if TOS was previously accepted and the current version hasn't
  // been seen yet, surface the What's New modal immediately. Also start the
  // service-worker update checker.
  useEffect(() => {
    const tosAccepted = localStorage.getItem("vet-rate-tos-accepted");
    const lastSeenVersion = localStorage.getItem(LAST_SEEN_VERSION_KEY);

    if (tosAccepted && lastSeenVersion !== APP_VERSION) {
      // eslint-disable-next-line no-console
      console.log(
        `📰 New version detected: ${APP_VERSION} (last seen: ${lastSeenVersion || "none"})`,
      );
      openWhatsNew(setReleaseNotes, setShowWhatsNew);
      localStorage.setItem(LAST_SEEN_VERSION_KEY, APP_VERSION);
    }

    startUpdateChecker((updateInfo) => {
      // eslint-disable-next-line no-console
      console.log("🆕 Update available:", updateInfo);
      setUpdateAvailable(updateInfo);
      setShowUpdateBanner(true);
    });

    return () => stopUpdateChecker();
  }, []);

  // Listen for first-time TOS acceptance — show What's New for new users too.
  useEffect(() => {
    const handleTosAccepted = () => {
      const lastSeenVersion = localStorage.getItem(LAST_SEEN_VERSION_KEY);
      if (lastSeenVersion === APP_VERSION) return;

      // eslint-disable-next-line no-console
      console.log(
        `📰 TOS accepted - showing What's New for version ${APP_VERSION}`,
      );
      openWhatsNew(setReleaseNotes, setShowWhatsNew);
      localStorage.setItem(LAST_SEEN_VERSION_KEY, APP_VERSION);
    };

    window.addEventListener("tosAccepted", handleTosAccepted);
    return () => window.removeEventListener("tosAccepted", handleTosAccepted);
  }, []);

  const swUpdate = useServiceWorkerUpdate();
  const versionBannerShown = Boolean(showUpdateBanner && updateAvailable);

  const updateBanner = (
    <>
      {versionBannerShown && (
        <UpdateBanner
          onApplyUpdate={() => applyUpdate()}
          onDismiss={() => setShowUpdateBanner(false)}
          updateInfo={updateAvailable}
        />
      )}
      {swUpdate.visible && !versionBannerShown && (
        <ServiceWorkerUpdateNotice
          onReload={swUpdate.apply}
          onDismiss={swUpdate.dismiss}
        />
      )}
    </>
  );

  const whatsNewModal =
    showWhatsNew && releaseNotes ? (
      <WhatsNewModal
        changelog={releaseNotes.changelog}
        date={releaseNotes.date}
        version={APP_VERSION}
        onClose={() => setShowWhatsNew(false)}
      />
    ) : null;

  return { whatsNewOpen: showWhatsNew, updateBanner, whatsNewModal };
}
