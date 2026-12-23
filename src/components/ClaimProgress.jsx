/**
 * Vet-Rate.org - The Readiness Gauge (Claim Completeness Tracker)
 *
 * Visual indicator showing how "complete" a veteran's claim packet is.
 * Checks for the "Holy Trinity" of a strong claim:
 * 1. Current Diagnosis (medical evidence)
 * 2. In-Service Event/Stressor (what happened)
 * 3. Nexus Letter (the link between 1 and 2)
 *
 * INTEGRATED with ClaimNavigator - syncs evidence state bidirectionally
 *
 * Built by a fellow veteran. "Know when you're ready to file."
 */

import { useState, useEffect } from "react";
import {
  CheckCircle,
  AlertCircle,
  Circle,
  FileText,
  Stethoscope,
  Link as LinkIcon,
} from "lucide-react";

// Integration bridge for ClaimNavigator sync
import { getBigThreeStatus, readStored } from "../utils/claimIntegration";
import { logger } from "../utils/logger";

// Saved-claim records come from storage and from imports, so any field can be
// missing or the wrong type. Only text and finite numbers name a condition.
const asText = (value) => {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
};

const readSavedClaims = () => {
  try {
    const parsed = JSON.parse(readStored("vet_rate_saved_claims") || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    // Corrupt or restricted localStorage just means we skip this signal.
    logger.debug("ClaimProgress: saved-claims lookup failed", {
      error: String(err),
    });
    return [];
  }
};

// Reads the "Big 3" evidence signals for a condition from localStorage /
// the ClaimNavigator integration bridge.
const computeBigThreeStatus = (conditionCode, conditionName) => {
  const storageKey =
    conditionCode || conditionName.toLowerCase().replace(/\s+/g, "-");

  // First check if ClaimNavigator has Big 3 data via integration bridge
  const navigatorBig3 = getBigThreeStatus(conditionName || conditionCode);

  // 1. Check for Diagnosis/Medical Description
  const diagnosisKey = `${storageKey}_diagnosis`;
  const medicalDescription = readStored(diagnosisKey) || "";

  // A condition saved to My Packet implies a confirmed diagnosis
  const wanted = conditionName.toLowerCase();
  const hasSavedClaim =
    wanted !== "" &&
    readSavedClaims().some(
      (c) =>
        typeof c?.conditionName === "string" &&
        c.conditionName.trim().toLowerCase() === wanted,
    );

  const hasDiagnosis =
    navigatorBig3.diagnosis ||
    hasSavedClaim ||
    (medicalDescription && medicalDescription.trim().length > 50);

  // 2. Check for In-Service Event/Stressor
  const eventKey = `${storageKey}_event`;
  const inServiceEvent = readStored(eventKey) || "";
  const hasInServiceEvent =
    navigatorBig3.event ||
    (inServiceEvent && inServiceEvent.trim().length > 50);

  // 3. Check for Nexus Letter
  const nexusKey = `${storageKey}_nexus`;
  const nexusLetter = readStored(nexusKey) || "";
  const hasNexus =
    navigatorBig3.nexus || (nexusLetter && nexusLetter.trim().length > 100);

  return { hasDiagnosis, hasInServiceEvent, hasNexus };
};

// Turns Big-3 status into a completeness score + the list of missing items.
const computeMissingItems = ({ hasDiagnosis, hasInServiceEvent, hasNexus }) => {
  let score = 0;
  const missing = [];

  if (hasDiagnosis) {
    score += 33;
  } else {
    missing.push({
      icon: Stethoscope,
      label: "Medical Diagnosis/Symptoms",
      description: "Describe your current condition and symptoms in detail",
    });
  }

  if (hasInServiceEvent) {
    score += 33;
  } else {
    missing.push({
      icon: FileText,
      label: "In-Service Event/Stressor",
      description:
        "Document what happened during your service that caused this condition",
    });
  }

  if (hasNexus) {
    score += 34;
  } else {
    missing.push({
      icon: LinkIcon,
      label: "Nexus Letter Draft",
      description:
        "Generate a medical nexus letter linking your condition to service",
    });
  }

  return { score, missing };
};

// Gauge color scheme based on completeness percentage.
const getGaugeColors = (completeness) => {
  if (completeness === 0)
    return {
      stroke: "text-gray-300",
      fill: "text-gray-400",
      bg: "bg-gray-100",
    };
  if (completeness < 50)
    return { stroke: "text-red-500", fill: "text-red-600", bg: "bg-red-50" };
  if (completeness < 100)
    return {
      stroke: "text-yellow-500",
      fill: "text-yellow-600",
      bg: "bg-yellow-50",
    };
  return {
    stroke: "text-green-500",
    fill: "text-green-600",
    bg: "bg-green-50",
  };
};

const ReadinessGauge = ({ completeness, color }) => {
  const size = 200;
  const strokeWidth = 16;
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const offset = circumference - (completeness / 100) * circumference;

  return (
    <div className="flex justify-center mb-6">
      <div className="relative">
        <svg width={size} height={size} className="transform -rotate-90">
          {/* Background circle */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="currentColor"
            strokeWidth={strokeWidth}
            fill="none"
            className="text-gray-200"
          />
          {/* Progress circle */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="currentColor"
            strokeWidth={strokeWidth}
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            className={`${color.stroke} transition-all duration-1000 ease-out`}
          />
        </svg>

        {/* Center text */}
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className={`text-5xl font-bold ${color.fill}`}>
            {completeness}%
          </div>
          <div className="text-sm text-gray-500 mt-1">Complete</div>
        </div>
      </div>
    </div>
  );
};

const ClaimStatusMessage = ({ completeness }) => {
  if (completeness === 100) {
    return (
      <div className="text-center">
        <CheckCircle className="w-8 h-8 text-green-600 mx-auto mb-2" />
        <p className="font-bold text-green-900">Ready to File!</p>
        <p className="text-sm text-green-800 mt-1">
          You have all three essential components. Your claim packet is
          complete.
        </p>
      </div>
    );
  }

  if (completeness === 0) {
    return (
      <div className="text-center">
        <Circle className="w-8 h-8 text-gray-400 mx-auto mb-2" />
        <p className="font-bold text-gray-700">Not Started</p>
        <p className="text-sm text-gray-600 mt-1">
          Select a condition and start building your claim packet.
        </p>
      </div>
    );
  }

  // The box's gauge colour is a 500 step, too light for text on its -50 fill.
  const textColor = completeness < 50 ? "text-red-800" : "text-yellow-800";
  return (
    <div className={`text-center ${textColor}`}>
      <AlertCircle className="w-8 h-8 text-current mx-auto mb-2 opacity-70" />
      <p className="font-bold text-current">In Progress</p>
      <p className="text-sm opacity-90 mt-1">
        You&apos;re making progress, but your claim needs more evidence.
      </p>
    </div>
  );
};

const MissingItemsChecklist = ({ missingItems }) => {
  const items = missingItems.filter(
    (item) => item && typeof item.label === "string",
  );
  if (items.length === 0) return null;
  return (
    <div className="space-y-3">
      <h4 className="font-semibold text-gray-900 text-sm uppercase tracking-wide">
        ⚠️ Still Needed:
      </h4>
      {items.map((item) => (
        <div
          key={item.label}
          className="flex items-start gap-3 p-3 bg-white border-2 border-gray-200 rounded-lg hover:border-blue-300 transition-colors"
        >
          {item.icon ? (
            <item.icon className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
          ) : (
            <Circle className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
          )}
          <div className="flex-1">
            <p className="font-semibold text-gray-900 text-sm">{item.label}</p>
            {typeof item.description === "string" && (
              <p className="text-xs text-gray-600 mt-1">{item.description}</p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};

const CompletedItemsList = ({ checklist }) => {
  if (
    !checklist.hasDiagnosis &&
    !checklist.hasInServiceEvent &&
    !checklist.hasNexus
  ) {
    return null;
  }

  return (
    <div className="mt-6 pt-6 border-t border-gray-200">
      <h4 className="font-semibold text-gray-900 text-sm uppercase tracking-wide mb-3">
        ✅ Completed:
      </h4>
      <div className="space-y-2">
        {checklist.hasDiagnosis && (
          <div className="flex items-center gap-2 text-sm text-green-700">
            <CheckCircle className="w-4 h-4" />
            <span>Medical Diagnosis/Symptoms</span>
          </div>
        )}
        {checklist.hasInServiceEvent && (
          <div className="flex items-center gap-2 text-sm text-green-700">
            <CheckCircle className="w-4 h-4" />
            <span>In-Service Event/Stressor</span>
          </div>
        )}
        {checklist.hasNexus && (
          <div className="flex items-center gap-2 text-sm text-green-700">
            <CheckCircle className="w-4 h-4" />
            <span>Nexus Letter Draft</span>
          </div>
        )}
      </div>
    </div>
  );
};

const ClaimProgressHelpText = () => (
  <div className="mt-6 pt-6 border-t border-gray-200">
    <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
      <p className="text-xs text-blue-900">
        <strong>The &quot;Holy Trinity&quot; of VA Claims:</strong>
      </p>
      <ul className="text-xs text-blue-800 mt-2 space-y-1 ml-4 list-disc">
        <li>
          <strong>Diagnosis:</strong> Medical proof you have the condition
        </li>
        <li>
          <strong>In-Service Event:</strong> Proof something happened in service
        </li>
        <li>
          <strong>Nexus:</strong> Medical opinion linking the two together
        </li>
      </ul>
      <p className="text-xs text-blue-800 mt-3">
        All three are required for a successful claim, but you do not have to
        finish all three before you file. Filing sooner can protect your
        effective date. An Intent to File holds your date for one year from the
        day VA receives it, and VA must receive a complete claim within that
        year. You can add evidence after you file. A Veterans Service
        Organization (VSO) can help you decide when to file.
      </p>
    </div>
  </div>
);

const ClaimProgress = ({
  conditionCode: rawConditionCode,
  conditionName: rawConditionName,
  className = "",
}) => {
  const conditionCode = asText(rawConditionCode);
  const conditionName = asText(rawConditionName);
  const [completeness, setCompleteness] = useState(0);
  const [missingItems, setMissingItems] = useState([]);
  const [checklist, setChecklist] = useState({
    hasDiagnosis: false,
    hasInServiceEvent: false,
    hasNexus: false,
  });

  useEffect(() => {
    calculateCompleteness();

    // Listen for updates from ClaimNavigator
    const handleNavigatorUpdate = (e) => {
      if (e.detail?.type === "evidence_sync") {
        calculateCompleteness();
      }
    };

    // Listen for Big 3 updates from any source
    const handleBigThreeUpdate = () => {
      calculateCompleteness();
    };

    window.addEventListener("claimNavigatorUpdate", handleNavigatorUpdate);
    window.addEventListener("bigThreeUpdate", handleBigThreeUpdate);

    return () => {
      window.removeEventListener("claimNavigatorUpdate", handleNavigatorUpdate);
      window.removeEventListener("bigThreeUpdate", handleBigThreeUpdate);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conditionCode, conditionName]);

  const calculateCompleteness = () => {
    if (!conditionCode && !conditionName) {
      setCompleteness(0);
      setChecklist({
        hasDiagnosis: false,
        hasInServiceEvent: false,
        hasNexus: false,
      });
      setMissingItems([{ icon: Circle, label: "Select a condition to begin" }]);
      return;
    }

    const bigThree = computeBigThreeStatus(conditionCode, conditionName);
    setChecklist(bigThree);

    const { score, missing } = computeMissingItems(bigThree);
    setCompleteness(score);
    setMissingItems(missing);
  };

  const color = getGaugeColors(completeness);

  return (
    <div className={`claim-progress ${className}`}>
      {/* Header */}
      <div className="mb-6 text-center">
        <h3 className="text-lg font-bold text-gray-900 mb-1">
          Claim Readiness
        </h3>
        {conditionName && (
          <p className="text-sm text-gray-600">{conditionName}</p>
        )}
      </div>

      <ReadinessGauge completeness={completeness} color={color} />

      {/* Status Message */}
      <div
        className={`${color.bg} border border-current rounded-lg p-4 mb-4 ${color.stroke}`}
      >
        <ClaimStatusMessage completeness={completeness} />
      </div>

      <MissingItemsChecklist missingItems={missingItems} />

      <CompletedItemsList checklist={checklist} />

      <ClaimProgressHelpText />
    </div>
  );
};

export default ClaimProgress;
