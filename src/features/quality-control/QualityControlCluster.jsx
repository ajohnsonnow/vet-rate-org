import { lazy, Suspense, useState, useEffect } from "react";
import ReportBugLink from "../../components/ReportBugLink";
import ResponsiveModal from "../../components/common/ResponsiveModal";
import HeaderCloseSlot from "../../components/common/HeaderCloseSlot";
import useCloseLabel from "../../hooks/useCloseLabel";

const DecisionDecoder = lazy(() => import("../../components/DecisionDecoder"));
const RiskAssessment = lazy(() => import("../../components/RiskAssessment"));
const EvidenceGapVisualizer = lazy(
  () => import("../../components/EvidenceGapVisualizer"),
);
const NexusQualityAnalyzer = lazy(
  () => import("../../components/NexusQualityAnalyzer"),
);
const SharkRadar = lazy(() => import("../../components/SharkRadar"));

/**
 * SharkRadar's rose/red gradient header — split out of the cluster to keep
 * it under the max-lines-per-function budget (audit, wave 4).
 */
function SharkRadarHeader({ onClose, onReportBug }) {
  const closeLabel = useCloseLabel();
  return (
    <div className="bg-gradient-to-r from-rose-600 via-red-600 to-rose-600 p-4 shadow-lg">
      <HeaderCloseSlot
        close={
          <button
            onClick={onClose}
            className="grid h-11 w-11 shrink-0 place-items-center text-white hover:bg-white/20 rounded-lg transition-colors"
            aria-label={closeLabel}
          >
            <svg
              className="w-6 h-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        }
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="text-3xl shrink-0">🦈</span>
          <div className="min-w-0">
            <h2
              id="shark-radar-title"
              className="text-xl font-bold text-white flex flex-wrap items-center gap-2"
            >
              Shark Radar{" "}
              <span className="inline-block px-2 py-0.5 bg-white/20 backdrop-blur text-white text-xs font-bold rounded-full">
                AI
              </span>
              <span className="px-1.5 py-0.5 bg-amber-700 text-white text-[10px] font-bold rounded">
                BETA
              </span>
            </h2>
            <p className="text-sm text-rose-100">
              Contract & Email Scanner • AI-Powered Analysis
            </p>
          </div>
        </div>
        <ReportBugLink
          onClick={onReportBug}
          variant="light"
          moduleName="Shark Radar"
        />
      </HeaderCloseSlot>
    </div>
  );
}

/**
 * Quality-control surfaces — five tools veterans run *after* a claim
 * is drafted to stress-test it before submission:
 *   - DecisionDecoder (BVA decision analyzer)
 *   - RiskAssessment ("Poke the Bear" risk calculator)
 *   - EvidenceGapVisualizer (missing-evidence map)
 *   - NexusQualityAnalyzer (nexus-letter scoring against 18,609 BVAs)
 *   - SharkRadar (contract/email scam scanner — rose/red ResponsiveModal)
 *
 * SharkRadar's rose/red gradient header (with its ReportBugLink) is the tool's
 * visual identity; it rides in ResponsiveModal's header slot so the dialog a11y
 * contract (focus trap, ESC, scroll lock) applies without losing that identity.
 *
 * Bridges via App.jsx: openBugSquasher, openAISettings.
 *
 * Extracted from App.jsx (audit #35, B49).
 */
export default function QualityControlCluster() {
  const [showDecisionDecoder, setShowDecisionDecoder] = useState(false);
  const [showRiskAssessment, setShowRiskAssessment] = useState(false);
  const [showEvidenceGap, setShowEvidenceGap] = useState(false);
  const [showNexusQA, setShowNexusQA] = useState(false);
  const [showSharkRadar, setShowSharkRadar] = useState(false);

  useEffect(() => {
    const openDecision = () => setShowDecisionDecoder(true);
    const openRisk = () => setShowRiskAssessment(true);
    const openGap = () => setShowEvidenceGap(true);
    const openNexus = () => setShowNexusQA(true);
    const openShark = () => setShowSharkRadar(true);
    window.addEventListener("openDecisionDecoder", openDecision);
    window.addEventListener("openRiskAssessment", openRisk);
    window.addEventListener("openEvidenceGapVisualizer", openGap);
    window.addEventListener("openNexusQualityAnalyzer", openNexus);
    window.addEventListener("openSharkRadar", openShark);
    return () => {
      window.removeEventListener("openDecisionDecoder", openDecision);
      window.removeEventListener("openRiskAssessment", openRisk);
      window.removeEventListener("openEvidenceGapVisualizer", openGap);
      window.removeEventListener("openNexusQualityAnalyzer", openNexus);
      window.removeEventListener("openSharkRadar", openShark);
    };
  }, []);

  const reportBug = (closeFn) => () => {
    closeFn(false);
    window.dispatchEvent(new CustomEvent("openBugSquasher"));
  };
  const openAISettings = () =>
    window.dispatchEvent(new CustomEvent("openAISettings"));

  return (
    <Suspense fallback={null}>
      {showDecisionDecoder && (
        <DecisionDecoder
          onClose={() => setShowDecisionDecoder(false)}
          onReportBug={reportBug(setShowDecisionDecoder)}
          onOpenAISettings={openAISettings}
        />
      )}
      {showRiskAssessment && (
        <RiskAssessment
          onClose={() => setShowRiskAssessment(false)}
          onReportBug={reportBug(setShowRiskAssessment)}
          onOpenAISettings={openAISettings}
        />
      )}
      {showEvidenceGap && (
        <EvidenceGapVisualizer
          onClose={() => setShowEvidenceGap(false)}
          onReportBug={reportBug(setShowEvidenceGap)}
        />
      )}
      {showNexusQA && (
        <NexusQualityAnalyzer onClose={() => setShowNexusQA(false)} />
      )}
      {showSharkRadar && (
        <ResponsiveModal
          isOpen
          onClose={() => setShowSharkRadar(false)}
          size="2xl"
          labelledBy="shark-radar-title"
          header={
            <SharkRadarHeader
              onClose={() => setShowSharkRadar(false)}
              onReportBug={reportBug(setShowSharkRadar)}
            />
          }
        >
          <SharkRadar />
        </ResponsiveModal>
      )}
    </Suspense>
  );
}
