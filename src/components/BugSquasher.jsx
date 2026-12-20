import { useState, useEffect, useRef } from "react";
import {
  APP_MODULES,
  BUG_SEVERITY,
  BUG_CATEGORIES,
  getSystemInfo,
  getAppState,
  getStorageInfo,
  getConsoleErrors,
  formatBugReport,
  cleanReportData,
  cleanReportText,
} from "../utils/bugReportUtils";
import { saveBugReport, saveToLocalStorage } from "../utils/bugReportStorage";
import { scrubText } from "../utils/piiScrubber";
import { toPlainEmailText } from "../utils/feedbackEmail";
import ResponsiveModal from "./common/ResponsiveModal";
import HeaderCloseSlot from "./common/HeaderCloseSlot";
import FeedbackEmailActions from "./common/FeedbackEmailActions";

// Ordered module-detection flags — first match wins, mirrors legacy if-chain order.
const MODULE_FLAG_MAP = [
  ["showMyPacket", APP_MODULES.MY_PACKET],
  ["showUserManual", APP_MODULES.USER_MANUAL],
  ["showVAResources", APP_MODULES.VA_RESOURCES],
  ["showTacticalCalculator", APP_MODULES.TACTICAL_CALCULATOR],
  ["showMillionDollarDashboard", APP_MODULES.MILLION_DOLLAR_DASHBOARD],
  ["showWhatIfSandbox", APP_MODULES.WHAT_IF_SANDBOX],
  ["showRetroPayHunter", APP_MODULES.RETRO_PAY_HUNTER],
  ["showTimeMachine", APP_MODULES.TIME_MACHINE],
  ["showSecondaryScout", APP_MODULES.SECONDARY_SCOUT],
  ["showSecondaryScoutLauncher", APP_MODULES.SECONDARY_SCOUT_LAUNCHER],
  ["showCAPSimulator", APP_MODULES.CAP_SIMULATOR],
  ["showPathfinder", APP_MODULES.PATHFINDER],
  ["showClaimNavigator", APP_MODULES.CLAIM_NAVIGATOR],
  ["showMOSHazardMatcher", APP_MODULES.MOS_HAZARD_MATCHER],
  ["showPACTActNavigator", APP_MODULES.PACT_ACT_NAVIGATOR],
  ["showWebOfConditions", APP_MODULES.WEB_OF_CONDITIONS],
  ["showCFileAnalyzer", APP_MODULES.CFILE_ANALYZER],
  ["showBlueButtonXRay", APP_MODULES.BLUE_BUTTON_XRAY],
  ["showRecordSearch", APP_MODULES.RECORD_SEARCH],
  ["showWitnessBench", APP_MODULES.WITNESS_BENCH],
  ["showNexusBuilder", APP_MODULES.NEXUS_BUILDER],
  ["showFormsHelper", APP_MODULES.FORMS_HELPER],
  ["showSymptomLogger", APP_MODULES.SYMPTOM_LOGGER],
  ["showPainPainter", APP_MODULES.PAIN_PAINTER],
  ["showEvidenceTimeline", APP_MODULES.EVIDENCE_TIMELINE],
  ["showFOIAGenerator", APP_MODULES.FOIA_GENERATOR],
  ["showDD214Analyzer", APP_MODULES.DD214_ANALYZER],
  ["showRedTeam", APP_MODULES.RED_TEAM],
  ["showClaimStressTest", APP_MODULES.CLAIM_STRESS_TEST],
  ["showDecisionDecoder", APP_MODULES.DECISION_DECODER],
  ["showDenialDecoder", APP_MODULES.DENIAL_DECODER],
  ["showSharkRadar", APP_MODULES.SHARK_RADAR],
  ["showConsistencyEngine", APP_MODULES.CONSISTENCY_ENGINE],
  ["showEvidenceGapVisualizer", APP_MODULES.EVIDENCE_GAP_VISUALIZER],
  ["showRiskAssessment", APP_MODULES.RISK_ASSESSMENT],
  ["showTDIUBuilder", APP_MODULES.TDIU_BUILDER],
  ["showStateBenefitHunter", APP_MODULES.STATE_BENEFIT_HUNTER],
  ["showTheTribunal", APP_MODULES.THE_TRIBUNAL],
  ["showLegislativeWatchdog", APP_MODULES.LEGISLATIVE_WATCHDOG],
  ["showVSOFinder", APP_MODULES.VSO_FINDER],
  ["showVAAITransparency", APP_MODULES.VA_AI_TRANSPARENCY],
  ["showBackupManager", APP_MODULES.BACKUP_MANAGER],
  ["showCloudSyncManager", APP_MODULES.CLOUD_SYNC],
  ["showAISettings", APP_MODULES.AI_SETTINGS],
  ["showLocalAIPanel", APP_MODULES.LOCAL_AI_PANEL],
  ["showPrivacyPolicy", APP_MODULES.PRIVACY_POLICY],
  ["showAboutUs", APP_MODULES.ABOUT_US],
  ["showContactUs", APP_MODULES.CONTACT_US],
  ["showTermsOfService", APP_MODULES.TERMS_OF_SERVICE],
];

export async function _saveBugReportLocally(reportId, formData, appState) {
  try {
    const systemInfo = formData.includeSystemInfo ? getSystemInfo() : {};
    const currentAppState = formData.includeAppState
      ? getAppState(appState)
      : {};
    const storageInfo = formData.includeStorageInfo ? getStorageInfo() : {};
    const consoleErrors = formData.includeConsoleErrors
      ? getConsoleErrors()
      : [];

    // Save to IndexedDB (sanitized automatically)
    // A file name can hold a surname or the last four of an SSN, so the
    // veteran's own text and the app error are cleaned the same way the
    // formatted report is before anything is stored.
    await saveBugReport(
      cleanReportData({
        report_id: reportId,
        severity: formData.severity,
        category: formData.category,
        module: formData.module,
        diagnosticCode: formData.diagnosticCode,
        userDescription: formData.userDescription,
        stepsToReproduce: formData.stepsToReproduce,
        expectedBehavior: formData.expectedBehavior,
        actualBehavior: formData.actualBehavior,
        additionalContext: formData.additionalContext,
        veteranEmail: formData.veteranEmail || null,
        systemInfo,
        appState: currentAppState,
        storageInfo,
        consoleErrors,
      }),
    );

    // eslint-disable-next-line no-console
    console.log(`✅ Bug report ${reportId} saved to My Tickets (Safe-Squash)`);
  } catch (storageError) {
    // Fallback to localStorage if IndexedDB fails
    console.warn(
      "IndexedDB save failed, using localStorage fallback:",
      storageError,
    );
    saveToLocalStorage({
      report_id: reportId,
      severity: formData.severity?.value,
      category: formData.category,
      module: formData.module,
      userDescription: cleanReportText(formData.userDescription),
      created_at: new Date().toISOString(),
    });
  }
}

// Legacy fallback detection (if currentModule not passed from App.jsx)
// DIAMOND LEVEL: Now supports ALL 45+ tools!
function _detectCurrentModule(state) {
  for (const [flag, moduleValue] of MODULE_FLAG_MAP) {
    if (state[flag]) return moduleValue;
  }
  if (state.selectedResult) return APP_MODULES.DISABILITY_DETAILS;
  return APP_MODULES.SEARCH;
}

export function _buildBugReport(formData, appState) {
  const systemInfo = formData.includeSystemInfo
    ? getSystemInfo()
    : { note: "System info excluded by user" };
  const currentAppState = formData.includeAppState
    ? getAppState(appState)
    : { note: "App state excluded by user" };
  // Counts only: the names of saved claims are never added on their own.
  const storageInfo = formData.includeStorageInfo
    ? { ...getStorageInfo(), savedClaimConditions: [] }
    : { note: "Storage info excluded by user" };
  const consoleErrors = formData.includeConsoleErrors ? getConsoleErrors() : [];

  const reportData = {
    ...formData,
    systemInfo,
    appState: currentAppState,
    storageInfo,
    consoleErrors,
  };

  const text = scrubText(toPlainEmailText(formatBugReport(reportData)));
  // The reply address is typed on purpose so the developer can answer, so it
  // is added after the scrub that would otherwise remove it.
  const reply = formData.veteranEmail.trim();
  return reply ? `${text}\n\nReply email: ${reply}` : text;
}

function _reportSubject(formData, generatedReport) {
  const severity = formData.severity?.label || "Unknown";
  return `[${_extractReportId(generatedReport)}] ${severity} - ${formData.category} Bug Report`;
}

function _extractReportId(generatedReport) {
  const match = generatedReport.match(/Report ID: (BUG-[A-Z0-9]+)/);
  return match ? match[1] : "BUG-UNKNOWN";
}

// DIAMOND LEVEL: Auto-detect current module using smart context tracking.
// Now supports ALL 45+ tools in the app!
function _autoDetectModule(appState, formData, setFormData) {
  // First, check if a module name was passed via ReportBugLink (sessionStorage)
  // This has HIGHEST priority since the user clicked "Bug?" from a specific tool
  const sessionModule = sessionStorage.getItem("bugReport_currentModule");
  if (sessionModule && !formData.module) {
    setFormData((prev) => ({ ...prev, module: sessionModule }));
    // Clear it so it doesn't persist to next bug report
    sessionStorage.removeItem("bugReport_currentModule");
    return; // Don't override with appState detection
  }

  if (appState) {
    // Use the pre-computed currentModule from App.jsx if available
    // This is the "Diamond Level" smart detection the user requested!
    if (appState.currentModule && !formData.module) {
      setFormData((prev) => ({ ...prev, module: appState.currentModule }));
    } else if (!formData.module) {
      // Fallback to legacy detection if currentModule not available
      const detectedModule = _detectCurrentModule(appState);
      setFormData((prev) => ({ ...prev, module: detectedModule }));
    }
  }

  // Auto-fill diagnostic code if viewing a condition
  if (appState.selectedResult?.diagnosticCode && !formData.diagnosticCode) {
    setFormData((prev) => ({
      ...prev,
      diagnosticCode: appState.selectedResult.diagnosticCode,
    }));
  }
}

function _initialFormData(appState) {
  return {
    module: appState.currentModule || "",
    diagnosticCode: appState.selectedResult?.diagnosticCode || "",
    severity: null,
    category: "",
    userDescription: "",
    stepsToReproduce: "",
    expectedBehavior: "",
    actualBehavior: "",
    additionalContext: "",
    includeSystemInfo: true,
    includeAppState: true,
    includeStorageInfo: true,
    includeConsoleErrors: true,
    saveToMyTickets: true, // Save to My Packet for tracking
    veteranEmail: "", // Optional email for follow-up
  };
}

function _computeWizardNav(step, formData, onClose, setStep) {
  const canProceedStep1 =
    formData.module && formData.severity && formData.category;
  const canProceedStep2 = formData.userDescription.trim().length >= 10;

  let backButtonHandler = () => setStep(step - 1);
  if (step === 1) backButtonHandler = onClose;

  const backButtonLabel = step === 1 ? "Cancel" : "← Back";

  return {
    canProceedCurrentStep: step === 1 ? canProceedStep1 : canProceedStep2,
    backButtonHandler,
    backButtonLabel,
  };
}

function BugSquasherHeader({ step, onClose }) {
  return (
    <div className="bg-gradient-to-r from-red-600 to-orange-600 text-white px-6 py-5">
      <HeaderCloseSlot
        close={
          <button
            onClick={onClose}
            className="grid h-11 w-11 shrink-0 place-items-center text-white/80 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
            aria-label="Close bug reporter"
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
          <div className="bg-white/20 rounded-xl p-2">
            <svg
              className="w-8 h-8"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
          </div>
          <div className="min-w-0">
            <h2 id="bug-squasher-title" className="text-2xl font-bold">
              🐛 Bug Squasher
            </h2>
            <p className="text-red-100 text-sm">Help me fix issues quickly</p>
          </div>
        </div>
      </HeaderCloseSlot>

      {/* Progress Steps */}
      <div className="flex items-center justify-between mt-6">
        {[1, 2, 3].map((s) => {
          let connectorClass = "hidden";
          if (s < 3) connectorClass = step > s ? "bg-white" : "bg-white/30";
          return (
            <div key={s} className="flex items-center flex-1">
              <div
                className={`flex items-center justify-center w-8 h-8 rounded-full font-bold text-sm ${
                  step >= s ? "bg-white text-red-600" : "bg-white/30 text-white"
                }`}
              >
                {step > s ? "✓" : s}
              </div>
              <div
                className={`flex-1 h-1 mx-2 rounded ${connectorClass}`}
              ></div>
            </div>
          );
        })}
      </div>
      <div className="flex justify-between text-xs text-red-100 mt-2 px-1">
        <span>Classification</span>
        <span className="ml-6">Description</span>
        <span>Review & Email</span>
      </div>
    </div>
  );
}

function BugSquasherFooter({
  step,
  canProceedCurrentStep,
  backButtonHandler,
  backButtonLabel,
  onNext,
  onClose,
}) {
  return (
    <div className="flex justify-between items-center">
      <button
        onClick={backButtonHandler}
        className="min-h-[44px] px-4 py-2 font-medium text-gray-700 transition-colors hover:text-gray-900 dark:text-gray-300 dark:hover:text-gray-100"
      >
        {backButtonLabel}
      </button>

      {step < 3 ? (
        <button
          onClick={onNext}
          disabled={!canProceedCurrentStep}
          className={`min-h-[44px] px-6 py-2 rounded-lg font-semibold transition-all ${
            canProceedCurrentStep
              ? "bg-red-600 text-white hover:bg-red-700"
              : "bg-gray-300 text-gray-500 cursor-not-allowed"
          }`}
        >
          {step === 2 ? "Prepare Email →" : "Next →"}
        </button>
      ) : (
        <button
          onClick={onClose}
          className="min-h-[44px] px-6 py-2 bg-green-700 text-white rounded-lg font-semibold hover:bg-green-800 transition-colors"
        >
          Done
        </button>
      )}
    </div>
  );
}

function BugSquasherSeverityPicker({ formData, onInputChange }) {
  return (
    <div role="group" aria-labelledby="bug-squasher-severity-label">
      <p
        id="bug-squasher-severity-label"
        className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
      >
        Bug Severity <span className="text-red-500">*</span>
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {Object.entries(BUG_SEVERITY).map(([key, sev]) => (
          <button
            key={key}
            type="button"
            aria-pressed={formData.severity?.value === sev.value}
            onClick={() => onInputChange("severity", sev)}
            className={`p-3 rounded-lg border-2 text-left transition-all ${
              formData.severity?.value === sev.value
                ? "border-red-500 bg-red-50 dark:bg-red-900/30"
                : "border-gray-200 dark:border-gray-600 hover:border-red-300"
            }`}
          >
            <span className="text-lg mr-2">{sev.emoji}</span>
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
              {sev.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function BugSquasherStep1Classification({ formData, onInputChange }) {
  return (
    <div className="space-y-6">
      <div className="bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-700 rounded-lg p-4">
        <p className="text-sm text-blue-800 dark:text-blue-200">
          <strong>💡 Tip:</strong> The more details you provide, the faster I
          can squash this bug! On the next step you choose which technical
          details go in the email, and you see the full text before you open it.
        </p>
      </div>

      {/* Module Selection */}
      <div>
        <label
          htmlFor="bug-squasher-module"
          className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
        >
          Which module were you using? <span className="text-red-500">*</span>
        </label>
        <select
          id="bug-squasher-module"
          value={formData.module}
          onChange={(e) => onInputChange("module", e.target.value)}
          className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-red-500 focus:border-transparent"
        >
          <option value="">Select a module...</option>
          {Object.entries(APP_MODULES).map(([key, value]) => (
            <option key={key} value={value}>
              {value}
            </option>
          ))}
        </select>
      </div>

      {/* Diagnostic Code */}
      <div>
        <label
          htmlFor="bug-squasher-diagnostic-code"
          className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
        >
          Diagnostic Code (if applicable)
        </label>
        <input
          id="bug-squasher-diagnostic-code"
          type="text"
          value={formData.diagnosticCode}
          onChange={(e) => onInputChange("diagnosticCode", e.target.value)}
          placeholder="e.g., 9411, 5003"
          className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-red-500 focus:border-transparent"
        />
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
          Enter the diagnostic code you were viewing when the bug occurred
        </p>
      </div>

      <BugSquasherSeverityPicker
        formData={formData}
        onInputChange={onInputChange}
      />

      <div>
        <label
          htmlFor="bug-squasher-category"
          className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
        >
          Bug Category <span className="text-red-500">*</span>
        </label>
        <select
          id="bug-squasher-category"
          value={formData.category}
          onChange={(e) => onInputChange("category", e.target.value)}
          className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-red-500 focus:border-transparent"
        >
          <option value="">Select category...</option>
          {Object.entries(BUG_CATEGORIES).map(([key, value]) => (
            <option key={key} value={value}>
              {value}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function BugSquasherExpectedActualFields({ formData, onInputChange }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <label
          htmlFor="bug-squasher-expected"
          className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
        >
          Expected Behavior
        </label>
        <textarea
          id="bug-squasher-expected"
          value={formData.expectedBehavior}
          onChange={(e) => onInputChange("expectedBehavior", e.target.value)}
          placeholder="What should have happened?"
          rows={3}
          className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-red-500 focus:border-transparent resize-none"
        />
      </div>
      <div>
        <label
          htmlFor="bug-squasher-actual"
          className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
        >
          Actual Behavior
        </label>
        <textarea
          id="bug-squasher-actual"
          value={formData.actualBehavior}
          onChange={(e) => onInputChange("actualBehavior", e.target.value)}
          placeholder="What actually happened?"
          rows={3}
          className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-red-500 focus:border-transparent resize-none"
        />
      </div>
    </div>
  );
}

function BugSquasherDescriptionFields({ formData, onInputChange }) {
  return (
    <>
      <div>
        <label
          htmlFor="bug-squasher-description"
          className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
        >
          Describe the bug <span className="text-red-500">*</span>
        </label>
        <textarea
          id="bug-squasher-description"
          value={formData.userDescription}
          onChange={(e) => onInputChange("userDescription", e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.ctrlKey) {
              e.preventDefault();
              const stepsField = document.querySelector(
                'textarea[placeholder*="Steps to reproduce"]',
              );
              if (stepsField) stepsField.focus();
            }
          }}
          placeholder="What went wrong? Be as specific as possible... (Ctrl+Enter to next field, Shift+Enter for new line)"
          rows={4}
          className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-red-500 focus:border-transparent resize-none"
        />
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
          {formData.userDescription.length}/10 characters minimum
        </p>
      </div>

      {/* Steps to Reproduce */}
      <div>
        <label
          htmlFor="bug-squasher-steps"
          className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
        >
          Steps to Reproduce
        </label>
        <textarea
          id="bug-squasher-steps"
          value={formData.stepsToReproduce}
          onChange={(e) => onInputChange("stepsToReproduce", e.target.value)}
          placeholder="1. Go to...\n2. Click on...\n3. Enter...\n4. Bug appears when..."
          rows={4}
          className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-red-500 focus:border-transparent resize-none"
        />
      </div>

      <BugSquasherExpectedActualFields
        formData={formData}
        onInputChange={onInputChange}
      />

      {/* Additional Context */}
      <div>
        <label
          htmlFor="bug-squasher-context"
          className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
        >
          Additional Context
        </label>
        <textarea
          id="bug-squasher-context"
          value={formData.additionalContext}
          onChange={(e) => onInputChange("additionalContext", e.target.value)}
          placeholder="Any other details that might help (screenshots link, specific data, etc.)"
          rows={3}
          className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-red-500 focus:border-transparent resize-none"
        />
      </div>
    </>
  );
}

const PRIVACY_CONTROL_ITEMS = [
  {
    key: "includeSystemInfo",
    label: "System Information",
    desc: "Browser, screen size, timezone",
  },
  {
    key: "includeAppState",
    label: "Application State",
    desc: "Current view, search terms, active features",
  },
  {
    key: "includeStorageInfo",
    label: "Storage Information",
    desc: "How many claims are saved and the theme setting (no claim names)",
  },
  {
    key: "includeConsoleErrors",
    label: "Console Logs & Errors",
    desc: "Captures errors, warnings, and relevant logs from the console - helps identify the root cause",
  },
];

function BugSquasherPrivacyControls({ formData, onInputChange }) {
  return (
    <div className="bg-gray-50 dark:bg-gray-700/50 rounded-lg p-4">
      <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
        🔒 Privacy Controls - What to include in report:
      </h4>
      <div className="space-y-2">
        {PRIVACY_CONTROL_ITEMS.map((item) => (
          <label /* eslint-disable-line jsx-a11y/label-has-associated-control */
            key={item.key}
            className="flex items-start gap-3 cursor-pointer"
          >
            <input
              type="checkbox"
              checked={formData[item.key]}
              onChange={(e) => onInputChange(item.key, e.target.checked)}
              className="mt-1 w-4 h-4 text-red-600 rounded focus:ring-red-500"
            />
            <div>
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                {item.label}
              </span>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {item.desc}
              </p>
            </div>
          </label>
        ))}
      </div>
    </div>
  );
}

function BugSquasherTrackingOptions({ formData, onInputChange }) {
  return (
    <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700 rounded-lg p-4 space-y-4">
      <h4 className="text-sm font-semibold text-red-800 dark:text-red-200 flex items-center gap-2">
        <span>📋</span> Tracking & Follow-up
      </h4>

      {/* Save to My Tickets */}
      {/* eslint-disable-next-line jsx-a11y/label-has-associated-control */}
      <label className="flex items-start gap-3 cursor-pointer">
        <input
          type="checkbox"
          checked={formData.saveToMyTickets}
          onChange={(e) => onInputChange("saveToMyTickets", e.target.checked)}
          className="mt-1 w-4 h-4 text-red-600 rounded focus:ring-red-500"
        />
        <div>
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
            Save to My Tickets
          </span>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Keep a copy of this report in your My Packet on this device when you
            open the email.
          </p>
        </div>
      </label>

      {/* Optional Email */}
      <div>
        <label
          htmlFor="bug-squasher-reply-email"
          className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1"
        >
          Email Address (Optional)
        </label>
        <input
          id="bug-squasher-reply-email"
          type="email"
          autoComplete="email"
          value={formData.veteranEmail}
          onChange={(e) => onInputChange("veteranEmail", e.target.value)}
          placeholder="email@example.com"
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-red-500 focus:border-transparent text-sm"
        />
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 italic">
          Leave blank to stay anonymous. If you fill it in, it is added to the
          email text so I can reply to you.
        </p>
      </div>
    </div>
  );
}

function BugSquasherStep2Description({ formData, onInputChange }) {
  return (
    <div className="space-y-6">
      <BugSquasherDescriptionFields
        formData={formData}
        onInputChange={onInputChange}
      />
      <BugSquasherPrivacyControls
        formData={formData}
        onInputChange={onInputChange}
      />
      <BugSquasherTrackingOptions
        formData={formData}
        onInputChange={onInputChange}
      />
    </div>
  );
}

function BugSquasherRoadmapCta({ onOpenRoadmap, onClose }) {
  if (!onOpenRoadmap) return null;
  return (
    <div className="pt-4 border-t border-gray-200 dark:border-gray-700">
      <p className="text-sm text-gray-700 dark:text-gray-300 mb-3">
        🗺️ See what&apos;s being built & vote on features:
      </p>
      <button
        onClick={() => {
          onClose();
          onOpenRoadmap();
        }}
        className="inline-flex min-h-[44px] items-center gap-2 px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg font-medium transition-colors"
      >
        View Community Roadmap
      </button>
    </div>
  );
}

function BugSquasherStep3Review({
  generatedReport,
  subject,
  onOpenEmail,
  onOpenRoadmap,
  onClose,
}) {
  return (
    <div className="space-y-4">
      <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
        Your report is ready. This is the full text that will go in your email,
        including the technical details you chose. Go back a step to change what
        is included.
      </p>

      <div>
        <label
          htmlFor="bug-squasher-email-text"
          className="mb-2 block text-sm font-semibold text-gray-700 dark:text-gray-300"
        >
          Full text of your email
        </label>
        <textarea
          id="bug-squasher-email-text"
          readOnly
          value={generatedReport}
          className="w-full h-72 px-4 py-3 border border-gray-400 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-900 text-gray-800 dark:text-gray-200 font-mono text-xs resize-none"
        />
      </div>

      <FeedbackEmailActions
        subject={subject}
        body={generatedReport}
        onOpen={onOpenEmail}
      />

      <BugSquasherRoadmapCta onOpenRoadmap={onOpenRoadmap} onClose={onClose} />
    </div>
  );
}

function BugSquasher({ onClose, appState = {}, onOpenRoadmap }) {
  const [step, setStep] = useState(1);
  const [generatedReport, setGeneratedReport] = useState("");

  // Form state
  const [formData, setFormData] = useState(() => _initialFormData(appState));

  useEffect(() => {
    _autoDetectModule(appState, formData, setFormData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appState]);

  const handleInputChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleGenerateReport = () => {
    setGeneratedReport(_buildBugReport(formData, appState));
    setStep(3);
  };

  const savedLocally = useRef(false);
  const handleOpenEmail = () => {
    if (!formData.saveToMyTickets || savedLocally.current) return;
    savedLocally.current = true;
    _saveBugReportLocally(
      _extractReportId(generatedReport),
      formData,
      appState,
    );
  };

  const { canProceedCurrentStep, backButtonHandler, backButtonLabel } =
    _computeWizardNav(step, formData, onClose, setStep);

  const footer = (
    <BugSquasherFooter
      step={step}
      canProceedCurrentStep={canProceedCurrentStep}
      backButtonHandler={backButtonHandler}
      backButtonLabel={backButtonLabel}
      onNext={() => (step === 2 ? handleGenerateReport() : setStep(step + 1))}
      onClose={onClose}
    />
  );

  return (
    <ResponsiveModal
      isOpen
      onClose={onClose}
      size="lg"
      zIndex={100}
      labelledBy="bug-squasher-title"
      footer={footer}
      header={<BugSquasherHeader step={step} onClose={onClose} />}
    >
      {step === 1 && (
        <BugSquasherStep1Classification
          formData={formData}
          onInputChange={handleInputChange}
        />
      )}

      {step === 2 && (
        <BugSquasherStep2Description
          formData={formData}
          onInputChange={handleInputChange}
        />
      )}

      {step === 3 && (
        <BugSquasherStep3Review
          generatedReport={generatedReport}
          subject={_reportSubject(formData, generatedReport)}
          onOpenEmail={handleOpenEmail}
          onOpenRoadmap={onOpenRoadmap}
          onClose={onClose}
        />
      )}
    </ResponsiveModal>
  );
}

export default BugSquasher;
