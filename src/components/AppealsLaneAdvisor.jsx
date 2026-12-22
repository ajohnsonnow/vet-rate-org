/**
 * Vet-Rate.org - Appeals Lane Advisor
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Helps veterans choose the right appeals lane based on their situation.
 * It shows no processing-time, success-rate or backlog figures: none is held
 * with an official source and an as-of date (see appealsFiguresHaveSources.test.jsx).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  APPEALS_LANE_DATA,
  EFFECTIVE_DATE_RULES,
} from "../data/bvaSuccessData";
import ResponsiveModal from "./common/ResponsiveModal";
import { getMyRatings } from "../utils/veteranProfile";
import { getSavedClaims } from "../utils/claimsStorage";
import { normalizeConditionName } from "../utils/conditionName";
import { loadVKB } from "../utils/veteranKnowledgeBase";

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

// Every condition name the veteran already has on file (My Ratings + saved
// claims), deduped the same way NexusBuilder/Pathfinder do - used only as
// grounding context in the fallback banner below, never to answer a
// case-fact question on its own (we have no denial/outcome data for these).
function getTrackedConditionNames() {
  const seen = new Set();
  const names = [];
  getMyRatings().forEach((r) => {
    const key = normalizeConditionName(r.name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    names.push(r.name);
  });
  getSavedClaims().forEach((c) => {
    const key = normalizeConditionName(c.conditionName);
    if (!key || seen.has(key)) return;
    seen.add(key);
    names.push(c.conditionName);
  });
  return names;
}

// Most recent dated denial in the VKB's parsed decision history, or null.
// Each denied claim entry carries exactly one condition name (see
// _recordDenials, veteranKnowledgeBase.js) - undated entries are skipped
// since there's nothing to compute "time since denial" from.
function findLatestDenial(vkb) {
  const claims = Array.isArray(vkb?.vaClaimsHistory?.claims)
    ? vkb.vaClaimsHistory.claims
    : [];
  // Letters store dates as prose ("August 22, 2023"), so compare parsed
  // times, not strings.
  const dated = claims.filter(
    (c) => c.status === "denied" && Number.isFinite(Date.parse(c.decisionDate)),
  );
  if (dated.length === 0) return null;
  return dated.reduce((latest, c) =>
    Date.parse(c.decisionDate) > Date.parse(latest.decisionDate) ? c : latest,
  );
}

// Date.parse reads "2023-08-22" as UTC midnight, which is the previous day
// anywhere west of UTC, so a date-only value is formatted in UTC.
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const formatDenialDate = (value) =>
  new Date(Date.parse(value)).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: ISO_DAY.test(value) ? "UTC" : undefined,
  });

function computeTimeSinceDenial(decisionDate) {
  const deniedAt = new Date(decisionDate).getTime();
  if (Number.isNaN(deniedAt)) return null;
  return Date.now() - deniedAt < ONE_YEAR_MS ? "under1year" : "over1year";
}

// Seeds `answers.timeSinceDenial` from the veteran's actual latest denial on
// file (if the VKB has one), so question 3 opens pre-answered instead of
// asking them to redo the under/over-a-year math themselves. Runs once per
// mount; never overwrites an already-set answer.
function useAppealsLaneRecordsPrefill(setAnswers) {
  const [latestDenial, setLatestDenial] = useState(null);
  const [prefilled, setPrefilled] = useState(false);
  const [trackedConditions] = useState(getTrackedConditionNames);
  const ranRef = useRef(false);

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;
    loadVKB().then((vkb) => {
      const denial = findLatestDenial(vkb);
      if (!denial) return;
      const defaultAnswer = computeTimeSinceDenial(denial.decisionDate);
      if (!defaultAnswer) return;
      setLatestDenial(denial);
      setPrefilled(true);
      setAnswers((prev) =>
        prev.timeSinceDenial === null
          ? { ...prev, timeSinceDenial: defaultAnswer }
          : prev,
      );
    });
  }, [setAnswers]);

  return { latestDenial, prefilled, trackedConditions };
}

function RecordsPrefillBanner({ latestDenial, prefilled, trackedConditions }) {
  if (latestDenial && prefilled) {
    return (
      <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 rounded-lg p-3 text-sm text-blue-800 dark:text-blue-200">
        📋 We filled this in from your records — your{" "}
        {latestDenial.conditions?.join(", ") || "condition"} denial on{" "}
        {formatDenialDate(latestDenial.decisionDate)} — change anything
        that&apos;s wrong.
      </div>
    );
  }

  if (trackedConditions.length > 0) {
    return (
      <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 rounded-lg p-3 text-sm text-blue-800 dark:text-blue-200">
        📋 We found {trackedConditions.join(", ")} in your saved records — pick
        the answers below that match what happened.
      </div>
    );
  }

  return null;
}

// Visual styling per recommended lane. Any lane not listed (e.g.
// "gatherEvidence") falls back to DEFAULT_LANE_STYLE.
const LANE_STYLES = {
  supplementalClaim: {
    border: "border-green-500 bg-green-50 dark:bg-green-900/30",
    icon: "🚀",
  },
  higherLevelReview: {
    border: "border-yellow-500 bg-yellow-50 dark:bg-yellow-900/30",
    icon: "⚖️",
  },
  boardAppeal: {
    border: "border-purple-500 bg-purple-50 dark:bg-purple-900/30",
    icon: "🏛️",
  },
};
const DEFAULT_LANE_STYLE = {
  border: "border-amber-500 bg-amber-50 dark:bg-amber-900/30",
  icon: "📋",
};

const ONE_YEAR_LIMIT =
  "A Higher-Level Review and a Board appeal are only available within 1 year of the decision notice.";

const LATE_EFFECTIVE_DATE =
  "⚠️ Over 1 year since the decision - the effective date will usually be no earlier than the date VA receives your Supplemental Claim, so you will usually lose back pay for the gap";

// The recommendation waits for every question on the veteran's path,
// including how long ago the decision was, because the lanes open to them
// depend on it: a Higher-Level Review and a Board appeal must be requested
// within 1 year of the decision notice (38 CFR 3.2500(a)).
function pathIsAnswered(answers) {
  const { hasNewEvidence, evidenceType, raterMadeError, timeSinceDenial } =
    answers;
  if (hasNewEvidence === null || timeSinceDenial === null) return false;
  if (hasNewEvidence === "yes") return evidenceType !== null;
  return raterMadeError !== null;
}

function supplementalWithNewEvidence({ timeSinceDenial, evidenceType }) {
  return {
    lane: "supplementalClaim",
    confidence: "HIGH",
    reasoning: [
      "You have NEW evidence - a Supplemental Claim is the lane built for it",
      "The evidence must be new (not already in the record VA considered) and it has to tend to prove or disprove something at issue in your claim (including a new theory for why you qualify)",
      timeSinceDenial === "under1year"
        ? "✓ Filing within 1 year of the decision keeps your original claim date as the starting point for your effective date"
        : LATE_EFFECTIVE_DATE,
    ],
    action: "File Supplemental Claim with your new evidence ASAP",
    warning:
      evidenceType === "noNexus"
        ? "Consider getting a nexus letter - new records alone show current status but don't prove service connection"
        : null,
  };
}

function supplementalAfterOneYear() {
  return {
    lane: "supplementalClaim",
    confidence: "MODERATE",
    reasoning: [
      ONE_YEAR_LIMIT,
      "It has been over 1 year, so a Higher-Level Review and a Board appeal are no longer open to you for this decision",
      "A Supplemental Claim with new and relevant evidence is the option that remains, and you can file one at any time",
      LATE_EFFECTIVE_DATE,
    ],
    action:
      "Gather new and relevant evidence (a private nexus letter, buddy statements, new medical records), then file a Supplemental Claim",
    warning:
      "After a decision, an Intent to File won't hold your date, and the date is already late. Gather the evidence promptly.",
  };
}

function higherLevelReviewRecommendation({ raterMadeError }) {
  return {
    lane: "higherLevelReview",
    confidence: "MODERATE",
    reasoning: [
      "You must ask for a Higher-Level Review within 1 year of the decision notice.",
      "A Higher-Level Review is a fresh (de novo) look at your claim by an experienced reviewer who didn't take part in the earlier decision",
      "It can change the decision for a mistake or for a difference of opinion about what the evidence in your file shows",
      "The reviewer won't consider new evidence - to have new evidence considered, file a Supplemental Claim instead",
      "If the reviewer finds VA missed a duty-to-assist step before the decision and can't grant the full benefit, the claim goes back to fix it and gets a new decision",
    ],
    action:
      raterMadeError === "yes"
        ? "File a Higher-Level Review pointing out the specific error"
        : "File a Higher-Level Review explaining why you think the decision was wrong",
    warning:
      "If you have new evidence, file a Supplemental Claim instead: a Higher-Level Review won't consider it.",
  };
}

function gatherEvidenceRecommendation() {
  return {
    lane: "gatherEvidence",
    confidence: "HIGH",
    reasoning: [
      "Without new evidence, a Supplemental Claim has nothing new to review",
      "Evidence already in the record VA considered isn't \"new\", so resubmitting it doesn't meet the Supplemental Claim requirement",
      "Focus on getting: private nexus letter, buddy statements, new medical records",
      "If you decide the decision was wrong, you can ask for a Higher-Level Review, but only within 1 year of the decision notice",
    ],
    action:
      "Gather new evidence first, then file a Supplemental Claim, or ask for a Higher-Level Review within 1 year of the decision notice if you decide the decision was wrong",
    warning:
      "After a decision, an Intent to File won't hold your date; filing a review within 1 year does. Gather evidence first, but don't let that year run out.",
  };
}

function boardAppealRecommendation() {
  return {
    lane: "boardAppeal",
    confidence: "MODERATE",
    reasoning: [
      "You must file a Board appeal within 1 year of the decision notice.",
      "Complex cases or multiple prior denials may benefit from BVA review",
      "A Veterans Law Judge decides the appeal instead of a regional office rater",
      "The Board can send a case back (a remand), which adds more steps",
    ],
    action:
      "Consider a Board Appeal after checking the Board's current wait times for each docket",
    warning:
      "Wait times change, so check the current figures before you choose. Use this lane when other options are used up or when you have legal issues that need a judge.",
  };
}

function computeRecommendation(answers) {
  if (!pathIsAnswered(answers)) return null;

  const { hasNewEvidence, raterMadeError, timeSinceDenial } = answers;
  const withinYear = timeSinceDenial === "under1year";

  if (hasNewEvidence === "yes") return supplementalWithNewEvidence(answers);
  if (!withinYear) return supplementalAfterOneYear();
  if (raterMadeError === "unsure") return gatherEvidenceRecommendation();
  if (answers.complexity === "high" || answers.priorAppeals >= 2) {
    return boardAppealRecommendation();
  }
  return higherLevelReviewRecommendation(answers);
}

function AppealsLaneHeader({ onClose }) {
  return (
    <div className="flex items-center justify-between bg-gradient-to-r from-blue-600 to-cyan-600 p-4 text-white">
      <div>
        <h2
          id="appeals-lane-title"
          className="text-xl font-bold flex items-center gap-2"
        >
          🛤️ Appeals Lane Advisor
        </h2>
        <p className="text-blue-100 text-sm">
          Choose the right path for your situation
        </p>
      </div>
      {/* N13: no mr-20 phone offset - Quick Exit repositions itself to
          top-left below `sm` (QuickExitButton.jsx), and ResponsiveModal's
          shared `!mt-20` gutter clears it vertically, so the close × stays
          flush top-right at every width instead of shifting left. */}
      <button
        onClick={onClose}
        aria-label="Close"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-2xl text-white hover:text-blue-200"
      >
        ×
      </button>
    </div>
  );
}

function CurrentTimesNote() {
  return (
    <div className="bg-gray-50 dark:bg-gray-700/50 border border-gray-200 dark:border-gray-600 rounded-lg p-4 text-sm text-gray-700 dark:text-gray-300">
      Processing times and success rates change from month to month, so this
      tool does not quote them. Ask VA, the Board of Veterans&apos; Appeals, or
      your accredited representative for the current figures before you pick a
      lane.
    </div>
  );
}

function NewEvidenceQuestion({ value, onAnswer }) {
  return (
    <div className="bg-gray-50 dark:bg-gray-700/50 rounded-lg p-4">
      <h3 className="font-semibold text-gray-900 dark:text-white mb-3">
        1. Do you have NEW evidence that wasn&apos;t in your original claim?
      </h3>
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
        NEW means it was not already in the record VA considered, such as a
        nexus letter, medical records, or a buddy statement you have not
        submitted before. It also has to be relevant: it tends to prove or
        disprove something at issue in your claim (including a new theory for
        why you qualify).
      </p>
      <div className="flex gap-3" role="group" aria-label="New evidence">
        <button
          onClick={() => onAnswer("yes")}
          aria-pressed={value === "yes"}
          className={`px-4 py-2 rounded-lg font-medium transition-colors ${
            value === "yes"
              ? "bg-green-600 text-white"
              : "bg-gray-200 dark:bg-gray-600 hover:bg-green-100 dark:hover:bg-green-800"
          }`}
        >
          ✓ Yes, I have new evidence
        </button>
        <button
          onClick={() => onAnswer("no")}
          aria-pressed={value === "no"}
          className={`px-4 py-2 rounded-lg font-medium transition-colors ${
            value === "no"
              ? "bg-red-600 text-white"
              : "bg-gray-200 dark:bg-gray-600 hover:bg-red-100 dark:hover:bg-red-800"
          }`}
        >
          ✗ No new evidence yet
        </button>
      </div>
    </div>
  );
}

function EvidenceTypeQuestion({ value, onSelect }) {
  return (
    <div className="bg-gray-50 dark:bg-gray-700/50 rounded-lg p-4">
      <h3 className="font-semibold text-gray-900 dark:text-white mb-3">
        2. What type of new evidence do you have?
      </h3>
      <div
        className="grid grid-cols-1 md:grid-cols-2 gap-2"
        role="group"
        aria-label="Type of new evidence"
      >
        {[
          {
            id: "nexus",
            label: "Private nexus letter/IMO",
            icon: "📋",
          },
          { id: "records", label: "New medical records", icon: "🏥" },
          { id: "buddy", label: "Buddy statements", icon: "👥" },
          {
            id: "noNexus",
            label: "Records but no nexus letter",
            icon: "📄",
          },
        ].map((opt) => (
          <button
            key={opt.id}
            onClick={() => onSelect(opt.id)}
            aria-pressed={value === opt.id}
            className={`p-3 rounded-lg text-left transition-colors ${
              value === opt.id
                ? "bg-blue-600 text-white"
                : "bg-white dark:bg-gray-600 border border-gray-200 dark:border-gray-500 hover:border-blue-400"
            }`}
          >
            <span className="mr-2">{opt.icon}</span>
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function RaterErrorQuestion({ value, onAnswer }) {
  return (
    <div className="bg-gray-50 dark:bg-gray-700/50 rounded-lg p-4">
      <h3 className="font-semibold text-gray-900 dark:text-white mb-3">
        2. Do you think VA&apos;s decision was wrong?
      </h3>
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
        A mistake: ignored evidence IN your file, misread medical evidence, math
        error, a missed duty-to-assist step. Or a difference of opinion about
        what the evidence in your file shows.
      </p>
      <div
        className="flex flex-wrap gap-3"
        role="group"
        aria-label="Decision wrong"
      >
        <button
          onClick={() => onAnswer("yes")}
          aria-pressed={value === "yes"}
          className={`px-4 py-2 rounded-lg font-medium transition-colors ${
            value === "yes"
              ? "bg-yellow-600 text-white"
              : "bg-gray-200 dark:bg-gray-600 hover:bg-yellow-100"
          }`}
        >
          Yes, clear error
        </button>
        <button
          onClick={() => onAnswer("no")}
          aria-pressed={value === "no"}
          className={`px-4 py-2 rounded-lg font-medium transition-colors ${
            value === "no"
              ? "bg-blue-600 text-white"
              : "bg-gray-200 dark:bg-gray-600 hover:bg-blue-100"
          }`}
        >
          Yes, I just disagree
        </button>
        <button
          onClick={() => onAnswer("unsure")}
          aria-pressed={value === "unsure"}
          className={`px-4 py-2 rounded-lg font-medium transition-colors ${
            value === "unsure"
              ? "bg-gray-600 text-white"
              : "bg-gray-200 dark:bg-gray-600 hover:bg-gray-300"
          }`}
        >
          Not sure it was wrong
        </button>
      </div>
    </div>
  );
}

function TimeSinceDenialQuestion({ value, onAnswer }) {
  return (
    <div className="bg-gray-50 dark:bg-gray-700/50 rounded-lg p-4">
      <h3 className="font-semibold text-gray-900 dark:text-white mb-3">
        3. How long since your denial?
      </h3>
      <div className="flex gap-3" role="group" aria-label="Time since denial">
        <button
          onClick={() => onAnswer("under1year")}
          aria-pressed={value === "under1year"}
          className={`px-4 py-2 rounded-lg font-medium transition-colors ${
            value === "under1year"
              ? "bg-blue-700 text-white"
              : "bg-gray-200 dark:bg-gray-600 hover:bg-blue-100 dark:hover:bg-blue-900"
          }`}
        >
          Under 1 year
        </button>
        <button
          onClick={() => onAnswer("over1year")}
          aria-pressed={value === "over1year"}
          className={`px-4 py-2 rounded-lg font-medium transition-colors ${
            value === "over1year"
              ? "bg-blue-700 text-white"
              : "bg-gray-200 dark:bg-gray-600 hover:bg-blue-100 dark:hover:bg-blue-900"
          }`}
        >
          Over 1 year
        </button>
      </div>
    </div>
  );
}

function RecommendationHeader({ recommendation, laneData, laneStyle }) {
  return (
    <div className="flex items-center gap-3 mb-3">
      <span className="text-3xl">{laneStyle.icon}</span>
      <div>
        <div className="text-xl font-bold text-gray-900 dark:text-white">
          {laneData?.label || "Gather Evidence First"}
        </div>
        <div
          className={`text-sm font-medium ${
            recommendation.confidence === "HIGH"
              ? "text-green-600"
              : "text-yellow-600"
          }`}
        >
          {recommendation.confidence} confidence recommendation
        </div>
      </div>
    </div>
  );
}

function RecommendationReasoning({ reasoning }) {
  return (
    <div className="space-y-2 mb-4">
      {reasoning.map((reason) => (
        <div
          key={reason}
          className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300"
        >
          <span className="text-gray-400">→</span>
          {reason}
        </div>
      ))}
    </div>
  );
}

function RecommendationCard({ recommendation, laneData }) {
  const laneStyle = LANE_STYLES[recommendation.lane] || DEFAULT_LANE_STYLE;

  return (
    <div className={`p-5 rounded-xl border-2 ${laneStyle.border}`}>
      <RecommendationHeader
        recommendation={recommendation}
        laneData={laneData}
        laneStyle={laneStyle}
      />

      <RecommendationReasoning reasoning={recommendation.reasoning} />

      <div className="bg-white dark:bg-gray-800 rounded-lg p-3 mb-3">
        <div className="text-sm font-bold text-gray-900 dark:text-white mb-1">
          📍 Your Action:
        </div>
        <div className="text-sm text-gray-700 dark:text-gray-300">
          {recommendation.action}
        </div>
      </div>

      {recommendation.warning && (
        <div className="bg-amber-100 dark:bg-amber-900/50 rounded-lg p-3 text-sm text-amber-800 dark:text-amber-200">
          ⚠️ {recommendation.warning}
        </div>
      )}
    </div>
  );
}

function LaneComparisonRow({ laneKey, lane }) {
  return (
    <div
      key={laneKey}
      className="bg-gray-50 dark:bg-gray-700/50 rounded-lg p-4"
    >
      <div className="flex justify-between items-start mb-2">
        <div className="font-semibold text-gray-900 dark:text-white">
          {lane.label}
        </div>
      </div>
      <div className="text-sm text-gray-600 dark:text-gray-400 mb-2">
        {lane.requirement}
      </div>
      <div className="text-xs text-gray-600 dark:text-gray-400">
        <span className="text-gray-500">Best for: </span>
        {lane.bestFor}
      </div>
      {lane.effectiveDateRule && (
        <div className="text-xs text-gray-600 dark:text-gray-400 mt-2">
          ⏱ {lane.effectiveDateRule}
        </div>
      )}
      <div className="text-xs text-blue-600 dark:text-blue-400 mt-2">
        💡 {lane.tip}
      </div>
    </div>
  );
}

function LaneComparisonSection({ showTimelines, onToggle }) {
  return (
    <div>
      <button
        onClick={onToggle}
        className="text-blue-600 dark:text-blue-400 hover:underline text-sm font-medium"
      >
        {showTimelines ? "▼ Hide" : "▶ Show"} All Appeals Lanes Comparison
      </button>

      {showTimelines && (
        <div className="mt-4 space-y-3">
          {Object.entries(APPEALS_LANE_DATA).map(([key, lane]) => (
            <LaneComparisonRow key={key} laneKey={key} lane={lane} />
          ))}
        </div>
      )}
    </div>
  );
}

function WithinYearExample() {
  return (
    <div className="bg-green-50 dark:bg-green-900/30 rounded-lg p-4">
      <h5 className="font-semibold text-green-700 dark:text-green-300 mb-2">
        ✓ File Within 1 Year
      </h5>
      <div className="text-sm text-green-600 dark:text-green-400 space-y-1">
        <div>
          Original: {EFFECTIVE_DATE_RULES.withinOneYear.example.originalFiled}
        </div>
        <div>Denied: {EFFECTIVE_DATE_RULES.withinOneYear.example.denied}</div>
        <div>
          Supplemental:{" "}
          {EFFECTIVE_DATE_RULES.withinOneYear.example.supplementalFiled}
        </div>
        <div className="font-bold">
          Effective Date:{" "}
          {EFFECTIVE_DATE_RULES.withinOneYear.example.effectiveDate}
        </div>
      </div>
    </div>
  );
}

function AfterYearExample() {
  return (
    <div className="bg-red-50 dark:bg-red-900/30 rounded-lg p-4">
      <h5 className="font-semibold text-red-700 dark:text-red-300 mb-2">
        ✗ File After 1 Year
      </h5>
      <div className="text-sm text-red-600 dark:text-red-400 space-y-1">
        <div>
          Original: {EFFECTIVE_DATE_RULES.afterOneYear.example.originalFiled}
        </div>
        <div>Denied: {EFFECTIVE_DATE_RULES.afterOneYear.example.denied}</div>
        <div>
          Supplemental:{" "}
          {EFFECTIVE_DATE_RULES.afterOneYear.example.supplementalFiled}
        </div>
        <div className="font-bold">
          Effective Date:{" "}
          {EFFECTIVE_DATE_RULES.afterOneYear.example.effectiveDate}
        </div>
      </div>
    </div>
  );
}

function EffectiveDateSection({ showEffectiveDate, onToggle }) {
  return (
    <div>
      <button
        onClick={onToggle}
        className="text-blue-600 dark:text-blue-400 hover:underline text-sm font-medium"
      >
        {showEffectiveDate ? "▼ Hide" : "▶ Show"} Critical: Effective Date Rules
      </button>

      {showEffectiveDate && (
        <div className="mt-4 grid md:grid-cols-2 gap-4">
          <WithinYearExample />
          <AfterYearExample />
        </div>
      )}
    </div>
  );
}

function QuestionFlow({ answers, setAnswers }) {
  return (
    <div className="space-y-4">
      <NewEvidenceQuestion
        value={answers.hasNewEvidence}
        onAnswer={(v) => setAnswers((prev) => ({ ...prev, hasNewEvidence: v }))}
      />

      {answers.hasNewEvidence === "yes" && (
        <EvidenceTypeQuestion
          value={answers.evidenceType}
          onSelect={(id) =>
            setAnswers((prev) => ({ ...prev, evidenceType: id }))
          }
        />
      )}

      {answers.hasNewEvidence === "no" && (
        <RaterErrorQuestion
          value={answers.raterMadeError}
          onAnswer={(v) =>
            setAnswers((prev) => ({ ...prev, raterMadeError: v }))
          }
        />
      )}

      {answers.hasNewEvidence !== null && (
        <TimeSinceDenialQuestion
          value={answers.timeSinceDenial}
          onAnswer={(v) =>
            setAnswers((prev) => ({ ...prev, timeSinceDenial: v }))
          }
        />
      )}
    </div>
  );
}

const AppealsLaneAdvisor = ({ onClose }) => {
  const [answers, setAnswers] = useState({
    hasNewEvidence: null,
    evidenceType: null,
    raterMadeError: null,
    errorType: null,
    timeSinceDenial: null,
    priorAppeals: null,
    complexity: null,
  });
  const [showTimelines, setShowTimelines] = useState(false);
  const [showEffectiveDate, setShowEffectiveDate] = useState(false);
  const recordsPrefill = useAppealsLaneRecordsPrefill(setAnswers);

  const recommendation = useMemo(
    () => computeRecommendation(answers),
    [answers],
  );

  const laneData = recommendation
    ? APPEALS_LANE_DATA[recommendation.lane]
    : null;

  return (
    <ResponsiveModal
      isOpen
      onClose={onClose}
      size="xl"
      labelledBy="appeals-lane-title"
      header={<AppealsLaneHeader onClose={onClose} />}
    >
      <div className="space-y-6">
        <CurrentTimesNote />

        <RecordsPrefillBanner {...recordsPrefill} />

        {/* Question Flow */}
        <QuestionFlow answers={answers} setAnswers={setAnswers} />

        {/* Recommendation */}
        {recommendation && (
          <RecommendationCard
            recommendation={recommendation}
            laneData={laneData}
          />
        )}

        {/* Lane Comparison */}
        <LaneComparisonSection
          showTimelines={showTimelines}
          onToggle={() => setShowTimelines(!showTimelines)}
        />

        {/* Effective Date Warning */}
        <EffectiveDateSection
          showEffectiveDate={showEffectiveDate}
          onToggle={() => setShowEffectiveDate(!showEffectiveDate)}
        />
      </div>
    </ResponsiveModal>
  );
};

export default AppealsLaneAdvisor;
