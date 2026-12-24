import ScrollRegion from "./common/ScrollRegion";
import { useState, useEffect, useRef } from "react";
import ReportBugLink from "./ReportBugLink";
import BuyMeCoffee from "./BuyMeCoffee";
import ShareButton from "./ShareButton";
import ResponsiveModal from "./common/ResponsiveModal";
import HeaderCloseSlot from "./common/HeaderCloseSlot";
import VAGovRatingPaster from "./VAGovRatingPaster";
import { useLanguage } from "../contexts/LanguageContext";
import IgnoredRatingsNotice from "./IgnoredRatingsNotice";
import {
  BodyPartSelectField,
  SideSelectField,
} from "./ConditionLocationFields";
import {
  calculateVARating,
  calculateCompensation,
  calculateWhatIf,
  calculateNeededRating,
  detectPyramiding,
  BODY_PARTS,
} from "../utils/vaCalculator";
import {
  getCurrentYearRates,
  getDependentAmounts,
} from "../data/vaPayRatesHistorical";
import { formatMoney, formatRateDate } from "../utils/rateFormat";
import RateTableNotice from "./RateTableNotice";
import { checkTDIUEligibility } from "../utils/smcDetector";
import { handleTablistKeyDown } from "../utils/tablistKeyboard";
import {
  getMyRatings,
  saveMyRatings,
  addRating,
  removeRating,
  hasMyRatings,
} from "../utils/veteranProfile";
import {
  normalizeConditionName,
  getLoadableConditions,
} from "../utils/veteranContextProvider";
import {
  readCalculatorDraft,
  saveCalculatorDraft,
  noDependents,
} from "../utils/calculatorDraft";
import useCloseLabel from "../hooks/useCloseLabel";

/**
 * TacticalCalculator - "The Rate You Deserve"
 *
 * The irony: Vet-Rate.org didn't have a rating calculator!
 *
 * This isn't just another "dumb" calculator. This is a TACTICAL PLANNER:
 * - Shows the GAP to next tier
 * - Correctly handles Bilateral Factor (10% boost)
 * - Calculates real paycheck with dependents
 * - Shows "What If" scenarios
 */

const getInitialActiveTab = (capResults) => {
  if (capResults.length > 0) return "capresults";
  if (hasMyRatings()) return "myratings";
  return "calculator";
};

// Every rate shown on this screen comes from the table in force today.
const soloRate = (rating) => getCurrentYearRates().rates.solo[rating] ?? 0;
const dependentAmounts = (rating) =>
  getDependentAmounts(getCurrentYearRates().year, rating);
const monthlyIncrease = ({ newRating, currentRating }) =>
  Math.round((soloRate(newRating) - soloRate(currentRating)) * 100) / 100;

const getRatingBadgeColor = (rating) => {
  if (rating >= 70) return "bg-red-500";
  if (rating >= 50) return "bg-orange-500";
  if (rating >= 30) return "bg-yellow-500";
  return "bg-gray-400";
};

const getTabButtonClasses = (activeTab, tabId) => {
  if (activeTab !== tabId) {
    return "text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700";
  }
  return tabId === "capresults"
    ? "bg-teal-600 text-white"
    : "bg-blue-600 text-white";
};

// Rating percentage options
const ratingOptions = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

// Progress ring component
const ProgressRing = ({ percentage, size = 200, strokeWidth = 12 }) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const offset = circumference - (percentage / 100) * circumference;

  const getColor = () => {
    if (percentage >= 100) return "#22c55e"; // green
    if (percentage >= 70) return "#3b82f6"; // blue
    if (percentage >= 50) return "#f59e0b"; // amber
    return "#ef4444"; // red
  };

  return (
    <svg width={size} height={size} className="transform -rotate-90">
      {/* Background circle */}
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        className="text-gray-200 dark:text-gray-700"
      />
      {/* Progress circle */}
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={getColor()}
        strokeWidth={strokeWidth}
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
        className="transition-all duration-500"
      />
    </svg>
  );
};

/**
 * All TacticalCalculator useState/useRef/useEffect declarations, grouped
 * into a single hook so the component body stays under the line budget.
 */

function useTacticalCalculatorFormState(
  initialConditions,
  capSimulatorResults,
) {
  const { t } = useLanguage();

  // Ref for screenshot capture
  const calculatorContentRef = useRef(null);

  const [draft] = useState(readCalculatorDraft);

  // Conditions list (for calculator tab)
  const [conditions, setConditions] = useState(
    initialConditions.length > 0 ? initialConditions : draft.conditions,
  );

  // C&P Simulator imported results
  const [capResults, setCapResults] = useState(capSimulatorResults);

  // My Ratings - saved actual VA ratings
  const [myRatings, setMyRatings] = useState(() => getMyRatings());
  const [showSaveConfirm, setShowSaveConfirm] = useState(false);

  // New condition form
  const [newCondition, setNewCondition] = useState({
    name: "",
    bodyPart: "",
    rating: 10,
    side: "none", // 'left', 'right', 'bilateral', 'none'
  });

  // Dependents for pay calculation
  const [dependents, setDependents] = useState(draft.dependents);

  useEffect(() => {
    saveCalculatorDraft(conditions, dependents);
  }, [conditions, dependents]);

  // What-If scenario
  const [whatIfRating, setWhatIfRating] = useState(30);
  const [whatIfCondition, setWhatIfCondition] = useState({
    bodyPart: "",
    side: "none",
  });

  // View mode
  const [activeTab, setActiveTab] = useState(
    getInitialActiveTab(capSimulatorResults),
  );
  const [showSteps, setShowSteps] = useState(false);
  const [showVAGovPaster, setShowVAGovPaster] = useState(false);

  // Handle incoming C&P Simulator results
  useEffect(() => {
    if (capSimulatorResults.length > 0) {
      setCapResults(capSimulatorResults);
      setActiveTab("capresults");
    }
  }, [capSimulatorResults]);

  return {
    t,
    calculatorContentRef,
    conditions,
    setConditions,
    capResults,
    setCapResults,
    myRatings,
    setMyRatings,
    showSaveConfirm,
    setShowSaveConfirm,
    newCondition,
    setNewCondition,
    dependents,
    setDependents,
    whatIfRating,
    setWhatIfRating,
    whatIfCondition,
    setWhatIfCondition,
    activeTab,
    setActiveTab,
    showSteps,
    setShowSteps,
    showVAGovPaster,
    setShowVAGovPaster,
  };
}

/**
 * Edit-condition modal state + the "load from records" candidate banner state
 */
function useEditModalAndRecordsState() {
  // Edit condition modal
  const [editingCondition, setEditingCondition] = useState(null);
  const [editForm, setEditForm] = useState({
    name: "",
    bodyPart: "",
    rating: 10,
    side: "none",
  });

  // Rated conditions found in the veteran's records (saved claims + C-File
  // analyzer output in the VKB) that aren't in My Ratings yet - offered via
  // a one-click load banner instead of silent auto-import.
  const [recordCandidates, setRecordCandidates] = useState([]);
  const [recordsAnnouncement, setRecordsAnnouncement] = useState("");
  useEffect(() => {
    let alive = true;
    getLoadableConditions()
      .then((found) => {
        if (alive) setRecordCandidates(found);
      })
      .catch((err) => {
        console.warn("Could not load conditions from records:", err);
      });
    return () => {
      alive = false;
    };
  }, []);

  return {
    editingCondition,
    setEditingCondition,
    editForm,
    setEditForm,
    recordCandidates,
    setRecordCandidates,
    recordsAnnouncement,
    setRecordsAnnouncement,
  };
}

/**
 * Handlers for adding/removing a condition in the calculator tab
 */
function useAddRemoveConditionHandlers({
  setConditions,
  newCondition,
  setNewCondition,
  t,
}) {
  // Get all body parts as flat array
  const allBodyParts = [...BODY_PARTS.extremities, ...BODY_PARTS.other];

  // Check if selected body part can be bilateral
  const selectedBodyPartInfo = allBodyParts.find(
    (bp) => bp.value === newCondition.bodyPart,
  );
  const canBeBilateral = selectedBodyPartInfo?.canBeBilateral || false;

  // Handle adding a condition
  const handleAddCondition = () => {
    if (!newCondition.bodyPart) {
      alert(t("tacticalCalc", "pleaseSelectBodyPart"));
      return;
    }

    const bodyPartLabel =
      allBodyParts.find((bp) => bp.value === newCondition.bodyPart)?.label ||
      newCondition.bodyPart;
    const sideSuffix =
      newCondition.side !== "none"
        ? ` (${newCondition.side.charAt(0).toUpperCase() + newCondition.side.slice(1)})`
        : "";

    const condition = {
      id: Date.now().toString(),
      name: newCondition.name || `${bodyPartLabel}${sideSuffix}`,
      bodyPart: newCondition.bodyPart,
      rating: newCondition.rating,
      side: canBeBilateral ? newCondition.side : "none",
    };

    setConditions((prev) => [...prev, condition]);

    // Reset form
    setNewCondition({
      name: "",
      bodyPart: "",
      rating: 10,
      side: "none",
    });
  };

  // Handle removing a condition
  const handleRemoveCondition = (id) => {
    setConditions((prev) => prev.filter((c) => c.id !== id));
  };

  return {
    allBodyParts,
    selectedBodyPartInfo,
    canBeBilateral,
    handleAddCondition,
    handleRemoveCondition,
  };
}

/**
 * Handlers for editing an existing condition (the Edit Condition modal)
 */
function useEditConditionHandlers({
  setConditions,
  editingCondition,
  setEditingCondition,
  editForm,
  setEditForm,
  allBodyParts,
  t,
}) {
  // Handle editing a condition
  const handleEditCondition = (condition) => {
    setEditingCondition(condition);
    setEditForm({
      name: condition.name,
      bodyPart: condition.bodyPart,
      rating: condition.rating,
      side: condition.side || "none",
    });
  };

  // Handle saving edited condition
  const handleSaveEdit = () => {
    if (!editForm.bodyPart) {
      alert(t("tacticalCalc", "pleaseSelectBodyPart"));
      return;
    }

    const bodyPartInfo = allBodyParts.find(
      (bp) => bp.value === editForm.bodyPart,
    );
    const canBeBilateral = bodyPartInfo?.canBeBilateral || false;

    setConditions((prev) =>
      prev.map((c) =>
        c.id === editingCondition.id
          ? {
              ...c,
              name: editForm.name || c.name,
              bodyPart: editForm.bodyPart,
              rating: editForm.rating,
              side: canBeBilateral ? editForm.side : "none",
            }
          : c,
      ),
    );

    setEditingCondition(null);
  };

  // Handle canceling edit
  const handleCancelEdit = () => {
    setEditingCondition(null);
    setEditForm({
      name: "",
      bodyPart: "",
      rating: 10,
      side: "none",
    });
  };

  return {
    handleEditCondition,
    handleSaveEdit,
    handleCancelEdit,
  };
}

/**
 * Combines the edit-modal/records state and the add/remove/edit condition
 * handlers into the single shape useTacticalCalculatorState expects.
 */
function useConditionHandlers(formState) {
  const editModalState = useEditModalAndRecordsState();
  const addRemoveHandlers = useAddRemoveConditionHandlers({
    setConditions: formState.setConditions,
    newCondition: formState.newCondition,
    setNewCondition: formState.setNewCondition,
    t: formState.t,
  });
  const editHandlers = useEditConditionHandlers({
    setConditions: formState.setConditions,
    editingCondition: editModalState.editingCondition,
    setEditingCondition: editModalState.setEditingCondition,
    editForm: editModalState.editForm,
    setEditForm: editModalState.setEditForm,
    allBodyParts: addRemoveHandlers.allBodyParts,
    t: formState.t,
  });

  return {
    ...editModalState,
    ...addRemoveHandlers,
    ...editHandlers,
  };
}

/**
 * Handlers for My Ratings, C&P results, and the records-import banner
 */
function _loadConditionsFromRecords({
  setConditions,
  recordCandidates,
  setRecordCandidates,
  setRecordsAnnouncement,
  setActiveTab,
}) {
  let added = 0;
  setConditions((prev) => {
    const have = new Set(prev.map((c) => normalizeConditionName(c.name)));
    const fresh = recordCandidates.filter(
      (c) => !have.has(normalizeConditionName(c.name)),
    );
    added = fresh.length;
    return [...prev, ...fresh];
  });
  setRecordCandidates([]);
  setRecordsAnnouncement(
    `${added} condition${added === 1 ? "" : "s"} loaded from your records.`,
  );
  setActiveTab("calculator");
}

function _applyPastedVaGovRatings({
  parsedRatings,
  myRatings,
  setMyRatings,
  setShowVAGovPaster,
}) {
  // Convert parsed VA.gov format to our rating format
  const formattedRatings = parsedRatings.map((r, index) => ({
    id: Date.now().toString() + index,
    name: r.condition,
    bodyPart: "other", // Default to 'other' since we don't know the body part
    rating: r.rating || 0,
    side: "none",
    source: "VA.gov",
    effectiveDate: r.effectiveDate,
  }));

  // Save directly to My Ratings
  const updated = [...myRatings, ...formattedRatings];
  saveMyRatings(updated);
  setMyRatings(updated);
  setShowVAGovPaster(false);
}

function useMyRatingsHandlers({
  conditions,
  setConditions,
  myRatings,
  setMyRatings,
  setDependents,
  setShowSaveConfirm,
  setShowVAGovPaster,
  setActiveTab,
  setCapResults,
  recordCandidates,
  setRecordCandidates,
  setRecordsAnnouncement,
  t,
}) {
  const handleLoadFromRecords = () =>
    _loadConditionsFromRecords({
      setConditions,
      recordCandidates,
      setRecordCandidates,
      setRecordsAnnouncement,
      setActiveTab,
    });

  // Load my ratings from storage when saved ratings change
  const loadMyRatings = () => {
    setMyRatings(getMyRatings());
  };

  // Save current calculator conditions as "My Ratings"
  const handleSaveAsMyRatings = () => {
    if (conditions.length === 0) {
      alert(t("tacticalCalc", "addSomeConditionsFirst"));
      return;
    }
    saveMyRatings(conditions);
    setMyRatings(conditions);
    setShowSaveConfirm(true);
    setTimeout(() => setShowSaveConfirm(false), 3000);
  };

  const handleUseSavedRatings = () => setConditions(myRatings);

  const handleClearWorksheet = () => {
    setConditions([]);
    setDependents(noDependents());
  };

  // Load My Ratings into the calculator
  const handleLoadMyRatings = () => {
    if (myRatings.length > 0) {
      setConditions(myRatings);
      setActiveTab("calculator");
    }
  };

  // Add a rating directly to My Ratings
  const handleAddToMyRatings = (rating) => {
    const newId = addRating(rating);
    if (newId) {
      loadMyRatings();
    }
  };

  // Remove a C&P Simulator result once it's been dealt with
  const removeCapResult = (index) => {
    setCapResults((prev) => prev.filter((_, i) => i !== index));
  };

  // Remove a rating from My Ratings
  const handleRemoveFromMyRatings = (ratingId) => {
    removeRating(ratingId);
    loadMyRatings();
  };

  // Handle pasted ratings from VA.gov
  const handlePastedRatings = (parsedRatings) =>
    _applyPastedVaGovRatings({
      parsedRatings,
      myRatings,
      setMyRatings,
      setShowVAGovPaster,
    });

  return {
    handleLoadFromRecords,
    loadMyRatings,
    handleSaveAsMyRatings,
    handleLoadMyRatings,
    handleUseSavedRatings,
    handleClearWorksheet,
    handleAddToMyRatings,
    removeCapResult,
    handleRemoveFromMyRatings,
    handlePastedRatings,
  };
}

/**
 * Pure derived-results computation (ratings, pay, pyramiding, TDIU, what-if)
 */
function computeDerivedResults({
  conditions,
  myRatings,
  dependents,
  whatIfRating,
  whatIfCondition,
}) {
  const myRatingsResults = calculateVARating(myRatings);
  const myRatingsPyramiding = detectPyramiding(myRatings);

  const results = calculateVARating(conditions);
  const compensation = calculateCompensation(
    results.combinedRating,
    dependents,
  );
  const pyramiding = detectPyramiding(conditions);
  const tdiu = checkTDIUEligibility(conditions);
  const whatIfResults = calculateWhatIf(conditions, whatIfRating, {
    side: whatIfCondition.side,
    bodyPart: whatIfCondition.bodyPart || "other",
  });
  const ratingNeededFor90 = calculateNeededRating(results.rawScore, 90);
  const ratingNeededFor100 = calculateNeededRating(results.rawScore, 100);

  return {
    myRatingsResults,
    myRatingsPyramiding,
    results,
    compensation,
    pyramiding,
    tdiu,
    whatIfResults,
    ratingNeededFor90,
    ratingNeededFor100,
  };
}

/**
 * Assembles all TacticalCalculator state, handlers, and derived results
 */
function useTacticalCalculatorState({
  initialConditions,
  capSimulatorResults,
}) {
  const formState = useTacticalCalculatorFormState(
    initialConditions,
    capSimulatorResults,
  );
  const conditionHandlers = useConditionHandlers(formState);
  const myRatingsHandlers = useMyRatingsHandlers({
    ...formState,
    ...conditionHandlers,
  });
  const derivedResults = computeDerivedResults(formState);

  return {
    ...formState,
    ...conditionHandlers,
    ...myRatingsHandlers,
    ...derivedResults,
  };
}

function SpouseFields({ t, dependents, setDependents, results }) {
  return (
    <>
      {/* Spouse */}
      {/* eslint-disable-next-line jsx-a11y/label-has-associated-control */}
      <label className="flex items-center gap-3 p-4 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-750">
        <input
          type="checkbox"
          checked={dependents.married}
          onChange={(e) =>
            setDependents((prev) => ({
              ...prev,
              married: e.target.checked,
              spouseAidAttendance: e.target.checked
                ? prev.spouseAidAttendance
                : false,
            }))
          }
          className="w-5 h-5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
        />
        <div>
          <span className="font-medium text-gray-800 dark:text-gray-200">
            💑 {t("tacticalCalc", "married")}
          </span>
          {results && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              +{formatMoney(dependentAmounts(results.combinedRating).spouse)}
              /mo {t("tacticalCalc", "atYourRating")}
            </p>
          )}
        </div>
      </label>

      {/* Spouse A&A */}
      {dependents.married && (
        // eslint-disable-next-line jsx-a11y/label-has-associated-control
        <label className="flex items-center gap-3 p-4 ml-6 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-750">
          <input
            type="checkbox"
            checked={dependents.spouseAidAttendance}
            onChange={(e) =>
              setDependents((prev) => ({
                ...prev,
                spouseAidAttendance: e.target.checked,
              }))
            }
            className="w-5 h-5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
          />
          <div>
            <span className="font-medium text-gray-800 dark:text-gray-200">
              🏥 {t("tacticalCalc", "spouseAidAttendance")}
            </span>
            {results && (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {t("common", "additional") || "Additional"} +
                {formatMoney(
                  dependentAmounts(results.combinedRating).spouseAidAttendance,
                )}
                /mo
              </p>
            )}
          </div>
        </label>
      )}
    </>
  );
}

function ChildrenUnder18Field({ t, dependents, setDependents, results }) {
  return (
    <div className="p-4 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg">
      <div className="flex items-center justify-between">
        <div>
          <span className="font-medium text-gray-800 dark:text-gray-200">
            👶 {t("tacticalCalc", "childrenUnder18")}
          </span>
          {results && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              +
              {formatMoney(dependentAmounts(results.combinedRating).firstChild)}
              /mo first child, +
              {formatMoney(
                dependentAmounts(results.combinedRating).additionalChildUnder18,
              )}
              /mo each additional
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setDependents((prev) => ({
                ...prev,
                childrenUnder18: Math.max(0, prev.childrenUnder18 - 1),
              }))
            }
            className="w-8 h-8 flex items-center justify-center bg-gray-200 dark:bg-gray-700 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600"
          >
            -
          </button>
          <span className="w-8 text-center font-bold">
            {dependents.childrenUnder18}
          </span>
          <button
            type="button"
            onClick={() =>
              setDependents((prev) => ({
                ...prev,
                childrenUnder18: prev.childrenUnder18 + 1,
              }))
            }
            className="w-8 h-8 flex items-center justify-center bg-gray-200 dark:bg-gray-700 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600"
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
}

function ChildrenInSchoolField({ t, dependents, setDependents, results }) {
  return (
    <div className="p-4 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg">
      <div className="flex items-center justify-between">
        <div>
          <span className="font-medium text-gray-800 dark:text-gray-200">
            🎓 {t("tacticalCalc", "childrenInSchool")}
          </span>
          {results && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              +
              {formatMoney(
                dependentAmounts(results.combinedRating).childSchool,
              )}
              /mo each
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setDependents((prev) => ({
                ...prev,
                childrenSchool: Math.max(0, prev.childrenSchool - 1),
              }))
            }
            className="w-8 h-8 flex items-center justify-center bg-gray-200 dark:bg-gray-700 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600"
          >
            -
          </button>
          <span className="w-8 text-center font-bold">
            {dependents.childrenSchool}
          </span>
          <button
            type="button"
            onClick={() =>
              setDependents((prev) => ({
                ...prev,
                childrenSchool: prev.childrenSchool + 1,
              }))
            }
            className="w-8 h-8 flex items-center justify-center bg-gray-200 dark:bg-gray-700 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600"
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
}

function ChildrenFields({ t, dependents, setDependents, results }) {
  return (
    <>
      <ChildrenUnder18Field
        t={t}
        dependents={dependents}
        setDependents={setDependents}
        results={results}
      />
      <ChildrenInSchoolField
        t={t}
        dependents={dependents}
        setDependents={setDependents}
        results={results}
      />
    </>
  );
}

function ParentsField({ t, dependents, setDependents, results }) {
  return (
    <div className="p-4 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg">
      <div className="flex items-center justify-between">
        <div>
          <span className="font-medium text-gray-800 dark:text-gray-200">
            👴 {t("tacticalCalc", "dependentParents")}
          </span>
          {results && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              1: +
              {formatMoney(dependentAmounts(results.combinedRating).parentOne)}
              /mo | 2: +
              {formatMoney(dependentAmounts(results.combinedRating).parentTwo)}
              /mo
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setDependents((prev) => ({
                ...prev,
                dependentParents: Math.max(0, prev.dependentParents - 1),
              }))
            }
            className="w-8 h-8 flex items-center justify-center bg-gray-200 dark:bg-gray-700 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600"
          >
            -
          </button>
          <span className="w-8 text-center font-bold">
            {dependents.dependentParents}
          </span>
          <button
            type="button"
            onClick={() =>
              setDependents((prev) => ({
                ...prev,
                dependentParents: Math.min(2, prev.dependentParents + 1),
              }))
            }
            className="w-8 h-8 flex items-center justify-center bg-gray-200 dark:bg-gray-700 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600"
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
}

function DependentsInput({ t, dependents, setDependents, results }) {
  return (
    <div className="space-y-4">
      <h3 className="font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-2">
        <span>👨‍👩‍👧‍👦</span> {t("tacticalCalc", "yourDependents")}
      </h3>

      <div className="bg-yellow-50 dark:bg-yellow-900/30 p-3 rounded-lg border border-yellow-200 dark:border-yellow-700">
        <p className="text-sm text-yellow-700 dark:text-yellow-300">
          <strong>{t("common", "note") || "Note"}:</strong>{" "}
          {t("tacticalCalc", "dependentNote")}
        </p>
      </div>

      <div className="space-y-4">
        <SpouseFields
          t={t}
          dependents={dependents}
          setDependents={setDependents}
          results={results}
        />
        <ChildrenFields
          t={t}
          dependents={dependents}
          setDependents={setDependents}
          results={results}
        />
        <ParentsField
          t={t}
          dependents={dependents}
          setDependents={setDependents}
          results={results}
        />
      </div>
    </div>
  );
}

function BreakdownAdditionLine({ amount, label }) {
  if (amount > 0) {
    return (
      <div className="flex justify-between text-green-600 dark:text-green-400">
        <span>+ {label}</span>
        <span>+{formatMoney(amount)}</span>
      </div>
    );
  }
  return null;
}

function PayResultsBreakdown({ t, results, compensation }) {
  const { breakdown } = compensation;
  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl p-4 border border-gray-200 dark:border-gray-700">
      <h4 className="font-medium text-gray-800 dark:text-gray-200 mb-3">
        💵 {t("tacticalCalc", "breakdown")}
      </h4>
      <div className="space-y-2 text-sm">
        <div className="flex justify-between">
          <span className="text-gray-600 dark:text-gray-400">
            {t("tacticalCalc", "baseRate")} ({results.combinedRating}%)
          </span>
          <span className="font-medium">{formatMoney(breakdown.baseRate)}</span>
        </div>
        <BreakdownAdditionLine
          amount={breakdown.spouseAddition}
          label={t("tacticalCalc", "spouse")}
        />
        <BreakdownAdditionLine
          amount={breakdown.spouseAidAttendanceAddition}
          label={t("tacticalCalc", "spouseAA")}
        />
        <BreakdownAdditionLine
          amount={breakdown.firstChildAddition}
          label={t("tacticalCalc", "firstChild")}
        />
        <BreakdownAdditionLine
          amount={breakdown.childrenUnder18Addition}
          label={t("tacticalCalc", "childrenUnder18")}
        />
        <BreakdownAdditionLine
          amount={breakdown.childrenSchoolAddition}
          label={t("tacticalCalc", "childrenInSchool")}
        />
        <BreakdownAdditionLine
          amount={breakdown.parentsAddition}
          label={t("tacticalCalc", "dependentParents")}
        />
        <div className="border-t dark:border-gray-700 pt-2 flex justify-between font-bold">
          <span>{t("tacticalCalc", "total")}</span>
          <span>{formatMoney(compensation.monthlyTotal)}</span>
        </div>
      </div>
    </div>
  );
}

function PayResults({ t, results, compensation }) {
  return (
    <div className="space-y-4">
      <h3 className="font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-2">
        <span>💰</span>{" "}
        {t("tacticalCalc", "yourEstimatedPay", {
          year: getCurrentYearRates().year,
        })}
      </h3>

      {/* Big Pay Display */}
      <div className="bg-gradient-to-br from-green-500 to-emerald-600 rounded-xl p-6 text-white text-center">
        <p className="text-green-100 text-sm">
          {t("tacticalCalc", "monthlyCompensation")}
        </p>
        <p className="text-5xl font-bold my-2">
          {formatMoney(compensation.monthlyTotal)}
        </p>
        <p className="text-green-100">
          {formatMoney(compensation.annualTotal)}/
          {t("tacticalCalc", "yearlyPay").toLowerCase()}
        </p>
      </div>

      <PayResultsBreakdown
        t={t}
        results={results}
        compensation={compensation}
      />

      <RateTableNotice />

      {/* SMC Note */}
      {results.combinedRating === 100 && (
        <div className="bg-blue-50 dark:bg-blue-900/30 p-4 rounded-lg border border-blue-200 dark:border-blue-700">
          <p className="text-sm text-blue-700 dark:text-blue-300">
            <strong>💡 {t("tacticalCalc", "smcNote")}</strong>
          </p>
        </div>
      )}
    </div>
  );
}

// Paycheck and What-If work from the calculator's list, so with an empty list
// they would report 0% to a veteran who has ratings saved.
const needsSavedRatings = (conditions, myRatings) =>
  conditions.length === 0 && myRatings.length > 0;

function LoadSavedRatingsPrompt({ t, onLoad }) {
  return (
    <div className="lg:col-span-2 rounded-xl border border-amber-200 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 p-4 text-center">
      <p className="mb-3 text-amber-800 dark:text-amber-200">
        {t("tacticalCalc", "loadSavedFirst")}
      </p>
      <button
        type="button"
        onClick={onLoad}
        className="min-h-[44px] rounded-lg bg-amber-700 px-4 py-2 text-sm font-medium text-white hover:bg-amber-800"
      >
        {t("tacticalCalc", "loadNow")}
      </button>
    </div>
  );
}

function PaycheckTab({
  t,
  dependents,
  setDependents,
  results,
  compensation,
  conditions,
  myRatings,
  handleUseSavedRatings,
}) {
  const needsLoad = needsSavedRatings(conditions, myRatings);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {needsLoad && (
        <LoadSavedRatingsPrompt t={t} onLoad={handleUseSavedRatings} />
      )}
      <DependentsInput
        t={t}
        dependents={dependents}
        setDependents={setDependents}
        results={conditions.length > 0 ? results : null}
      />
      {!needsLoad && (
        <PayResults t={t} results={results} compensation={compensation} />
      )}
    </div>
  );
}

function WhatIfScenarioInput({
  t,
  whatIfRating,
  setWhatIfRating,
  whatIfCondition,
  setWhatIfCondition,
  allBodyParts,
}) {
  return (
    <div className="space-y-4">
      <h3 className="font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-2">
        <span>🎯</span> {t("tacticalCalc", "whatIfQuestion")}
      </h3>

      <div className="bg-blue-50 dark:bg-blue-900/30 p-4 rounded-lg border border-blue-200 dark:border-blue-700">
        <p className="text-sm text-blue-700 dark:text-blue-300">
          {t("tacticalCalc", "whatIfDesc")}
        </p>
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            {t("tacticalCalc", "newRatingPercentage")}
          </label>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {ratingOptions
              .filter((r) => r > 0)
              .map((r) => (
                <button
                  type="button"
                  key={r}
                  onClick={() => setWhatIfRating(r)}
                  className={`px-3 py-2 rounded-lg font-medium transition-colors ${
                    whatIfRating === r
                      ? "bg-blue-600 text-white"
                      : "bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600"
                  }`}
                >
                  {r}%
                </button>
              ))}
          </div>
        </div>

        <div className="space-y-3 p-4 bg-purple-50 dark:bg-purple-900/30 border border-purple-200 dark:border-purple-700 rounded-lg">
          <BodyPartSelectField
            t={t}
            newCondition={whatIfCondition}
            setNewCondition={setWhatIfCondition}
            allBodyParts={allBodyParts}
          />
          {allBodyParts.find((bp) => bp.value === whatIfCondition.bodyPart)
            ?.canBeBilateral && (
            <SideSelectField
              t={t}
              newCondition={whatIfCondition}
              setNewCondition={setWhatIfCondition}
            />
          )}
          <p className="text-xs text-purple-700 dark:text-purple-300">
            {t("tacticalCalc", "whatIfBilateralRule")}
          </p>
        </div>
      </div>
    </div>
  );
}

function WhatIfPayComparison({ t, whatIfResults }) {
  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl p-4 border border-gray-200 dark:border-gray-700">
      <h4 className="font-medium text-gray-800 dark:text-gray-200 mb-3">
        💰 {t("tacticalCalc", "payComparisonSolo")}
      </h4>

      <div className="space-y-2">
        <div className="flex justify-between text-sm">
          <span className="text-gray-600 dark:text-gray-400">
            {t("tacticalCalc", "current")} ({whatIfResults.currentRating}
            %)
          </span>
          <span>{formatMoney(soloRate(whatIfResults.currentRating))}/mo</span>
        </div>
        <div className="flex justify-between text-sm text-green-600 dark:text-green-400">
          <span>
            {t("tacticalCalc", "projected")} ({whatIfResults.newRating}%)
          </span>
          <span>{formatMoney(soloRate(whatIfResults.newRating))}/mo</span>
        </div>
        <div className="border-t dark:border-gray-700 pt-2 flex justify-between font-bold">
          <span>{t("tacticalCalc", "monthlyIncrease")}</span>
          <span className="text-green-600 dark:text-green-400">
            +{formatMoney(monthlyIncrease(whatIfResults))}
          </span>
        </div>
        <div className="flex justify-between text-sm text-green-600 dark:text-green-400">
          <span>{t("tacticalCalc", "annualIncrease")}</span>
          <span>+{formatMoney(monthlyIncrease(whatIfResults) * 12)}</span>
        </div>
      </div>
    </div>
  );
}

function WhatIfResultsPanel({ t, whatIfRating, whatIfResults }) {
  return (
    <div className="space-y-4">
      <h3 className="font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-2">
        <span>📊</span> {t("tacticalCalc", "projectedImpact")}
      </h3>

      {/* Before/After Comparison */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-gray-100 dark:bg-gray-900 rounded-xl p-4 text-center">
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-1">
            {t("tacticalCalc", "current")}
          </p>
          <p className="text-3xl font-bold text-gray-700 dark:text-gray-300">
            {whatIfResults.currentRating}%
          </p>
          <p className="text-xs text-gray-500">
            {t("tacticalCalc", "rawScore")}: {whatIfResults.currentRaw}%
          </p>
        </div>
        <div className="bg-gradient-to-br from-green-100 to-emerald-100 dark:from-green-900/50 dark:to-emerald-900/50 rounded-xl p-4 text-center border-2 border-green-300 dark:border-green-700">
          <p className="text-sm text-green-600 dark:text-green-400 mb-1">
            {t("common", "with") || "With"} +{whatIfRating}%
          </p>
          <p className="text-3xl font-bold text-green-700 dark:text-green-300">
            {whatIfResults.newRating}%
          </p>
          <p className="text-xs text-green-600">
            {t("tacticalCalc", "rawScore")}: {whatIfResults.newRaw}%
          </p>
        </div>
      </div>

      {/* Change Summary */}
      <div
        className={`p-4 rounded-xl ${
          whatIfResults.increase > 0
            ? "bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-700"
            : "bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-gray-700 dark:text-gray-300">
            {t("tacticalCalc", "ratingChange")}:
          </span>
          <span
            className={`font-bold text-xl ${
              whatIfResults.increase > 0
                ? "text-green-600 dark:text-green-400"
                : "text-gray-600 dark:text-gray-400"
            }`}
          >
            {whatIfResults.increase > 0 ? "+" : ""}
            {whatIfResults.increase}%
          </span>
        </div>
      </div>

      <WhatIfPayComparison t={t} whatIfResults={whatIfResults} />

      {/* Pathfinder Hook */}
      <div className="bg-indigo-50 dark:bg-indigo-900/30 p-4 rounded-lg border border-indigo-200 dark:border-indigo-700">
        <p className="text-sm text-indigo-700 dark:text-indigo-300">
          <strong>💡 {t("tacticalCalc", "proTip")}:</strong>{" "}
          {t("tacticalCalc", "pathfinderTip")}
        </p>
      </div>
    </div>
  );
}

function WhatIfTab({
  t,
  whatIfRating,
  setWhatIfRating,
  whatIfCondition,
  setWhatIfCondition,
  allBodyParts,
  whatIfResults,
  conditions,
  myRatings,
  handleUseSavedRatings,
}) {
  const needsLoad = needsSavedRatings(conditions, myRatings);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {needsLoad && (
        <LoadSavedRatingsPrompt t={t} onLoad={handleUseSavedRatings} />
      )}
      <WhatIfScenarioInput
        t={t}
        whatIfRating={whatIfRating}
        setWhatIfRating={setWhatIfRating}
        whatIfCondition={whatIfCondition}
        setWhatIfCondition={setWhatIfCondition}
        allBodyParts={allBodyParts}
      />
      {!needsLoad && (
        <WhatIfResultsPanel
          t={t}
          whatIfRating={whatIfRating}
          whatIfResults={whatIfResults}
        />
      )}
    </div>
  );
}

function QuickLoadRatingsBanner({
  t,
  myRatings,
  conditions,
  handleLoadMyRatings,
}) {
  if (!(myRatings.length > 0 && conditions.length === 0)) return null;
  return (
    <div className="bg-amber-50 dark:bg-amber-900/20 rounded-lg p-3 border border-amber-200 dark:border-amber-700 flex items-center justify-between flex-shrink-0">
      <span className="text-sm text-amber-700 dark:text-amber-300">
        ⭐ {t("tacticalCalc", "youHaveSavedRatings")} ({myRatings.length})
      </span>
      <button
        type="button"
        onClick={handleLoadMyRatings}
        className="text-sm font-medium text-amber-700 dark:text-amber-300 hover:text-amber-800 dark:hover:text-amber-200"
      >
        {t("tacticalCalc", "loadNow")}
      </button>
    </div>
  );
}

function RatingSelectField({ t, newCondition, setNewCondition }) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
        {t("tacticalCalc", "ratingPercent")}
      </label>
      <select
        aria-label={t("tacticalCalc", "ratingPercent")}
        value={newCondition.rating}
        onChange={(e) =>
          setNewCondition((prev) => ({
            ...prev,
            rating: Number.parseInt(e.target.value),
          }))
        }
        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
      >
        {ratingOptions.map((r) => (
          <option key={r} value={r}>
            {r}%
          </option>
        ))}
      </select>
    </div>
  );
}

function CustomNameField({ t, newCondition, setNewCondition, canBeBilateral }) {
  return (
    <div className={canBeBilateral ? "sm:col-span-2" : ""}>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
        {t("tacticalCalc", "customLabelOptional")}
      </label>
      <input
        type="text"
        value={newCondition.name}
        onChange={(e) =>
          setNewCondition((prev) => ({
            ...prev,
            name: e.target.value,
          }))
        }
        placeholder={t("tacticalCalc", "customLabelPlaceholder")}
        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
      />
    </div>
  );
}

function AddConditionForm({
  t,
  newCondition,
  setNewCondition,
  allBodyParts,
  canBeBilateral,
  handleAddCondition,
}) {
  return (
    <div className="bg-gray-50 dark:bg-gray-900 rounded-xl p-4 border border-gray-200 dark:border-gray-700 flex-shrink-0">
      <h3 className="font-semibold text-gray-800 dark:text-gray-200 mb-4 flex items-center gap-2">
        <span>➕</span> {t("tacticalCalc", "addRatedCondition")}
      </h3>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <BodyPartSelectField
          t={t}
          newCondition={newCondition}
          setNewCondition={setNewCondition}
          allBodyParts={allBodyParts}
        />

        {canBeBilateral && (
          <SideSelectField
            t={t}
            newCondition={newCondition}
            setNewCondition={setNewCondition}
          />
        )}

        <RatingSelectField
          t={t}
          newCondition={newCondition}
          setNewCondition={setNewCondition}
        />

        <CustomNameField
          t={t}
          newCondition={newCondition}
          setNewCondition={setNewCondition}
          canBeBilateral={canBeBilateral}
        />
      </div>

      <button
        type="button"
        onClick={handleAddCondition}
        disabled={!newCondition.bodyPart}
        className="mt-4 w-full px-4 py-2 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {t("tacticalCalc", "addToCalculatorBtn")}
      </button>
    </div>
  );
}

const notYetListed = (candidates, conditions) => {
  const listed = new Set(conditions.map((c) => normalizeConditionName(c.name)));
  return candidates.filter((c) => !listed.has(normalizeConditionName(c.name)));
};

function RecordsCandidatesBanner({ recordCandidates, handleLoadFromRecords }) {
  if (recordCandidates.length === 0) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3 dark:border-blue-700 dark:bg-blue-900/20">
      <p className="text-sm text-blue-900 dark:text-blue-200">
        📂 {recordCandidates.length} rated condition
        {recordCandidates.length === 1 ? "" : "s"} in your saved claims and
        analyzed documents {recordCandidates.length === 1 ? "is" : "are"} not in
        My Ratings or this list.
      </p>
      <button
        type="button"
        onClick={handleLoadFromRecords}
        className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        Load into calculator
      </button>
    </div>
  );
}

const SIDE_LABEL_KEYS = {
  left: "left",
  right: "right",
  bilateral: "bothSides",
};

const bilateralGroupIds = (conditions) =>
  new Set(calculateVARating(conditions).bilateralConditions.map((c) => c.id));

function ConditionSideBadge({ t, side, inBilateralGroup }) {
  const key = SIDE_LABEL_KEYS[side];
  if (!key) return null;
  const sideLabel = t("tacticalCalc", key);
  if (!inBilateralGroup) {
    return (
      <span className="text-xs px-2 py-0.5 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-full">
        {sideLabel}
      </span>
    );
  }
  return (
    <span className="text-xs px-2 py-0.5 bg-purple-200 dark:bg-purple-800 text-purple-700 dark:text-purple-300 rounded-full">
      🔄 {t("tacticalCalc", "bilateral")} ({sideLabel})
    </span>
  );
}

function ConditionRow({
  t,
  condition,
  inBilateralGroup,
  handleEditCondition,
  handleRemoveCondition,
}) {
  return (
    <div
      className={`flex items-center justify-between gap-2 p-3 rounded-lg border ${
        inBilateralGroup
          ? "bg-purple-50 dark:bg-purple-900/20 border-purple-200 dark:border-purple-700"
          : "bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="w-12 h-12 shrink-0 flex items-center justify-center bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-bold rounded-lg">
          {condition.rating}%
        </span>
        <div className="min-w-0">
          <p className="break-words font-medium text-gray-800 dark:text-gray-200">
            {condition.name}
          </p>
          <ConditionSideBadge
            t={t}
            side={condition.side}
            inBilateralGroup={inBilateralGroup}
          />
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => handleEditCondition(condition)}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 text-gray-400 hover:text-blue-500 transition-colors"
          aria-label="Edit"
        >
          <svg
            className="w-5 h-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
            />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => handleRemoveCondition(condition.id)}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 text-gray-400 hover:text-red-500 transition-colors"
          aria-label="Remove"
        >
          <svg
            className="w-5 h-5"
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
      </div>
    </div>
  );
}

function ConditionsListSection({
  t,
  conditions,
  handleClearWorksheet,
  handleEditCondition,
  handleRemoveCondition,
}) {
  const groupIds = bilateralGroupIds(conditions);
  return (
    <div className="flex flex-col flex-1 min-h-0">
      <h3 className="font-semibold text-gray-800 dark:text-gray-200 mb-3 flex items-center justify-between flex-shrink-0">
        <span>
          📋 {t("tacticalCalc", "yourRatedConditions")} ({conditions.length})
        </span>
        {conditions.length > 0 && (
          <button
            type="button"
            onClick={handleClearWorksheet}
            className="text-xs text-red-600 hover:text-red-700"
          >
            {t("tacticalCalc", "clearAll")}
          </button>
        )}
      </h3>

      {conditions.length === 0 ? (
        <div className="text-center py-8 text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-900 rounded-xl">
          <div className="text-4xl mb-2">📝</div>
          <p>{t("tacticalCalc", "noConditionsYet")}</p>
          <p className="text-sm mt-1">
            {t("tacticalCalc", "noConditionsAddYours")}
          </p>
        </div>
      ) : (
        <div className="space-y-2 overflow-y-auto flex-1 pr-2">
          {conditions.map((condition) => (
            <ConditionRow
              key={condition.id}
              t={t}
              condition={condition}
              inBilateralGroup={groupIds.has(condition.id)}
              handleEditCondition={handleEditCondition}
              handleRemoveCondition={handleRemoveCondition}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function CalculatorInputSection({
  t,
  conditions,
  handleClearWorksheet,
  myRatings,
  newCondition,
  setNewCondition,
  recordCandidates,
  recordsAnnouncement,
  allBodyParts,
  canBeBilateral,
  handleAddCondition,
  handleRemoveCondition,
  handleEditCondition,
  handleLoadFromRecords,
  handleLoadMyRatings,
}) {
  return (
    <div className="space-y-6 flex flex-col h-full">
      <QuickLoadRatingsBanner
        t={t}
        myRatings={myRatings}
        conditions={conditions}
        handleLoadMyRatings={handleLoadMyRatings}
      />

      <AddConditionForm
        t={t}
        newCondition={newCondition}
        setNewCondition={setNewCondition}
        allBodyParts={allBodyParts}
        canBeBilateral={canBeBilateral}
        handleAddCondition={handleAddCondition}
      />

      <div aria-live="polite" className="sr-only">
        {recordsAnnouncement}
      </div>
      <RecordsCandidatesBanner
        recordCandidates={notYetListed(recordCandidates, conditions)}
        handleLoadFromRecords={handleLoadFromRecords}
      />

      <ConditionsListSection
        t={t}
        conditions={conditions}
        handleClearWorksheet={handleClearWorksheet}
        handleEditCondition={handleEditCondition}
        handleRemoveCondition={handleRemoveCondition}
      />
    </div>
  );
}

function ResultsValidationBadge({ t }) {
  return (
    <div className="bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-900/30 dark:to-emerald-900/30 rounded-lg p-3 border border-green-200 dark:border-green-700">
      <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-green-700 dark:text-green-300">
        <span className="text-lg">✓</span>
        <span className="min-w-0 font-medium">
          {t("tacticalCalc", "verifiedPer")}
        </span>
        <span className="text-xs px-2 py-1 bg-green-200 dark:bg-green-800 rounded-full">
          {t("tacticalCalc", "matchesVAGov")}
        </span>
      </div>
    </div>
  );
}

function MainRatingDisplay({ t, results }) {
  return (
    <div className="bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-900/30 dark:to-indigo-900/30 rounded-xl p-4 sm:p-6 border border-blue-200 dark:border-blue-700">
      <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6">
        {/* Progress Ring */}
        <div className="relative">
          <ProgressRing
            percentage={results.combinedRating}
            size={160}
            strokeWidth={14}
          />
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-4xl font-bold text-gray-800 dark:text-gray-100">
              {results.combinedRating}%
            </span>
            <span className="text-sm text-gray-500 dark:text-gray-400">
              {t("tacticalCalc", "combined")}
            </span>
          </div>
        </div>

        {/* Details */}
        <div className="space-y-2">
          <div className="text-center">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {t("tacticalCalc", "rawScore")}
            </p>
            <p className="text-2xl font-semibold text-gray-700 dark:text-gray-300">
              {results.rawScore}%
            </p>
          </div>
          {results.bilateralFactor > 0 && (
            <div className="text-center px-3 py-2 bg-purple-100 dark:bg-purple-900/50 rounded-lg">
              <p className="text-xs text-purple-600 dark:text-purple-400">
                {t("tacticalCalc", "bilateralFactor")}
              </p>
              <p className="font-semibold text-purple-700 dark:text-purple-300">
                +{results.bilateralFactor}%
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const BILATERAL_ISSUE_KEYS = {
  "limb-unknown": "bilateralIssueLimbUnknown",
  "side-unknown": "bilateralIssueSideUnknown",
  "side-not-set": "bilateralIssueSideNotSet",
  "side-unspecified": "bilateralIssueSideUnspecified",
  "separate-entry": "bilateralIssueSeparateEntry",
  "single-bilateral-evaluation": "bilateralIssueSingleEvaluation",
  "most-favourable-not-checked": "bilateralIssueNotChecked",
};

function BilateralIssuesNotice({ t, issues }) {
  if (!issues || issues.length === 0) return null;
  return (
    <div
      role="status"
      aria-label={t("tacticalCalc", "bilateralIssuesTitle")}
      className="p-3 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 rounded-lg text-sm text-amber-800 dark:text-amber-200"
    >
      <p className="font-semibold">
        {t("tacticalCalc", "bilateralIssuesTitle")}
      </p>
      <ul className="mt-1 space-y-1 list-disc list-inside">
        {issues.map((issue, index) => (
          <li key={issue.id ?? `${issue.reason}-${index}`}>
            {issue.name && <strong>{issue.name}: </strong>}
            {t("tacticalCalc", BILATERAL_ISSUE_KEYS[issue.reason])}
          </li>
        ))}
      </ul>
    </div>
  );
}

const PYRAMIDING_SEVERITY_STYLES = {
  high: {
    container: "bg-red-50 dark:bg-red-900/30 border-red-500",
    badge: "bg-red-200 dark:bg-red-800 text-red-800 dark:text-red-200",
  },
  info: {
    container: "bg-blue-50 dark:bg-blue-900/30 border-blue-500",
    badge: "bg-blue-200 dark:bg-blue-800 text-blue-800 dark:text-blue-200",
  },
  medium: {
    container: "bg-yellow-50 dark:bg-yellow-900/30 border-yellow-500",
    badge:
      "bg-yellow-200 dark:bg-yellow-800 text-yellow-800 dark:text-yellow-200",
  },
};

function PyramidingWarningItem({ t, warning }) {
  const styles =
    PYRAMIDING_SEVERITY_STYLES[warning.severity] ||
    PYRAMIDING_SEVERITY_STYLES.medium;

  return (
    <div className={`p-3 rounded-lg border-l-4 ${styles.container}`}>
      <div className="flex items-start justify-between mb-1">
        <p className="font-semibold text-sm text-gray-800 dark:text-gray-200">
          {warning.message}
        </p>
        <span className={`text-xs px-2 py-1 rounded ${styles.badge}`}>
          {warning.severity === "info"
            ? "INFO"
            : warning.severity.toUpperCase()}
        </span>
      </div>
      <p className="text-xs text-gray-600 dark:text-gray-400 mt-2">
        <strong>{warning.regulation}:</strong> {warning.guidance}
      </p>
      {warning.conditions && (
        <div className="mt-2 text-xs text-gray-700 dark:text-gray-300">
          <strong>{t("tacticalCalc", "affectedConditions")}:</strong>{" "}
          {warning.conditions.join(", ")}
        </div>
      )}
    </div>
  );
}

function PyramidingWarningsSection({ t, pyramiding }) {
  if (!pyramiding.hasPotentialPyramiding) return null;
  return (
    <div className="bg-yellow-50 dark:bg-yellow-900/20 border-2 border-yellow-500 dark:border-yellow-600 rounded-xl p-4">
      <h4 className="font-bold text-yellow-800 dark:text-yellow-300 mb-3 flex items-center gap-2">
        <span>⚠️</span> {t("tacticalCalc", "pyramidingAlert")}
      </h4>
      <p className="text-sm text-yellow-700 dark:text-yellow-400 mb-3">
        {pyramiding.summary}
      </p>
      <div className="space-y-2">
        {pyramiding.warnings.map((warning) => (
          <PyramidingWarningItem
            key={warning.message}
            t={t}
            warning={warning}
          />
        ))}
      </div>
      <p className="text-xs text-gray-600 dark:text-gray-400 mt-3 italic">
        {t("tacticalCalc", "automatedCheck")}
      </p>
    </div>
  );
}

function TdiuAdvisorySection({ tdiu }) {
  if (!tdiu.eligible) return null;
  return (
    <div className="bg-indigo-50 dark:bg-indigo-900/20 border-2 border-indigo-400 dark:border-indigo-600 rounded-xl p-4">
      <h4 className="font-bold text-indigo-800 dark:text-indigo-300 mb-2 flex items-center gap-2">
        <span>💼</span> You may qualify for TDIU
      </h4>
      <p className="text-sm text-indigo-700 dark:text-indigo-300">
        {tdiu.basis === "single60"
          ? "One disability is rated 60% or higher (disabilities of one or both legs, or of one or both arms, count as one), meeting the schedular TDIU threshold under 38 CFR § 4.16(a)."
          : "These ratings combine to 70% or higher with at least one disability rated 40% or higher (disabilities of one or both legs, or of one or both arms, count as one), meeting the schedular TDIU threshold under 38 CFR § 4.16(a)."}{" "}
        If your service-connected conditions prevent you from maintaining
        substantially gainful employment, TDIU pays at the 100% rate even below
        a 100% schedular rating. The TDIU Work Impact Builder tool can help you
        prepare VA Form 21-8940 - and speak with a VSO before filing.
      </p>
    </div>
  );
}

function GapAnalysisSection({
  t,
  results,
  ratingNeededFor90,
  ratingNeededFor100,
}) {
  if (results.nextTier === undefined) return null;
  return (
    <div className="bg-gray-50 dark:bg-gray-900 rounded-xl p-4 border border-gray-200 dark:border-gray-700">
      <h4 className="font-semibold text-gray-800 dark:text-gray-200 mb-3 flex items-center gap-2">
        <span>🎯</span> {t("tacticalCalc", "gapAnalysis")}
      </h4>

      {results.combinedRating >= 100 ? (
        <div className="text-center py-4">
          <span className="text-4xl">🎉</span>
          <p className="text-green-600 dark:text-green-400 font-bold text-lg mt-2">
            {t("tacticalCalc", "youveReached100")}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Gap to next tier */}
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-600 dark:text-gray-400">
              {t("tacticalCalc", "gapTo")} {results.nextTier}%:
            </span>
            <span className="font-semibold text-orange-600 dark:text-orange-400">
              {results.gapToNext10}% {t("tacticalCalc", "away")}
            </span>
          </div>

          {/* Progress bar to next tier */}
          <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-blue-500 to-indigo-500 rounded-full transition-all duration-500"
              style={{
                width: `${((10 - results.gapToNext10) / 10) * 100}%`,
              }}
            />
          </div>

          {/* What you need */}
          {results.combinedRating < 90 && (
            <div className="p-3 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 rounded-lg">
              <p className="text-sm text-amber-700 dark:text-amber-300">
                <strong>{t("tacticalCalc", "toReach90")}</strong>{" "}
                {t("tacticalCalc", "needApprox")}{" "}
                <strong>{ratingNeededFor90}%</strong>{" "}
                {t("tacticalCalc", "moreInNewRatings")}.
              </p>
            </div>
          )}

          {results.combinedRating < 100 && (
            <div className="p-3 bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-700 rounded-lg">
              <p className="text-sm text-green-700 dark:text-green-300">
                <strong>{t("tacticalCalc", "toReach100")}</strong>{" "}
                {t("tacticalCalc", "needApprox")}{" "}
                <strong>{ratingNeededFor100}%</strong>{" "}
                {t("tacticalCalc", "moreInNewRatings")}.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function QuickPayPreview({ t, results, setActiveTab }) {
  return (
    <div className="bg-green-50 dark:bg-green-900/20 rounded-xl p-4 border border-green-200 dark:border-green-700">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-green-600 dark:text-green-400">
            {t("tacticalCalc", "monthlyPaySolo")}
          </p>
          <p className="text-2xl font-bold text-green-700 dark:text-green-300">
            {formatMoney(soloRate(results.combinedRating))}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab("paycheck")}
          className="px-3 py-2 bg-green-600 text-white text-sm rounded-lg hover:bg-green-700"
        >
          {t("tacticalCalc", "addDependents")}
        </button>
      </div>
    </div>
  );
}

function CalculationStepDetail({ step }) {
  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg p-3 border-l-4 border-blue-500">
      <div className="font-semibold text-gray-800 dark:text-gray-200 mb-2 flex items-center gap-2">
        <span className="bg-blue-500 text-white w-6 h-6 rounded-full flex items-center justify-center text-xs">
          {step.step}
        </span>
        {step.description}
      </div>
      {step.bilateral && step.bilateral.length > 0 && (
        <div className="ml-8 text-sm space-y-1">
          <div className="text-purple-600 dark:text-purple-400 font-medium">
            🔄 Bilateral: {step.bilateral.join(", ")}
          </div>
        </div>
      )}
      {step.nonBilateral && step.nonBilateral.length > 0 && (
        <div className="ml-8 text-sm text-gray-600 dark:text-gray-400">
          Non-bilateral: {step.nonBilateral.join(", ")}
        </div>
      )}
      {step.excludedFromFactor && step.excludedFromFactor.length > 0 && (
        <div className="ml-8 text-sm text-gray-600 dark:text-gray-400">
          Left out of the bilateral factor because that gives a higher rating
          (38 CFR § 4.26(d)): {step.excludedFromFactor.join(", ")}
        </div>
      )}
      {step.ratings && (
        <div className="ml-8 text-sm font-mono text-gray-700 dark:text-gray-300">
          Ratings (sorted): [{step.ratings.join("%, ")}%]
        </div>
      )}
      {step.bilateralGroupRating && (
        <div className="ml-8 mt-2 p-2 bg-purple-50 dark:bg-purple-900/30 rounded text-sm">
          <div className="text-purple-700 dark:text-purple-300">
            <div>Combined: {step.combinedBilateral}%</div>
            <div>
              Bilateral Factor (+10%): {step.bilateralFactor}%
              {step.bilateralFactorCapped && " (group capped at 100%)"}
            </div>
            <div className="font-bold mt-1">
              Group Rating: {step.bilateralGroupRating}%
            </div>
          </div>
        </div>
      )}
      {step.rawScore !== undefined && (
        <div className="ml-8 mt-2 p-2 bg-green-50 dark:bg-green-900/30 rounded text-sm">
          <div className="text-green-700 dark:text-green-300 space-y-1">
            <div className="font-mono">Raw Score: {step.rawScore}%</div>
            <div className="font-bold">
              Final (rounded to 10): {step.roundedTo}%
            </div>
            {step.method && (
              <div className="text-xs text-green-600 dark:text-green-400 mt-1">
                ✓ {step.method}
              </div>
            )}
            {step.validation && (
              <div className="text-xs text-gray-600 dark:text-gray-400 mt-1 flex items-center gap-1">
                {step.validation.outputValid ? "✅" : "⚠️"}
                {step.validation.roundingRule}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function CalculationStepsSection({ t, showSteps, setShowSteps, results }) {
  return (
    <>
      <button
        type="button"
        onClick={() => setShowSteps(!showSteps)}
        className="w-full px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 flex items-center justify-center gap-2"
      >
        <span>{showSteps ? "▼" : "▶"}</span>
        {showSteps
          ? t("tacticalCalc", "hideCalculationSteps")
          : t("tacticalCalc", "showCalculationSteps")}
      </button>

      {showSteps && results.calculationSteps.length > 0 && (
        <div className="bg-gray-100 dark:bg-gray-900 rounded-lg p-4 space-y-3">
          <div className="text-xs text-gray-600 dark:text-gray-400 mb-3 flex items-center gap-2">
            <span>📋</span>
            <span>{t("tacticalCalc", "officialVAMethod")}</span>
          </div>
          {results.calculationSteps.map((step) => (
            <CalculationStepDetail key={step.step} step={step} />
          ))}
          <div className="mt-4 p-3 bg-blue-50 dark:bg-blue-900/30 rounded-lg border border-blue-200 dark:border-blue-700">
            <div className="text-xs text-blue-700 dark:text-blue-300 space-y-1">
              <div className="font-semibold">
                ✓ {t("tacticalCalc", "calculationVerified")}
              </div>
              <div>{t("tacticalCalc", "matchesCalculators")}</div>
              <div>{t("tacticalCalc", "usingOfficialMethod")}</div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function CalculatorResultsSection({
  t,
  showSteps,
  setShowSteps,
  results,
  pyramiding,
  tdiu,
  ratingNeededFor90,
  ratingNeededFor100,
  setActiveTab,
}) {
  return (
    <div className="space-y-6">
      <p role="status" aria-live="polite" className="sr-only">
        {t("tacticalCalc", "combined")}: {results.combinedRating}%
      </p>

      <ResultsValidationBadge t={t} />

      <MainRatingDisplay t={t} results={results} />

      <BilateralIssuesNotice t={t} issues={results.bilateralIssues} />

      <IgnoredRatingsNotice t={t} ignored={results.ignoredEntries} />

      {/* Pyramiding Warnings - NEW */}
      <PyramidingWarningsSection t={t} pyramiding={pyramiding} />

      {/* TDIU Advisory (38 CFR § 4.16(a)) */}
      <TdiuAdvisorySection tdiu={tdiu} />

      {/* Gap Analysis */}
      <GapAnalysisSection
        t={t}
        results={results}
        ratingNeededFor90={ratingNeededFor90}
        ratingNeededFor100={ratingNeededFor100}
      />

      {/* Quick Pay Preview */}
      <QuickPayPreview t={t} results={results} setActiveTab={setActiveTab} />

      {/* Show Calculation Steps */}
      <CalculationStepsSection
        t={t}
        showSteps={showSteps}
        setShowSteps={setShowSteps}
        results={results}
      />
    </div>
  );
}

function CalculatorTab({
  t,
  conditions,
  handleClearWorksheet,
  myRatings,
  newCondition,
  setNewCondition,
  showSteps,
  setShowSteps,
  recordCandidates,
  recordsAnnouncement,
  allBodyParts,
  canBeBilateral,
  handleAddCondition,
  handleRemoveCondition,
  handleEditCondition,
  handleLoadFromRecords,
  handleLoadMyRatings,
  results,
  pyramiding,
  tdiu,
  ratingNeededFor90,
  ratingNeededFor100,
  setActiveTab,
}) {
  const props = {
    t,
    conditions,
    handleClearWorksheet,
    myRatings,
    newCondition,
    setNewCondition,
    showSteps,
    setShowSteps,
    recordCandidates,
    recordsAnnouncement,
    allBodyParts,
    canBeBilateral,
    handleAddCondition,
    handleRemoveCondition,
    handleEditCondition,
    handleLoadFromRecords,
    handleLoadMyRatings,
    results,
    pyramiding,
    tdiu,
    ratingNeededFor90,
    ratingNeededFor100,
    setActiveTab,
  };
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 h-full">
      <CalculatorInputSection {...props} />

      <CalculatorResultsSection {...props} />
    </div>
  );
}

function MyRatingsHeaderInfo({ t }) {
  return (
    <div className="bg-gradient-to-r from-amber-50 to-yellow-50 dark:from-amber-900/30 dark:to-yellow-900/30 rounded-xl p-4 border border-amber-200 dark:border-amber-700">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 bg-amber-100 dark:bg-amber-900 rounded-lg flex items-center justify-center flex-shrink-0">
          <span className="text-xl">⭐</span>
        </div>
        <div>
          <h3 className="font-bold text-amber-800 dark:text-amber-200">
            {t("tacticalCalc", "myVARatings")}
          </h3>
          <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">
            {t("tacticalCalc", "myVARatingsDesc")}
          </p>
        </div>
      </div>
    </div>
  );
}

function SaveConfirmationBanner({ t, showSaveConfirm }) {
  if (!showSaveConfirm) return null;
  return (
    <div className="bg-green-100 dark:bg-green-900/30 border border-green-300 dark:border-green-700 rounded-lg p-3 flex items-center gap-2">
      <span className="text-green-600 dark:text-green-400">✓</span>
      <span className="text-green-700 dark:text-green-300 text-sm">
        {t("tacticalCalc", "ratingsSavedSuccess")}
      </span>
    </div>
  );
}

function MyRatingRow({ rating, allBodyParts, handleRemoveFromMyRatings }) {
  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg p-3 border border-gray-200 dark:border-gray-700 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <div
          className={`w-10 h-10 rounded-lg flex items-center justify-center font-bold text-white ${getRatingBadgeColor(rating.rating)}`}
        >
          {rating.rating}%
        </div>
        <div>
          <p className="font-medium text-gray-900 dark:text-white text-sm">
            {rating.name ||
              allBodyParts.find((bp) => bp.value === rating.bodyPart)?.label ||
              rating.bodyPart}
          </p>
          {rating.side !== "none" && (
            <p className="text-xs text-gray-500 dark:text-gray-400 capitalize">
              {rating.side}
            </p>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={() => handleRemoveFromMyRatings(rating.id)}
        className="p-1 text-gray-400 hover:text-red-500 transition-colors"
        aria-label="Remove"
      >
        <svg
          className="w-5 h-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
          />
        </svg>
      </button>
    </div>
  );
}

function SavedRatingsEmptyState({ t, setShowVAGovPaster, setActiveTab }) {
  return (
    <div className="bg-gray-50 dark:bg-gray-900 rounded-xl p-6 text-center border border-dashed border-gray-300 dark:border-gray-600">
      <span className="text-4xl mb-3 block">📋</span>
      <p className="text-gray-600 dark:text-gray-400 mb-4">
        {t("tacticalCalc", "noRatingsSavedYet")}
      </p>
      <p className="text-sm text-gray-500 dark:text-gray-500 mb-4">
        {t("tacticalCalc", "pasteRatingsDesc")}
      </p>
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => setShowVAGovPaster(true)}
          className="w-full px-4 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-lg hover:from-blue-700 hover:to-indigo-700 transition-all shadow-md hover:shadow-lg font-semibold flex items-center justify-center gap-2"
        >
          <span className="text-lg">📋</span>{" "}
          {t("tacticalCalc", "pasteFromVAGov")}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("calculator")}
          className="w-full px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors text-sm"
        >
          {t("tacticalCalc", "orAddInCalculator")}
        </button>
      </div>
    </div>
  );
}

function SavedRatingsList({
  t,
  myRatings,
  allBodyParts,
  handleLoadMyRatings,
  handleRemoveFromMyRatings,
  setShowVAGovPaster,
  setActiveTab,
  conditions,
  handleSaveAsMyRatings,
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="font-semibold text-gray-800 dark:text-gray-200">
          {t("tacticalCalc", "savedRatings")}
        </h4>
        {myRatings.length > 0 && (
          <button
            type="button"
            onClick={handleLoadMyRatings}
            className="text-sm text-blue-600 dark:text-blue-400 hover:underline"
          >
            {t("tacticalCalc", "loadIntoCalculator")}
          </button>
        )}
      </div>

      {myRatings.length === 0 ? (
        <SavedRatingsEmptyState
          t={t}
          setShowVAGovPaster={setShowVAGovPaster}
          setActiveTab={setActiveTab}
        />
      ) : (
        <div className="space-y-2">
          {myRatings.map((rating, index) => (
            <MyRatingRow
              key={rating.id || index}
              rating={rating}
              allBodyParts={allBodyParts}
              handleRemoveFromMyRatings={handleRemoveFromMyRatings}
            />
          ))}
        </div>
      )}

      {/* Action Buttons */}
      <div className="space-y-2">
        {/* Save from Calculator Button */}
        {conditions.length > 0 && (
          <button
            type="button"
            onClick={handleSaveAsMyRatings}
            className="w-full bg-blue-500 hover:bg-blue-600 text-white py-2 px-4 rounded-lg font-medium flex items-center justify-center gap-2 transition-colors"
          >
            <span>⭐</span> {t("tacticalCalc", "saveCalcConditions")}
          </button>
        )}
      </div>
    </div>
  );
}

function MyRatingsPyramidingWarning({ t, myRatingsPyramiding }) {
  if (!myRatingsPyramiding.hasPotentialPyramiding) return null;
  return (
    <div className="bg-yellow-50 dark:bg-yellow-900/20 border-2 border-yellow-500 dark:border-yellow-600 rounded-lg p-4">
      <h5 className="font-bold text-yellow-800 dark:text-yellow-300 mb-2 flex items-center gap-2">
        <span>⚠️</span> {t("tacticalCalc", "pyramidingAlert")}
      </h5>
      <p className="text-xs text-yellow-700 dark:text-yellow-400 mb-2">
        {myRatingsPyramiding.summary}
      </p>
      <div className="space-y-2 max-h-48 overflow-y-auto">
        {myRatingsPyramiding.warnings.map((warning) => (
          <div
            key={warning.message}
            className="text-xs p-2 bg-white dark:bg-gray-800 rounded border-l-2 border-yellow-500"
          >
            <p className="font-semibold text-gray-800 dark:text-gray-200 mb-1">
              {warning.message}
            </p>
            <p className="text-gray-600 dark:text-gray-400">
              {warning.regulation}: {warning.guidance}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function MyRatingsGapAnalysis({ t, myRatingsResults }) {
  if (myRatingsResults.combinedRating >= 100) return null;
  return (
    <div className="bg-purple-50 dark:bg-purple-900/30 rounded-lg p-4 border border-purple-200 dark:border-purple-700">
      <h5 className="font-semibold text-purple-800 dark:text-purple-200 mb-2">
        {t("tacticalCalc", "gapToNext")}
      </h5>
      <p className="text-sm text-purple-700 dark:text-purple-300">
        <strong>{myRatingsResults.gapToNext10}%</strong>{" "}
        {t("tacticalCalc", "awayFromNextTier")}
        {myRatingsResults.combinedRating < 100 &&
          myRatingsResults.combinedRating >= 90 && (
            <span className="block mt-1">
              {t("tacticalCalc", "closeToHundred")}
            </span>
          )}
      </p>
    </div>
  );
}

function MyRatingsSummaryFilled({
  t,
  myRatings,
  myRatingsResults,
  myRatingsPyramiding,
}) {
  return (
    <>
      {/* Combined Rating Display */}
      <div className="bg-gradient-to-br from-blue-600 to-indigo-700 text-white rounded-xl p-6 text-center">
        <p className="text-blue-100 text-sm mb-2">
          {t("tacticalCalc", "myCombinedRating")}
        </p>
        <div className="text-5xl font-bold mb-2">
          {myRatingsResults.combinedRating}%
        </div>
        {myRatingsResults.bilateralFactor > 0 && (
          <p className="text-blue-200 text-sm">
            {t("tacticalCalc", "includesBilateral")}{" "}
            {myRatingsResults.bilateralFactor.toFixed(1)}%
          </p>
        )}
      </div>

      <BilateralIssuesNotice t={t} issues={myRatingsResults.bilateralIssues} />

      <IgnoredRatingsNotice t={t} ignored={myRatingsResults.ignoredEntries} />

      {/* Monthly Pay Estimate */}
      <div className="bg-gradient-to-br from-green-600 to-emerald-700 text-white rounded-xl p-6 text-center">
        <p className="text-green-100 text-sm mb-2">
          {t("tacticalCalc", "estimatedMonthlyPaySolo")}
        </p>
        <div className="text-4xl font-bold">
          {formatMoney(soloRate(myRatingsResults.combinedRating))}
        </div>
        <p className="text-green-200 text-sm mt-2">
          {formatMoney(soloRate(myRatingsResults.combinedRating) * 12)}/
          {t("tacticalCalc", "yearlyPay").toLowerCase()}
        </p>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-3 text-center">
          <div className="text-2xl font-bold text-gray-900 dark:text-white">
            {myRatings.length}
          </div>
          <div className="text-xs text-gray-500 dark:text-gray-400">
            {t("tacticalCalc", "conditions")}
          </div>
        </div>
        <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-3 text-center">
          <div className="text-2xl font-bold text-gray-900 dark:text-white">
            {myRatingsResults.rawScore}%
          </div>
          <div className="text-xs text-gray-500 dark:text-gray-400">
            {t("tacticalCalc", "rawScore")}
          </div>
        </div>
      </div>

      {/* Gap Analysis */}
      <MyRatingsGapAnalysis t={t} myRatingsResults={myRatingsResults} />

      {/* Pyramiding Warnings for My Ratings */}
      <MyRatingsPyramidingWarning
        t={t}
        myRatingsPyramiding={myRatingsPyramiding}
      />
    </>
  );
}

function MyRatingsSummaryEmpty({ t }) {
  return (
    <div className="bg-gray-50 dark:bg-gray-900 rounded-xl p-6 text-center">
      <span className="text-6xl mb-4 block opacity-30">📊</span>
      <p className="text-gray-500 dark:text-gray-400">
        {t("tacticalCalc", "saveRatingsToSee")}
      </p>
    </div>
  );
}

function MyRatingsSummarySection({
  t,
  myRatings,
  myRatingsResults,
  myRatingsPyramiding,
}) {
  return (
    <div className="space-y-4">
      {myRatings.length > 0 ? (
        <MyRatingsSummaryFilled
          t={t}
          myRatings={myRatings}
          myRatingsResults={myRatingsResults}
          myRatingsPyramiding={myRatingsPyramiding}
        />
      ) : (
        <MyRatingsSummaryEmpty t={t} />
      )}
    </div>
  );
}

function MyRatingsProTip({ t }) {
  return (
    <div className="bg-blue-50 dark:bg-blue-900/30 rounded-xl p-4 border border-blue-200 dark:border-blue-700">
      <div className="flex gap-3">
        <span className="text-xl">💡</span>
        <div>
          <p className="text-sm text-blue-800 dark:text-blue-200">
            <strong>{t("tacticalCalc", "proTip")}:</strong>{" "}
            {t("tacticalCalc", "proTipDesc")}
          </p>
          <ul className="text-sm text-blue-700 dark:text-blue-300 mt-2 space-y-1 list-disc list-inside">
            <li>{t("tacticalCalc", "proTipItem1")}</li>
            <li>{t("tacticalCalc", "proTipItem2")}</li>
            <li>{t("tacticalCalc", "proTipItem3")}</li>
            <li>{t("tacticalCalc", "proTipItem4")}</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

function MyRatingsTab({
  t,
  conditions,
  myRatings,
  showSaveConfirm,
  setActiveTab,
  setShowVAGovPaster,
  allBodyParts,
  handleSaveAsMyRatings,
  handleLoadMyRatings,
  handleRemoveFromMyRatings,
  myRatingsResults,
  myRatingsPyramiding,
}) {
  return (
    <div className="space-y-6">
      <MyRatingsHeaderInfo t={t} />

      <SaveConfirmationBanner t={t} showSaveConfirm={showSaveConfirm} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SavedRatingsList
          t={t}
          myRatings={myRatings}
          allBodyParts={allBodyParts}
          handleLoadMyRatings={handleLoadMyRatings}
          handleRemoveFromMyRatings={handleRemoveFromMyRatings}
          setShowVAGovPaster={setShowVAGovPaster}
          setActiveTab={setActiveTab}
          conditions={conditions}
          handleSaveAsMyRatings={handleSaveAsMyRatings}
        />

        <MyRatingsSummarySection
          t={t}
          myRatings={myRatings}
          myRatingsResults={myRatingsResults}
          myRatingsPyramiding={myRatingsPyramiding}
        />
      </div>

      {/* Integration Note */}
      <MyRatingsProTip t={t} />
    </div>
  );
}

function CapResultsHeaderInfo({
  t,
  setCapResults,
  onClearCapResults,
  setActiveTab,
}) {
  return (
    <div className="bg-gradient-to-r from-teal-50 to-emerald-50 dark:from-teal-900/30 dark:to-emerald-900/30 rounded-xl p-4 border border-teal-200 dark:border-teal-700">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 bg-teal-100 dark:bg-teal-900 rounded-lg flex items-center justify-center flex-shrink-0">
          <span className="text-xl">🏥</span>
        </div>
        <div className="flex-1">
          <h3 className="font-bold text-teal-900 dark:text-teal-100">
            {t("tacticalCalc", "capSimulatorResults")}
          </h3>
          <p className="text-sm text-teal-700 dark:text-teal-300 mt-1">
            {t("tacticalCalc", "capSimulatorDesc")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setCapResults([]);
            if (onClearCapResults) onClearCapResults();
            setActiveTab("calculator");
          }}
          className="text-sm text-teal-600 dark:text-teal-400 hover:underline"
        >
          {t("tacticalCalc", "clearAll")}
        </button>
      </div>
    </div>
  );
}

function CapResultCard({
  t,
  result,
  index,
  setConditions,
  handleAddToMyRatings,
  removeCapResult,
}) {
  return (
    <div className="bg-white dark:bg-gray-700 rounded-xl p-4 border-2 border-teal-200 dark:border-teal-700 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-3">
          <div
            className={`w-14 h-14 rounded-lg flex items-center justify-center font-bold text-white text-xl ${getRatingBadgeColor(result.rating)}`}
          >
            {result.rating}%
          </div>
          <div>
            <p className="font-semibold text-gray-900 dark:text-white">
              {result.conditionName}
            </p>
            {result.diagnosticCode && (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                DC {result.diagnosticCode}
              </p>
            )}
          </div>
        </div>
        <span className="px-2 py-1 bg-teal-100 dark:bg-teal-900 text-teal-700 dark:text-teal-300 text-xs rounded-full">
          C&P Sim
        </span>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            // Add to current calculator conditions
            const condition = {
              id: Date.now().toString() + index,
              name: result.conditionName,
              bodyPart: "other",
              rating: result.rating,
              side: "none",
              source: "C&P Simulator",
              diagnosticCode: result.diagnosticCode,
            };
            setConditions((prev) => [...prev, condition]);
            // Remove from C&P results
            removeCapResult(index);
          }}
          className="flex-1 py-2 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 transition-colors flex items-center justify-center gap-2"
        >
          <span>🧮</span> {t("tacticalCalc", "addToCalculator")}
        </button>
        <button
          type="button"
          onClick={() => {
            // Add directly to My Ratings
            const rating = {
              name: result.conditionName,
              bodyPart: "other",
              rating: result.rating,
              side: "none",
              source: "C&P Simulator",
              diagnosticCode: result.diagnosticCode,
            };
            handleAddToMyRatings(rating);
            // Remove from C&P results
            removeCapResult(index);
          }}
          className="flex-1 py-2 bg-amber-500 text-white rounded-lg text-sm font-medium hover:bg-amber-600 transition-colors flex items-center justify-center gap-2"
        >
          <span>⭐</span> {t("tacticalCalc", "saveToMyRatings")}
        </button>
      </div>
    </div>
  );
}

function CapResultsGrid({
  t,
  capResults,
  setConditions,
  handleAddToMyRatings,
  removeCapResult,
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {capResults.map((result, index) => (
        <CapResultCard
          key={result.id || index}
          t={t}
          result={result}
          index={index}
          setConditions={setConditions}
          handleAddToMyRatings={handleAddToMyRatings}
          removeCapResult={removeCapResult}
        />
      ))}
    </div>
  );
}

function CapResultsPreviewStats({ t, conditions, capResults }) {
  const previewConditions = [
    ...conditions,
    ...capResults.map((r, i) => ({
      id: `preview-${i}`,
      name: r.conditionName,
      bodyPart: "other",
      rating: r.rating,
      side: "none",
    })),
  ];
  const previewResults = calculateVARating(previewConditions);

  return (
    <div className="grid grid-cols-3 gap-3 text-center">
      <div className="bg-white dark:bg-gray-800 rounded-lg p-3">
        <div className="text-2xl font-bold text-blue-600">
          {conditions.length}
        </div>
        <div className="text-xs text-gray-500">
          {t("tacticalCalc", "current")}
        </div>
      </div>
      <div className="bg-white dark:bg-gray-800 rounded-lg p-3">
        <div className="text-2xl font-bold text-teal-600">
          +{capResults.length}
        </div>
        <div className="text-xs text-gray-500">
          {t("tacticalCalc", "fromCAP")}
        </div>
      </div>
      <div className="bg-white dark:bg-gray-800 rounded-lg p-3">
        <div className="text-2xl font-bold text-green-600">
          {previewResults.combinedRating}%
        </div>
        <div className="text-xs text-gray-500">
          {t("tacticalCalc", "combined")}
        </div>
      </div>
    </div>
  );
}

function CapResultsAddAllButton({
  t,
  capResults,
  setConditions,
  setCapResults,
  onClearCapResults,
  setActiveTab,
}) {
  return (
    <button
      type="button"
      onClick={() => {
        // Add all C&P results to conditions
        const newConditions = capResults.map((r, i) => ({
          id: Date.now().toString() + i,
          name: r.conditionName,
          bodyPart: "other",
          rating: r.rating,
          side: "none",
          source: "C&P Simulator",
          diagnosticCode: r.diagnosticCode,
        }));
        setConditions((prev) => [...prev, ...newConditions]);
        setCapResults([]);
        if (onClearCapResults) onClearCapResults();
        setActiveTab("calculator");
      }}
      className="w-full mt-3 bg-blue-500 hover:bg-blue-600 text-white py-2 px-4 rounded-md font-medium transition-colors"
    >
      {t("tacticalCalc", "addAllToCalculator")}
    </button>
  );
}

function CapResultsCombinedPreview({
  t,
  conditions,
  capResults,
  setConditions,
  setCapResults,
  onClearCapResults,
  setActiveTab,
}) {
  if (capResults.length === 0) return null;
  return (
    <div className="bg-gray-50 dark:bg-gray-900 rounded-xl p-4 border border-gray-200 dark:border-gray-700">
      <h4 className="font-semibold text-gray-900 dark:text-white mb-3">
        {t("tacticalCalc", "quickPreview")}
      </h4>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
        {t("tacticalCalc", "ifYouAddAll")}
      </p>

      <CapResultsPreviewStats
        t={t}
        conditions={conditions}
        capResults={capResults}
      />

      <CapResultsAddAllButton
        t={t}
        capResults={capResults}
        setConditions={setConditions}
        setCapResults={setCapResults}
        onClearCapResults={onClearCapResults}
        setActiveTab={setActiveTab}
      />
    </div>
  );
}

function CapResultsEducationalNote({ t }) {
  return (
    <div className="bg-blue-50 dark:bg-blue-900/30 rounded-xl p-4 border border-blue-200 dark:border-blue-700">
      <div className="flex gap-3">
        <span className="text-xl">💡</span>
        <div>
          <p className="text-sm text-blue-800 dark:text-blue-200">
            <strong>{t("common", "remember") || "Remember"}:</strong>{" "}
            {t("tacticalCalc", "capRemember")}
          </p>
        </div>
      </div>
    </div>
  );
}

function CapResultsTab({
  t,
  conditions,
  setConditions,
  capResults,
  setCapResults,
  setActiveTab,
  handleAddToMyRatings,
  removeCapResult,
  onClearCapResults,
}) {
  return (
    <div className="space-y-6">
      <CapResultsHeaderInfo
        t={t}
        setCapResults={setCapResults}
        onClearCapResults={onClearCapResults}
        setActiveTab={setActiveTab}
      />

      <CapResultsGrid
        t={t}
        capResults={capResults}
        setConditions={setConditions}
        handleAddToMyRatings={handleAddToMyRatings}
        removeCapResult={removeCapResult}
      />

      <CapResultsCombinedPreview
        t={t}
        conditions={conditions}
        capResults={capResults}
        setConditions={setConditions}
        setCapResults={setCapResults}
        onClearCapResults={onClearCapResults}
        setActiveTab={setActiveTab}
      />

      {/* Educational Note */}
      <CapResultsEducationalNote t={t} />
    </div>
  );
}

function RatesHeaderInfo({ t }) {
  const { year, effectiveDate } = getCurrentYearRates();
  const { language } = useLanguage();
  return (
    <div className="bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-900/30 dark:to-emerald-900/30 rounded-xl p-4 border border-green-200 dark:border-green-700">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 bg-green-100 dark:bg-green-900 rounded-lg flex items-center justify-center flex-shrink-0">
          <span className="text-xl">📊</span>
        </div>
        <div>
          <h3 className="font-bold text-green-800 dark:text-green-200">
            {t("tacticalCalc", "vaDisabilityRatesYear", { year })}
          </h3>
          <p className="text-sm text-green-700 dark:text-green-300 mt-1">
            {t("tacticalCalc", "effectiveDate", {
              date: formatRateDate(effectiveDate, language),
            })}{" "}
            • {t("tacticalCalc", "source")}:{" "}
            <a
              href="https://www.va.gov/disability/compensation-rates/veteran-rates/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:no-underline"
            >
              VA.gov
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}

function BasicRatesCards({ t }) {
  return (
    <div className="bg-gray-50 dark:bg-gray-900 rounded-xl p-4 border border-gray-200 dark:border-gray-700">
      <h4 className="font-semibold text-gray-800 dark:text-gray-200 mb-3 flex items-center gap-2">
        <span className="w-8 h-8 bg-blue-100 dark:bg-blue-900 rounded-lg flex items-center justify-center text-sm">
          💰
        </span>
        {t("tacticalCalc", "veteransWith10to20")}
      </h4>
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
        {t("tacticalCalc", "noDependentBenefits")}
      </p>
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white dark:bg-gray-800 rounded-lg p-3 border border-gray-200 dark:border-gray-700">
          <div className="text-2xl font-bold text-gray-900 dark:text-white">
            {formatMoney(soloRate(10))}
          </div>
          <div className="text-sm text-gray-500 dark:text-gray-400">
            10% Rating
          </div>
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-lg p-3 border border-gray-200 dark:border-gray-700">
          <div className="text-2xl font-bold text-gray-900 dark:text-white">
            {formatMoney(soloRate(20))}
          </div>
          <div className="text-sm text-gray-500 dark:text-gray-400">
            20% Rating
          </div>
        </div>
      </div>
    </div>
  );
}

function VeteranAloneRatesTable({ t }) {
  return (
    <div className="bg-gray-50 dark:bg-gray-900 rounded-xl p-4 border border-gray-200 dark:border-gray-700">
      <h4 className="font-semibold text-gray-800 dark:text-gray-200 mb-3 flex items-center gap-2">
        <span className="w-8 h-8 bg-indigo-100 dark:bg-indigo-900 rounded-lg flex items-center justify-center text-sm">
          👤
        </span>
        {t("tacticalCalc", "veteranAlone")}
      </h4>
      <ScrollRegion label={t("tacticalCalc", "veteranAlone")}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b dark:border-gray-700">
              <th className="text-left py-2 px-3 text-gray-600 dark:text-gray-400">
                {t("tacticalCalc", "rating")}
              </th>
              <th className="text-right py-2 px-3 text-gray-600 dark:text-gray-400">
                {t("tacticalCalc", "monthly")}
              </th>
              <th className="text-right py-2 px-3 text-gray-600 dark:text-gray-400">
                {t("tacticalCalc", "annual")}
              </th>
            </tr>
          </thead>
          <tbody>
            {[30, 40, 50, 60, 70, 80, 90, 100].map((rating) => (
              <tr
                key={rating}
                className={`border-b dark:border-gray-700 ${rating === 100 ? "bg-green-50 dark:bg-green-900/20" : ""}`}
              >
                <td className="py-2 px-3 font-medium text-gray-900 dark:text-white">
                  {rating}%
                </td>
                <td className="py-2 px-3 text-right font-semibold text-gray-900 dark:text-white">
                  {formatMoney(soloRate(rating))}
                </td>
                <td className="py-2 px-3 text-right text-gray-600 dark:text-gray-400">
                  {formatMoney(soloRate(rating) * 12)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </div>
  );
}

function WithSpouseRatesTable({ t }) {
  return (
    <div className="bg-gray-50 dark:bg-gray-900 rounded-xl p-4 border border-gray-200 dark:border-gray-700">
      <h4 className="font-semibold text-gray-800 dark:text-gray-200 mb-3 flex items-center gap-2">
        <span className="w-8 h-8 bg-pink-100 dark:bg-pink-900 rounded-lg flex items-center justify-center text-sm">
          💑
        </span>
        {t("tacticalCalc", "withSpouse")}
      </h4>
      <ScrollRegion label={t("tacticalCalc", "withSpouse")}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b dark:border-gray-700">
              <th className="text-left py-2 px-3 text-gray-600 dark:text-gray-400">
                {t("tacticalCalc", "rating")}
              </th>
              <th className="text-right py-2 px-3 text-gray-600 dark:text-gray-400">
                {t("tacticalCalc", "monthly")}
              </th>
              <th className="text-right py-2 px-3 text-gray-600 dark:text-gray-400">
                {t("tacticalCalc", "spouseAdd")}
              </th>
            </tr>
          </thead>
          <tbody>
            {[30, 40, 50, 60, 70, 80, 90, 100].map((rating) => (
              <tr key={rating} className="border-b dark:border-gray-700">
                <td className="py-2 px-3 font-medium text-gray-900 dark:text-white">
                  {rating}%
                </td>
                <td className="py-2 px-3 text-right font-semibold text-gray-900 dark:text-white">
                  {formatMoney(getCurrentYearRates().rates.spouse[rating])}
                </td>
                <td className="py-2 px-3 text-right text-green-600 dark:text-green-400">
                  +{formatMoney(dependentAmounts(rating).spouse)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </div>
  );
}

const ADDED_AMOUNT_ROWS = [
  { labelKey: "spouse", rateKey: "spouse" },
  { labelKey: "spouseAA", rateKey: "spouseAidAttendance" },
  { labelKey: "firstChild", rateKey: "firstChild" },
  { labelKey: "addlChildUnder18", rateKey: "additionalChildUnder18" },
  { labelKey: "childSchool", rateKey: "childSchool" },
  { labelKey: "oneParent", rateKey: "parentOne" },
  { labelKey: "twoParents", rateKey: "parentTwo" },
];

const ADDED_AMOUNT_TIERS = [30, 40, 50, 60, 70, 80, 90, 100];

function AddedAmountRow({ t, labelKey, rateKey }) {
  return (
    <tr className="border-b dark:border-gray-700">
      <td className="py-2 px-3 text-gray-900 dark:text-white">
        {t("tacticalCalc", labelKey)}
      </td>
      {ADDED_AMOUNT_TIERS.map((tier) => (
        <td
          key={tier}
          className="py-2 px-3 text-right text-green-600 dark:text-green-400"
        >
          +{formatMoney(dependentAmounts(tier)[rateKey])}
        </td>
      ))}
    </tr>
  );
}

function AddedAmountsTable({ t }) {
  return (
    <div className="bg-gray-50 dark:bg-gray-900 rounded-xl p-4 border border-gray-200 dark:border-gray-700">
      <h4 className="font-semibold text-gray-800 dark:text-gray-200 mb-3 flex items-center gap-2">
        <span className="w-8 h-8 bg-amber-100 dark:bg-amber-900 rounded-lg flex items-center justify-center text-sm">
          ➕
        </span>
        {t("tacticalCalc", "additionalAmounts")}
      </h4>
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
        {t("tacticalCalc", "additionalAmountsNote")}
      </p>
      <ScrollRegion label={t("tacticalCalc", "additionalAmounts")}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b dark:border-gray-700">
              <th className="text-left py-2 px-3 text-gray-600 dark:text-gray-400">
                {t("tacticalCalc", "dependentType")}
              </th>
              {ADDED_AMOUNT_TIERS.map((tier) => (
                <th
                  key={tier}
                  className="text-right py-2 px-3 text-gray-600 dark:text-gray-400"
                >
                  {tier}%
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ADDED_AMOUNT_ROWS.map((row) => (
              <AddedAmountRow
                key={row.rateKey}
                t={t}
                labelKey={row.labelKey}
                rateKey={row.rateKey}
              />
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </div>
  );
}

const QUICK_REFERENCE_CARDS = [
  {
    row: "solo",
    translationId: "veteranAlone100",
    classes: "from-green-500 to-emerald-600",
    softText: "text-green-100",
  },
  {
    row: "spouse",
    translationId: "withSpouse100",
    classes: "from-blue-500 to-indigo-600",
    softText: "text-blue-100",
  },
  {
    row: "child_spouse",
    translationId: "withSpouseChild100",
    classes: "from-purple-500 to-pink-600",
    softText: "text-purple-100",
  },
];

function RatesQuickReferenceCards({ t }) {
  const { rates } = getCurrentYearRates();
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {QUICK_REFERENCE_CARDS.map((card) => (
        <div
          key={card.row}
          className={`bg-gradient-to-br ${card.classes} text-white rounded-xl p-4`}
        >
          <div className="text-3xl font-bold">
            {formatMoney(rates[card.row][100])}
          </div>
          <div className={`${card.softText} text-sm`}>
            {t("tacticalCalc", card.translationId)}
          </div>
          <div className={`${card.softText} text-xs mt-1`}>
            {formatMoney(rates[card.row][100] * 12)}/{t("tacticalCalc", "year")}
          </div>
        </div>
      ))}
    </div>
  );
}

function ColaNote({ t }) {
  return (
    <div className="bg-blue-50 dark:bg-blue-900/30 rounded-xl p-4 border border-blue-200 dark:border-blue-700">
      <div className="flex gap-3">
        <span className="text-xl">ℹ️</span>
        <div>
          <p className="text-sm text-blue-800 dark:text-blue-200">
            <strong>{t("tacticalCalc", "colaTitle")}:</strong>{" "}
            {t("tacticalCalc", "colaDescription")}
          </p>
          <a
            href="https://www.ssa.gov/cola/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-blue-600 dark:text-blue-400 hover:underline mt-2 inline-block"
          >
            {t("tacticalCalc", "learnMoreCola")} →
          </a>
        </div>
      </div>
    </div>
  );
}

function RatesTab({ t }) {
  return (
    <div className="space-y-6">
      <RatesHeaderInfo t={t} />

      <RateTableNotice />

      {/* Basic Rates - 10% to 20% */}
      <BasicRatesCards t={t} />

      {/* Veteran Alone Rates - 30% to 100% */}
      <VeteranAloneRatesTable t={t} />

      {/* With Spouse Rates */}
      <WithSpouseRatesTable t={t} />

      {/* Added Amounts Table */}
      <AddedAmountsTable t={t} />

      {/* Quick Reference Cards */}
      <RatesQuickReferenceCards t={t} />

      {/* COLA Note */}
      <ColaNote t={t} />
    </div>
  );
}

function TacticalCalculatorHeader({
  t,
  calculatorContentRef,
  onReportBug,
  onClose,
}) {
  const closeLabel = useCloseLabel();
  return (
    <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 text-white px-4 sm:px-6 py-4 sm:py-6 relative overflow-hidden">
      <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full -translate-y-16 translate-x-16"></div>

      <HeaderCloseSlot
        className="relative"
        close={
          <button
            type="button"
            onClick={onClose}
            className="p-2 sm:p-3 text-white hover:bg-white/20 rounded-lg transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center"
            aria-label={closeLabel}
          >
            <svg
              className="w-5 h-5 sm:w-6 sm:h-6"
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
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <div className="w-10 h-10 sm:w-14 sm:h-14 bg-white/20 backdrop-blur rounded-xl flex items-center justify-center flex-shrink-0">
            <span className="text-2xl sm:text-3xl">🧮</span>
          </div>
          <div className="min-w-0">
            <h2
              id="calculator-title"
              className="text-lg sm:text-2xl md:text-3xl font-bold"
            >
              {t("tacticalCalc", "title")}{" "}
              <span className="px-1.5 py-0.5 bg-amber-700 text-white text-[10px] font-bold rounded align-middle">
                {t("common", "beta")}
              </span>
            </h2>
            <p className="text-blue-100 text-xs sm:text-sm md:text-base mt-1 truncate">
              {t("tacticalCalc", "subtitle")}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
          <ShareButton
            targetRef={calculatorContentRef}
            filename="vet-rate-calculator"
            variant="icon"
          />
          {onReportBug && (
            <ReportBugLink
              onClick={onReportBug}
              variant="light"
              moduleName="Tactical Calculator"
            />
          )}
        </div>
      </HeaderCloseSlot>
    </div>
  );
}

function getTacticalCalculatorTabs(t, capResults) {
  return [
    {
      id: "myratings",
      label: t("tacticalCalc", "myRatingsTab"),
      shortLabel: "⭐ " + t("tacticalCalc", "myRatings"),
      icon: "⭐",
    },
    ...(capResults.length > 0
      ? [
          {
            id: "capresults",
            label: t("tacticalCalc", "capResultsTab"),
            shortLabel: "🏥 C&P",
            icon: "🏥",
            badge: capResults.length,
          },
        ]
      : []),
    {
      id: "calculator",
      label: t("tacticalCalc", "calculatorTab"),
      shortLabel: "🧮 " + t("tacticalCalc", "calculator"),
      icon: "🧮",
    },
    {
      id: "paycheck",
      label: t("tacticalCalc", "paycheckTab"),
      shortLabel: "💵 " + t("tacticalCalc", "paycheck"),
      icon: "💵",
    },
    {
      id: "whatif",
      label: t("tacticalCalc", "whatIfTab"),
      shortLabel: "🎯 " + t("tacticalCalc", "whatIf"),
      icon: "🎯",
    },
    {
      id: "rates",
      label: t("tacticalCalc", "ratesTab", {
        year: getCurrentYearRates().year,
      }),
      shortLabel:
        "📊 " +
        t("tacticalCalc", "ratesYear", { year: getCurrentYearRates().year }),
      icon: "📊",
    },
  ];
}

function TacticalCalculatorTabButton({ tab, activeTab, setActiveTab }) {
  return (
    <button
      type="button"
      role="tab"
      id={`calculator-tab-${tab.id}`}
      aria-selected={activeTab === tab.id}
      aria-controls={`calculator-panel-${tab.id}`}
      tabIndex={activeTab === tab.id ? 0 : -1}
      onClick={() => setActiveTab(tab.id)}
      className={`flex-1 sm:flex-none min-w-[70px] sm:min-w-[80px] px-2 sm:px-3 md:px-4 py-2 sm:py-2.5 md:py-3 text-xs sm:text-sm font-medium rounded-t-lg transition-colors whitespace-nowrap flex items-center justify-center gap-1 sm:gap-2 min-h-[44px] ${getTabButtonClasses(activeTab, tab.id)}`}
    >
      <span className="hidden sm:inline">{tab.label}</span>
      <span className="inline sm:hidden">{tab.shortLabel}</span>
      {tab.badge && (
        <span
          className={`px-1.5 py-0.5 text-[10px] sm:text-xs rounded-full font-bold ${
            activeTab === tab.id
              ? "bg-white/30"
              : "bg-teal-100 dark:bg-teal-900 text-teal-700 dark:text-teal-300"
          }`}
        >
          {tab.badge}
        </span>
      )}
    </button>
  );
}

function TacticalCalculatorTabNav({ t, activeTab, setActiveTab, capResults }) {
  const tabs = getTacticalCalculatorTabs(t, capResults);
  return (
    <div
      data-calculator-tab-bar
      className="-mx-4 -mt-4 px-6 sm:px-7 md:px-10 pt-6 sm:pt-7 md:pt-8 border-b dark:border-gray-700 bg-white dark:bg-gray-800 flex-shrink-0 sticky -top-4 z-10"
    >
      {/* The dialog body has 16px of padding and a sticky child pins inside
          it, so the bar is pulled over that padding (-mx-4 -mt-4 -top-4) to
          keep scrolled rows from showing above and beside it. Tabs wrap on a
          phone instead of scrolling sideways out of sight. */}
      <nav
        role="tablist"
        aria-label={t("tacticalCalc", "title")}
        onKeyDown={handleTablistKeyDown}
        className="flex flex-wrap gap-1 pb-1"
      >
        {tabs.map((tab) => (
          <TacticalCalculatorTabButton
            key={tab.id}
            tab={tab}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
          />
        ))}
      </nav>
    </div>
  );
}

function TacticalCalculatorContent({
  activeTab,
  capResults,
  state,
  onClearCapResults,
}) {
  return (
    <div
      role="tabpanel"
      id={`calculator-panel-${activeTab}`}
      aria-labelledby={`calculator-tab-${activeTab}`}
      className="p-3 sm:p-4 md:p-6"
    >
      {/* My Ratings Tab - Save and manage your actual VA ratings */}
      {activeTab === "myratings" && <MyRatingsTab {...state} />}

      {/* C&P Simulator Results Tab */}
      {activeTab === "capresults" && capResults.length > 0 && (
        <CapResultsTab {...state} onClearCapResults={onClearCapResults} />
      )}

      {/* Calculator Tab */}
      {activeTab === "calculator" && <CalculatorTab {...state} />}

      {/* Paycheck Tab */}
      {activeTab === "paycheck" && <PaycheckTab {...state} />}

      {/* What-If Tab */}
      {activeTab === "whatif" && <WhatIfTab {...state} />}

      {/* Rates Tab - VA compensation rates in force today */}
      {activeTab === "rates" && <RatesTab {...state} />}
    </div>
  );
}

function TacticalCalculatorFooter({ t, conditions, onClose }) {
  const { language } = useLanguage();
  return (
    <div className="border-t dark:border-gray-700 px-6 py-4 bg-gray-50 dark:bg-gray-900 rounded-b-lg">
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="text-xs text-gray-500 dark:text-gray-400">
          <p>
            📋{" "}
            {t("tacticalCalc", "footerCFR", {
              year: getCurrentYearRates().year,
              date: formatRateDate(
                getCurrentYearRates().effectiveDate,
                language,
              ),
            })}
          </p>
          <p>{t("tacticalCalc", "footerDisclaimer")}</p>
        </div>
        <div className="flex items-center gap-3">
          <BuyMeCoffee
            show={conditions.length > 0}
            trigger="tactical-calculator"
            componentKey="tactical-calculator"
          />
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
          >
            {t("tacticalCalc", "close")}
          </button>
        </div>
      </div>
    </div>
  );
}

function EditConditionNameField({ t, editForm, setEditForm }) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
        {t("tacticalCalc", "conditionName")}
      </label>
      <input
        type="text"
        value={editForm.name}
        onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
        className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
        placeholder={t("tacticalCalc", "conditionPlaceholder")}
      />
    </div>
  );
}

function EditConditionBodyPartField({ t, editForm, setEditForm }) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
        {t("tacticalCalc", "bodyPartSystem")}
      </label>
      <select
        aria-label={t("tacticalCalc", "bodyPartSystem")}
        value={editForm.bodyPart}
        onChange={(e) => setEditForm({ ...editForm, bodyPart: e.target.value })}
        className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
      >
        <option value="">{t("tacticalCalc", "selectBodyPart")}</option>
        <optgroup label={t("tacticalCalc", "extremitiesGroup")}>
          {BODY_PARTS.extremities.map((bp) => (
            <option key={bp.value} value={bp.value}>
              {bp.label}
            </option>
          ))}
        </optgroup>
        <optgroup label={t("tacticalCalc", "otherSystems")}>
          {BODY_PARTS.other.map((bp) => (
            <option key={bp.value} value={bp.value}>
              {bp.label}
            </option>
          ))}
        </optgroup>
      </select>
    </div>
  );
}

function EditConditionRatingField({ t, editForm, setEditForm }) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
        {t("tacticalCalc", "ratingPercentage")}
      </label>
      <select
        aria-label={t("tacticalCalc", "ratingPercentage")}
        value={editForm.rating}
        onChange={(e) =>
          setEditForm({
            ...editForm,
            rating: Number.parseInt(e.target.value),
          })
        }
        className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
      >
        {ratingOptions.map((opt) => (
          <option key={opt} value={opt}>
            {opt}%
          </option>
        ))}
      </select>
    </div>
  );
}

function EditConditionSideField({ t, editForm, setEditForm, allBodyParts }) {
  const canBeBilateral = allBodyParts.find(
    (bp) => bp.value === editForm.bodyPart,
  )?.canBeBilateral;
  if (!editForm.bodyPart || !canBeBilateral) return null;
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
        {t("tacticalCalc", "sideBilateral")}
      </label>
      <select
        aria-label={t("tacticalCalc", "sideBilateral")}
        value={editForm.side}
        onChange={(e) => setEditForm({ ...editForm, side: e.target.value })}
        className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
      >
        <option value="none">{t("tacticalCalc", "notBilateral")}</option>
        <option value="left">{t("tacticalCalc", "left")}</option>
        <option value="right">{t("tacticalCalc", "right")}</option>
        <option value="bilateral">{t("tacticalCalc", "bothSides")}</option>
      </select>
      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
        💡 {t("tacticalCalc", "bilateralHint")}
      </p>
    </div>
  );
}

function EditConditionBilateralExplanation({
  t,
  editForm,
  editingCondition,
  conditions,
  allBodyParts,
}) {
  const sided = allBodyParts.find(
    (bp) => bp.value === editForm.bodyPart,
  )?.canBeBilateral;
  if (!sided || editForm.side === "none") return null;
  const asEdited = conditions.map((c) =>
    c.id === editingCondition.id ? { ...c, ...editForm } : c,
  );
  if (!bilateralGroupIds(asEdited).has(editingCondition.id)) {
    return (
      <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-3 border border-gray-200 dark:border-gray-700 text-sm text-gray-700 dark:text-gray-300">
        {t("tacticalCalc", "bilateralNotApplied")}
      </div>
    );
  }
  return (
    <div className="bg-purple-50 dark:bg-purple-900/30 rounded-lg p-3 border border-purple-200 dark:border-purple-700">
      <div className="flex gap-2">
        <span className="text-lg">🔄</span>
        <div className="text-sm text-purple-700 dark:text-purple-300">
          <p className="font-semibold">
            {t("tacticalCalc", "bilateralWillApply")}
          </p>
          <p className="text-xs mt-1">
            {t("tacticalCalc", "bilateralExplanation")}
          </p>
        </div>
      </div>
    </div>
  );
}

function TacticalCalculatorMainModal({
  state,
  onClose,
  onReportBug,
  onClearCapResults,
}) {
  const {
    t,
    calculatorContentRef,
    conditions,
    capResults,
    activeTab,
    setActiveTab,
  } = state;
  return (
    <ResponsiveModal
      isOpen
      onClose={onClose}
      size="2xl"
      labelledBy="calculator-title"
      header={
        <TacticalCalculatorHeader
          t={t}
          calculatorContentRef={calculatorContentRef}
          onReportBug={onReportBug}
          onClose={onClose}
        />
      }
    >
      <div ref={calculatorContentRef} className="min-w-0">
        {/* Tab Navigation - Sticky */}
        <TacticalCalculatorTabNav
          t={t}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          capResults={capResults}
        />

        {/* Content */}
        <TacticalCalculatorContent
          activeTab={activeTab}
          capResults={capResults}
          state={state}
          onClearCapResults={onClearCapResults}
        />

        {/* Footer */}
        <TacticalCalculatorFooter
          t={t}
          conditions={conditions}
          onClose={onClose}
        />
      </div>
    </ResponsiveModal>
  );
}

function VAGovRatingPasterModal({
  showVAGovPaster,
  handlePastedRatings,
  setShowVAGovPaster,
}) {
  if (!showVAGovPaster) return null;
  return (
    <VAGovRatingPaster
      onRatingsParsed={handlePastedRatings}
      onClose={() => setShowVAGovPaster(false)}
      showExample={true}
    />
  );
}

function EditConditionModal({
  t,
  conditions,
  editingCondition,
  editForm,
  setEditForm,
  allBodyParts,
  handleCancelEdit,
  handleSaveEdit,
}) {
  if (!editingCondition) return null;
  return (
    <ResponsiveModal
      isOpen
      onClose={handleCancelEdit}
      size="md"
      zIndex={70}
      labelledBy="edit-condition-title"
      header={
        <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-6 py-4">
          <h3 id="edit-condition-title" className="text-xl font-bold">
            {t("tacticalCalc", "editCondition")}
          </h3>
          <p className="text-blue-100 text-sm mt-1">
            Update rating and bilateral status
          </p>
        </div>
      }
      footer={
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={handleCancelEdit}
            className="px-4 py-2 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
          >
            {t("tacticalCalc", "cancel")}
          </button>
          <button
            type="button"
            onClick={handleSaveEdit}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            {t("tacticalCalc", "saveChanges")}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <EditConditionNameField
          t={t}
          editForm={editForm}
          setEditForm={setEditForm}
        />

        <EditConditionBodyPartField
          t={t}
          editForm={editForm}
          setEditForm={setEditForm}
        />

        <EditConditionRatingField
          t={t}
          editForm={editForm}
          setEditForm={setEditForm}
        />

        <EditConditionSideField
          t={t}
          editForm={editForm}
          setEditForm={setEditForm}
          allBodyParts={allBodyParts}
        />

        <EditConditionBilateralExplanation
          t={t}
          editForm={editForm}
          editingCondition={editingCondition}
          conditions={conditions}
          allBodyParts={allBodyParts}
        />
      </div>
    </ResponsiveModal>
  );
}

const TacticalCalculator = ({
  onClose,
  onReportBug,
  initialConditions = [],
  capSimulatorResults = [],
  onClearCapResults,
}) => {
  const state = useTacticalCalculatorState({
    initialConditions,
    capSimulatorResults,
  });
  const {
    t,
    conditions,
    showVAGovPaster,
    setShowVAGovPaster,
    editingCondition,
    editForm,
    setEditForm,
    allBodyParts,
    handleSaveEdit,
    handleCancelEdit,
    handlePastedRatings,
  } = state;

  return (
    <>
      <TacticalCalculatorMainModal
        state={state}
        onClose={onClose}
        onReportBug={onReportBug}
        onClearCapResults={onClearCapResults}
      />

      {/* VA.gov Rating Paster Modal */}
      <VAGovRatingPasterModal
        showVAGovPaster={showVAGovPaster}
        handlePastedRatings={handlePastedRatings}
        setShowVAGovPaster={setShowVAGovPaster}
      />

      {/* Edit Condition Modal */}
      <EditConditionModal
        t={t}
        conditions={conditions}
        editingCondition={editingCondition}
        editForm={editForm}
        setEditForm={setEditForm}
        allBodyParts={allBodyParts}
        handleCancelEdit={handleCancelEdit}
        handleSaveEdit={handleSaveEdit}
      />
    </>
  );
};

// Export a function that other components can use to add conditions
export const addToCalculator = (condition, rating, side = "none") => {
  // This will be handled via context or state management
  // For now, we'll dispatch a custom event
  const event = new CustomEvent("addToCalculator", {
    detail: { condition, rating, side },
  });
  window.dispatchEvent(event);
};

export default TacticalCalculator;
