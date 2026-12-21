import { useState, useEffect } from "react";
import CrisisModal from "../../components/CrisisModal";
import CrisisNotice from "./CrisisNotice";
import { watchTextBoxes } from "./watchTextBoxes";

// The guided tour is painted over the crisis page and holds the mouse and the
// Tab key, so it has to end first. It can be started again from the manual.
const endTour = () =>
  document.querySelector(".driver-popover-close-btn")?.click();

/**
 * Safety-critical crisis interception surface. Mounts globally and listens for:
 *  - `vetrate:crisis` - opens the BLOCKING <CrisisModal> (live user input that
 *    indicates the user themselves may be in crisis); and
 *  - `vetrate:crisis-resources` (AIS-05) - shows the PASSIVE, dismissible
 *    <CrisisNotice>, for history, a quote or low mood in typed text and for
 *    crisis language in an uploaded document. Non-blocking: work continues. It
 *    waits while the crisis page is open.
 * It also runs the crisis check on every free-text box (watchTextBoxes), so a
 * new box is checked without any work in its tool.
 *
 * Extracted from App.jsx (audit #35, B25) to keep the safety-critical surface
 * self-contained - its state, listeners, and render are colocated so a reviewer
 * can audit the whole crisis path in one file.
 */
export default function CrisisListener() {
  const [open, setOpen] = useState(false);
  const [severity, setSeverity] = useState("high");
  const [bannerOpen, setBannerOpen] = useState(false);

  useEffect(() => {
    const handler = (event) => {
      // Nothing is logged: the bug report a veteran sends carries the console.
      const { severity: s } = event.detail || {};
      endTour();
      setSeverity(s || "high");
      setOpen(true);
    };
    const passiveHandler = () => setBannerOpen(true);

    window.addEventListener("vetrate:crisis", handler);
    window.addEventListener("vetrate:crisis-resources", passiveHandler);
    const stopWatching = watchTextBoxes(document);
    return () => {
      window.removeEventListener("vetrate:crisis", handler);
      window.removeEventListener("vetrate:crisis-resources", passiveHandler);
      stopWatching();
    };
  }, []);

  return (
    <>
      {open && (
        <CrisisModal severity={severity} onGoBack={() => setOpen(false)} />
      )}
      {bannerOpen && !open && (
        <CrisisNotice onDismiss={() => setBannerOpen(false)} />
      )}
    </>
  );
}
