import CrisisListener from "../crisis/CrisisListener";
import QuickExitButton from "../../components/QuickExitButton";
import FirstRunCrisisLink from "../../components/FirstRunCrisisLink";
import SecurityBadge from "../../components/SecurityBadge";
import InterruptedImportNotice from "../../components/musterCall/InterruptedImportNotice";
import UnreadableProfileNotice from "../../components/UnreadableProfileNotice";
import LanguageLoadNotice from "../../components/LanguageLoadNotice";
import MobileBottomNavWrapper from "../mobile-nav/MobileBottomNavWrapper";

/**
 * AppShellOverlays — the always-mounted overlay layer that sits at
 * the bottom of the App tree: crisis interception, quick-exit,
 * security badge, and the mobile bottom nav.
 *
 * CrisisListener is SAFETY-CRITICAL (highest z-index, blocks all
 * other UI) and must remain mounted whenever the app is rendering
 * the main shell — do not gate this cluster on any feature flag.
 *
 * `userConditions` is forwarded to MobileBottomNavWrapper for its
 * packetCount + currentRating derivations. Extracted from App.jsx
 * (audit #35, B77).
 */
export default function AppShellOverlays({ userConditions }) {
  return (
    <>
      <CrisisListener />
      <QuickExitButton position="top-right" variant="subtle" />
      <FirstRunCrisisLink />
      <SecurityBadge />
      <InterruptedImportNotice />
      <UnreadableProfileNotice />
      <LanguageLoadNotice />
      <MobileBottomNavWrapper userConditions={userConditions} />
    </>
  );
}
