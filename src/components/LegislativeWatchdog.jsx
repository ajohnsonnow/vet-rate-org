import { useState, useEffect, useCallback } from "react";
import ReportBugLink from "./ReportBugLink";
import BuyMeCoffee from "./BuyMeCoffee";
import ResponsiveModal from "./common/ResponsiveModal";
import HeaderCloseSlot from "./common/HeaderCloseSlot";
import { isAIAvailable } from "../utils/aiStatementHelper";
import { generateAI } from "../utils/unifiedAIService";
import { AI_DATA_CLASS } from "../utils/aiDataClassPolicy";
import { AIStatusBadge } from "./AIModeSelector";
import { LLMRecommendationBadge } from "./LLMRecommendation";
import useCloseLabel from "../hooks/useCloseLabel";

/**
 * LegislativeWatchdog Component - "The Rule Change Radar"
 *
 * WHY: Veterans are terrified of the rules changing. The proposed changes to
 * Tinnitus and Sleep Apnea ratings created mass panic. Veterans need to know
 * BEFORE changes happen so they can file claims.
 *
 * WHAT IT DOES:
 * - Fetches recent Federal Register entries related to 38 CFR (VA regulations)
 * - Highlights proposed rule changes that could affect disability ratings
 * - Provides alerts for conditions that may be affected
 * - Shows public comment periods (so veterans can voice opinions)
 *
 * DATA SOURCES (in fallback order):
 * - Weekly static snapshot public/data/legislative-alerts.json, written by
 *   scripts/watchdog/fetch-federal-register.mjs via dkb-freshness.yml
 * - Federal Register API live (public, free, no key) when the snapshot is
 *   missing or older than 14 days
 *
 * Every card comes from a Federal Register record. Whether a comment period
 * is open is worked out from its deadline and today's date, not read from the
 * stored status.
 */

// Federal Register API endpoint
const FEDERAL_REGISTER_API =
  "https://www.federalregister.gov/api/v1/documents.json";

// Weekly snapshot written by scripts/watchdog/fetch-federal-register.mjs
// (.github/workflows/dkb-freshness.yml). Read first; the live API is the
// fallback when the file is missing or older than 14 days.
const STATIC_ALERTS_URL = "/data/legislative-alerts.json";
const STATIC_ALERTS_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

// Keywords to watch for in VA-related documents.
// Keep in sync with WATCH_KEYWORDS in scripts/watchdog/fetch-federal-register.mjs.
const WATCH_KEYWORDS = [
  "Schedule for Rating Disabilities",
  "VASRD",
  "38 CFR Part 4",
  "disability rating",
  "compensation",
  "service-connected",
  "presumptive",
  "tinnitus",
  "sleep apnea",
  "mental disorders",
  "musculoskeletal",
  "neurological",
  "brain injury",
  "TBI",
  "neuropathy",
  "paralysis",
  "4.124a",
  "PACT Act",
  "toxic exposure",
];

// Rules VA has rescinded. The weekly snapshot is rebuilt from the Federal
// Register's own list, which still carries the original notice, so this is
// applied when the alerts are read, whatever the file says.
const RESCINDED_RULES = {
  "2026-03068": {
    summary:
      "VA changed 38 CFR 4.10 (the effect of medication when a condition is rated) in a rule published February 17, 2026. VA rescinded that rule effective February 27, 2026 and restored the earlier text of 4.10. The February 17 change is not in force.",
    link: "https://www.govinfo.gov/content/pkg/FR-2026-02-27/html/2026-03940.htm",
  },
};

// Status badge colors
const STATUS_COLORS = {
  active:
    "bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300",
  proposed_rule:
    "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/50 dark:text-yellow-300",
  comment_period:
    "bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300",
  under_review:
    "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300",
  final_rule:
    "bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300",
  comment_closed:
    "bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200",
  comment_deadline_unknown:
    "bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200",
  rescinded: "bg-gray-200 text-gray-800 dark:bg-gray-600 dark:text-gray-100",
};

const URGENCY_COLORS = {
  high: "border-red-500 bg-red-50 dark:bg-red-900/20",
  medium: "border-yellow-500 bg-yellow-50 dark:bg-yellow-900/20",
  low: "border-gray-300 bg-gray-50 dark:bg-gray-900/20",
};

// Map Federal Register document types to our categories
function mapDocumentType(type) {
  const mapping = {
    "Proposed Rule": "proposed_rule",
    Rule: "final_rule",
    Notice: "active",
    "Presidential Document": "active",
  };
  return mapping[type] || "active";
}

// Determine urgency based on document content
function determineUrgency(doc) {
  const text = `${doc.title} ${doc.abstract || ""}`.toLowerCase();
  const highUrgencyKeywords = [
    "final rule",
    "immediate",
    "effective immediately",
    "tinnitus",
    "sleep apnea",
  ];
  const mediumUrgencyKeywords = ["proposed", "comment", "review"];

  if (highUrgencyKeywords.some((k) => text.includes(k))) return "high";
  if (mediumUrgencyKeywords.some((k) => text.includes(k))) return "medium";
  return "low";
}

// Deadlines and publication dates are calendar days. Parsing "2027-01-19"
// with new Date() reads it as UTC and shows the previous day west of UTC.
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function localDateString(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

// A day such as 2027-02-30 matches the pattern but is not on the calendar, and
// new Date() would quietly turn it into March 2.
function readCalendarDate(value) {
  const match = DATE_ONLY.exec(value);
  if (!match) return null;
  const [year, month, day] = [match[1], match[2], match[3]].map(Number);
  const date = new Date(year, month - 1, day);
  const real =
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day;
  return real ? date : null;
}

function formatAlertDate(value) {
  const date = DATE_ONLY.test(value)
    ? readCalendarDate(value)
    : new Date(value);
  return !date || Number.isNaN(date.getTime())
    ? "date unavailable"
    : date.toLocaleDateString();
}

// Work out what an alert is today: a rescinded rule is never in force, and a
// comment period is open only through the day of its deadline.
function readAlert(alert, today) {
  const rescinded = RESCINDED_RULES[alert.id];
  if (rescinded) {
    return {
      ...alert,
      title: `${alert.title} (rescinded)`,
      type: "rescinded_rule",
      status: "rescinded",
      urgency: "low",
      commentDeadline: null,
      summary: rescinded.summary,
      link: rescinded.link,
    };
  }
  const deadlineKnown = readCalendarDate(alert.commentDeadline || "") !== null;
  if (deadlineKnown && alert.commentDeadline < today) {
    return {
      ...alert,
      status:
        alert.status === "comment_period" ? "comment_closed" : alert.status,
      urgency: "low",
    };
  }
  if (alert.status === "comment_period" && !deadlineKnown) {
    return {
      ...alert,
      status: "comment_deadline_unknown",
      commentDeadline: null,
      urgency: alert.urgency === "high" ? "medium" : alert.urgency,
    };
  }
  return alert;
}

// Prompt for the AI Analysis handler
function buildLegislativeAnalysisPrompt(doc) {
  return `You are a Veterans Affairs policy expert analyzing legislative changes for veterans.

Document Title: ${doc.title}
Type: ${doc.type}
Summary: ${doc.summary}
Publication Date: ${doc.publicationDate || "N/A"}
Comment Deadline: ${doc.commentDeadline || "N/A"}

Provide a clear, veteran-focused analysis:

1. **What's Changing**: Explain what VA rules or benefits this affects in plain language.

2. **Who's Affected**: Which veterans or conditions are impacted? Be specific about disability ratings, service eras, or condition types.

3. **Action Required**: Should veterans:
   - File NOW before changes take effect?
   - Submit public comments?
   - Simply monitor for updates?
   - Talk to their VSO?

4. **Timeline**: When do changes take effect? How much time do veterans have?

5. **Bottom Line**: In 1-2 sentences, what should veterans know about this?

Be direct, practical, and emphasize urgency when appropriate. Veterans need to know if they should act NOW.`;
}

// Header for the watchdog modal
const WatchdogHeader = ({
  onClose,
  onReportBug,
  urgentCount,
  commentPeriodCount,
}) => {
  const closeLabel = useCloseLabel();
  return (
    <div className="bg-gradient-to-r from-amber-700 via-orange-700 to-red-600 text-white px-6 py-6 rounded-t-lg relative overflow-hidden flex-shrink-0">
      <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full -translate-y-16 translate-x-16"></div>
      <div className="absolute bottom-0 left-0 w-24 h-24 bg-white/5 rounded-full translate-y-12 -translate-x-12"></div>

      <HeaderCloseSlot
        className="relative"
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
        <div className="flex min-w-0 items-center gap-4">
          <div className="w-14 h-14 shrink-0 bg-white/20 backdrop-blur rounded-xl flex items-center justify-center">
            <span className="text-3xl">📡</span>
          </div>
          <div className="min-w-0">
            <h2 id="watchdog-title" className="text-2xl sm:text-3xl font-bold">
              Legislative Watchdog{" "}
              <span className="px-1.5 py-0.5 bg-amber-700 text-white text-xs font-bold rounded align-middle">
                BETA
              </span>
            </h2>
            <p className="text-white text-sm sm:text-base mt-1">
              VA Rule Change Radar • Never Be Blindsided
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onReportBug && (
            <ReportBugLink
              onClick={onReportBug}
              variant="light"
              moduleName="Legislative Watchdog"
            />
          )}
          <LLMRecommendationBadge toolId="legislative-watchdog" />
          <AIStatusBadge />
        </div>
      </HeaderCloseSlot>

      {/* Alert Badges */}
      <div className="relative mt-4 flex flex-wrap gap-2">
        {urgentCount > 0 && (
          <span className="px-3 py-1 bg-red-800 rounded-full text-sm font-bold flex items-center gap-1">
            🚨 {urgentCount} Urgent Alert{urgentCount > 1 ? "s" : ""}
          </span>
        )}
        {commentPeriodCount > 0 && (
          <span className="px-3 py-1 bg-black/20 backdrop-blur rounded-full text-sm font-medium flex items-center gap-1">
            💬 {commentPeriodCount} Open for Comment
          </span>
        )}
      </div>
    </div>
  );
};

// Search input and category filter buttons
const WatchdogFilters = ({
  searchTerm,
  setSearchTerm,
  activeFilter,
  setActiveFilter,
}) => (
  <div className="flex flex-col sm:flex-row gap-4">
    {/* Search */}
    <div className="flex-1">
      <div className="relative">
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search by condition or keyword..."
          className="w-full px-4 py-2 pl-10 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-amber-500"
        />
        <svg
          className="w-5 h-5 absolute left-3 top-2.5 text-gray-400"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
          />
        </svg>
      </div>
    </div>

    {/* Filters */}
    <div className="flex gap-2 flex-wrap">
      {[
        { key: "all", label: "All", emoji: "📋" },
        { key: "urgent", label: "Urgent", emoji: "🚨" },
        { key: "proposed", label: "Proposed", emoji: "📝" },
        { key: "active", label: "Active", emoji: "✅" },
      ].map((filter) => (
        <button
          key={filter.key}
          onClick={() => setActiveFilter(filter.key)}
          className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-1 ${
            activeFilter === filter.key
              ? "bg-amber-700 text-white"
              : "bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600"
          }`}
        >
          <span>{filter.emoji}</span>
          <span>{filter.label}</span>
        </button>
      ))}
    </div>
  </div>
);

// Status/urgency/source badge row for an update card
const UpdateCardBadges = ({ update }) => (
  <div className="flex items-center gap-2 flex-wrap mb-2">
    <span
      className={`px-2 py-0.5 text-xs font-bold rounded-full ${STATUS_COLORS[update.status] || STATUS_COLORS.active}`}
    >
      {update.status.replace(/_/g, " ").toUpperCase()}
    </span>
    {update.urgency === "high" && (
      <span className="px-2 py-0.5 bg-red-600 text-white text-xs font-bold rounded-full">
        🚨 URGENT
      </span>
    )}
    {update.source && (
      <span className="text-xs text-gray-500 dark:text-gray-400">
        via {update.source}
      </span>
    )}
  </div>
);

// Affected conditions tag list for an update card
const UpdateCardAffectedConditions = ({ affectedConditions }) => (
  <div className="mb-3">
    <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
      🎯 Conditions Affected:
    </p>
    <div className="flex flex-wrap gap-1">
      {affectedConditions.map((condition) => (
        <span
          key={condition}
          className="px-2 py-0.5 bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 text-xs rounded-full"
        >
          {condition}
        </span>
      ))}
    </div>
  </div>
);

// AI analysis trigger button + results panel for an update card
const UpdateCardAIAnalysis = ({
  update,
  analyzingDoc,
  aiAnalysis,
  handleAIAnalysis,
}) => (
  <>
    {/* AI Analysis Button */}
    <div className="mt-4 flex gap-3">
      <button
        onClick={() => handleAIAnalysis(update)}
        disabled={analyzingDoc === update.id || !isAIAvailable()}
        className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-purple-600 to-blue-600 text-white rounded-lg text-sm font-medium hover:from-purple-700 hover:to-blue-700 disabled:from-gray-400 disabled:to-gray-500 disabled:cursor-not-allowed transition-all"
      >
        {analyzingDoc === update.id ? (
          <>
            <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full"></div>
            Analyzing...
          </>
        ) : (
          <>🤖 Analyze with AI</>
        )}
      </button>
    </div>

    {/* AI Analysis Results */}
    {aiAnalysis[update.id] && (
      <div className="mt-4 p-4 bg-gradient-to-br from-purple-50 to-blue-50 dark:from-purple-900/20 dark:to-blue-900/20 rounded-lg border border-purple-200 dark:border-purple-700">
        <div className="flex items-center gap-2 mb-3">
          <span className="text-lg">🤖</span>
          <h4 className="font-bold text-purple-900 dark:text-purple-100">
            AI Policy Analysis
          </h4>
        </div>
        <div className="prose prose-sm max-w-none dark:prose-invert prose-headings:text-purple-900 dark:prose-headings:text-purple-100 prose-p:text-gray-700 dark:prose-p:text-gray-300">
          {/* deepcode ignore DOMXSS: React JSX auto-escapes this value */}
          <div className="whitespace-pre-wrap">{aiAnalysis[update.id]}</div>
        </div>
      </div>
    )}
  </>
);

// Single update card in the updates list
const UpdateCard = ({ update, analyzingDoc, aiAnalysis, handleAIAnalysis }) => (
  <div
    className={`border-l-4 rounded-lg p-4 ${URGENCY_COLORS[update.urgency] || URGENCY_COLORS.low}`}
  >
    <div className="flex items-start justify-between gap-4">
      <div className="flex-1">
        <UpdateCardBadges update={update} />

        <h4 className="font-bold text-gray-900 dark:text-gray-100 mb-2">
          {update.title}
        </h4>

        <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
          {update.summary}
        </p>

        {/* Affected Conditions */}
        {update.affectedConditions && update.affectedConditions.length > 0 && (
          <UpdateCardAffectedConditions
            affectedConditions={update.affectedConditions}
          />
        )}

        {/* Action Recommendation */}
        {update.action && (
          <div className="bg-white dark:bg-gray-800 rounded-lg p-3 border border-gray-200 dark:border-gray-700">
            <p className="text-sm font-medium text-gray-800 dark:text-gray-200 flex items-center gap-2">
              <span>👉</span>
              {update.action}
            </p>
          </div>
        )}

        {/* Dates */}
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-gray-500 dark:text-gray-400">
          {update.publicationDate && (
            <span>📅 Published: {formatAlertDate(update.publicationDate)}</span>
          )}
          {update.effectiveDate && (
            <span>✅ Effective: {formatAlertDate(update.effectiveDate)}</span>
          )}
          {update.commentDeadline && (
            <span className="text-orange-600 dark:text-orange-400 font-medium">
              💬 Comments Due: {formatAlertDate(update.commentDeadline)}
            </span>
          )}
          {update.status === "comment_deadline_unknown" && (
            <span className="font-medium">
              💬 The comment deadline is unknown. Read the notice for the
              deadline.
            </span>
          )}
        </div>

        <UpdateCardAIAnalysis
          update={update}
          analyzingDoc={analyzingDoc}
          aiAnalysis={aiAnalysis}
          handleAIAnalysis={handleAIAnalysis}
        />
      </div>

      {/* Link */}
      {update.link && /^https:\/\//.test(update.link) && (
        <a
          href={update.link}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-shrink-0 px-4 py-2 bg-amber-700 text-white rounded-lg text-sm font-medium hover:bg-amber-800 transition-colors"
        >
          Read More →
        </a>
      )}
    </div>
  </div>
);

// Fetch and transform VA-relevant Federal Register documents
async function fetchRelevantFederalRegisterDocs() {
  // Build query for VA-related documents
  const params = new URLSearchParams({
    "conditions[agencies][]": "veterans-affairs-department",
    "conditions[cfr][title]": "38",
    per_page: "20",
    order: "newest",
  });
  // fields[] must be appended one by one — passing an array joins with
  // commas, which the API rejects. "public_inspection_document_deadline"
  // is not a valid documents.json field (HTTP 400).
  for (const field of [
    "title",
    "abstract",
    "publication_date",
    "type",
    "document_number",
    "html_url",
    "comments_close_on",
  ]) {
    params.append("fields[]", field);
  }

  const response = await fetch(`${FEDERAL_REGISTER_API}?${params}`);

  if (!response.ok) {
    throw new Error("Failed to fetch Federal Register data");
  }

  const data = await response.json();

  // Transform and filter relevant documents
  return data.results
    .filter((doc) => {
      const text = `${doc.title} ${doc.abstract || ""}`.toLowerCase();
      return WATCH_KEYWORDS.some((keyword) =>
        text.includes(keyword.toLowerCase()),
      );
    })
    .map((doc) => ({
      id: doc.document_number,
      title: doc.title,
      type: mapDocumentType(doc.type),
      status: doc.comments_close_on ? "comment_period" : "active",
      publicationDate: doc.publication_date,
      commentDeadline: doc.comments_close_on,
      summary: doc.abstract || "No summary available.",
      link: doc.html_url,
      source: "Federal Register",
      urgency: determineUrgency(doc),
    }));
}

// Static snapshot first (no API hit, works offline); live API on miss.
async function loadStaticAlertsSnapshot() {
  const response = await fetch(STATIC_ALERTS_URL);
  if (!response.ok) return null;
  const data = await response.json();
  const age = Date.now() - new Date(data.generatedAt).getTime();
  if (
    !Array.isArray(data.alerts) ||
    Number.isNaN(age) ||
    age > STATIC_ALERTS_MAX_AGE_MS
  ) {
    return null;
  }
  return data;
}

// Apply category and search-term filtering to the combined updates list
function filterUpdates(allUpdates, activeFilter, searchTerm) {
  return allUpdates.filter((update) => {
    // Filter by category
    if (activeFilter === "proposed" && update.type !== "proposed_rule")
      return false;
    if (
      activeFilter === "active" &&
      !["active", "final_rule"].includes(update.type)
    )
      return false;
    if (activeFilter === "urgent" && update.urgency !== "high") return false;

    // Filter by search
    if (searchTerm) {
      const text =
        `${update.title} ${update.summary} ${(update.affectedConditions || []).join(" ")}`.toLowerCase();
      return text.includes(searchTerm.toLowerCase());
    }

    return true;
  });
}

// "Why Track VA Rule Changes?" explainer panel
const WhyTrackRuleChanges = () => (
  <div className="bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-900/30 dark:to-orange-900/30 border border-amber-200 dark:border-amber-700 rounded-xl p-4">
    <div className="flex items-start gap-3">
      <span className="text-2xl">⚠️</span>
      <div>
        <h3 className="font-bold text-amber-800 dark:text-amber-200">
          Why Track VA Rule Changes?
        </h3>
        <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">
          VA publishes <strong>proposed and final rules</strong> in the Federal
          Register. Each card below links to the notice itself. A proposed rule
          has a comment deadline, and anyone can send a comment before it
          passes. Rules can also be withdrawn or rescinded, so read the notice
          before you decide anything.
        </p>
      </div>
    </div>
  </div>
);

// Loading spinner, error message, and the (possibly empty) updates list
const WatchdogUpdatesList = ({
  loading,
  error,
  filteredUpdates,
  analyzingDoc,
  aiAnalysis,
  handleAIAnalysis,
}) => (
  <>
    {/* Loading State */}
    {loading && (
      <div className="text-center py-12">
        <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-amber-500 border-t-transparent"></div>
        <p className="mt-4 text-gray-600 dark:text-gray-400">
          Scanning Federal Register...
        </p>
      </div>
    )}

    {/* Error Message */}
    {error && (
      <div className="bg-yellow-50 dark:bg-yellow-900/30 border border-yellow-200 dark:border-yellow-700 rounded-lg p-3">
        <p className="text-sm text-yellow-700 dark:text-yellow-300 flex items-center gap-2">
          <span>⚠️</span>
          {error}
        </p>
      </div>
    )}

    {/* Updates List */}
    {!loading && (
      <div className="space-y-4">
        {filteredUpdates.length === 0 ? (
          <div className="text-center py-8 text-gray-500 dark:text-gray-400">
            <div className="text-4xl mb-3">🔍</div>
            <p>No updates match your filters.</p>
          </div>
        ) : (
          filteredUpdates.map((update) => (
            <UpdateCard
              key={update.id}
              update={update}
              analyzingDoc={analyzingDoc}
              aiAnalysis={aiAnalysis}
              handleAIAnalysis={handleAIAnalysis}
            />
          ))
        )}
      </div>
    )}
  </>
);

// External links to the Federal Register and Regulations.gov
const HelpfulLinksSection = () => (
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t dark:border-gray-700">
    <a
      href="https://www.federalregister.gov/agencies/veterans-affairs-department"
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-w-0 flex-wrap items-center gap-3 p-3 bg-gray-50 dark:bg-gray-900 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
    >
      <span className="text-2xl">📜</span>
      <div className="min-w-0 flex-[1_1_8rem] [overflow-wrap:anywhere]">
        <p className="font-medium text-gray-800 dark:text-gray-200">
          Federal Register - VA
        </p>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Official source for all VA rules
        </p>
      </div>
    </a>
    <a
      href="https://www.regulations.gov/"
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-w-0 flex-wrap items-center gap-3 p-3 bg-gray-50 dark:bg-gray-900 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
    >
      <span className="text-2xl">💬</span>
      <div className="min-w-0 flex-[1_1_8rem] [overflow-wrap:anywhere]">
        <p className="font-medium text-gray-800 dark:text-gray-200">
          Regulations.gov
        </p>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Submit public comments on proposed rules
        </p>
      </div>
    </a>
  </div>
);

// "Air-Gapped from the VA" privacy notice
const AirGapNotice = () => (
  <div className="bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-700 rounded-lg p-3">
    <div className="flex items-start gap-2">
      <span>🔒</span>
      <p className="text-xs text-green-700 dark:text-green-300">
        <strong>Air-Gapped from the VA:</strong> This tool only reads public
        information. The VA cannot see what you&apos;re researching. Your
        browsing here is completely private.
      </p>
    </div>
  </div>
);

// Footer with the coffee CTA and the modal close button
const WatchdogFooter = ({ onClose }) => {
  const closeLabel = useCloseLabel();
  return (
    <div className="flex items-center justify-between">
      <BuyMeCoffee show={true} trigger="legislative-watchdog" />
      <button
        onClick={onClose}
        className="px-6 py-2 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
      >
        {closeLabel}
      </button>
    </div>
  );
};

// Load static snapshot alerts first (offline-friendly); fall back to the
// live Federal Register API when the snapshot is missing or stale.
async function loadLegislativeAlerts({
  loadStaticAlerts,
  fetchFederalRegister,
  setLoading,
  setFederalRegisterDocs,
  setLastUpdated,
}) {
  setLoading(true);
  let staticData = null;
  try {
    staticData = await loadStaticAlerts();
  } catch {
    staticData = null;
  }
  if (staticData) {
    setFederalRegisterDocs(staticData.alerts);
    setLastUpdated(new Date(staticData.generatedAt));
  } else {
    await fetchFederalRegister();
  }
  setLoading(false);
}

// Run the AI policy analysis for a document and store the result
async function runLegislativeAIAnalysis(
  doc,
  { setError, setAnalyzingDoc, setAIAnalysis },
) {
  if (!isAIAvailable()) {
    setError(
      "AI features require an API key. Please configure AI in Settings.",
    );
    return;
  }

  setAnalyzingDoc(doc.id);

  try {
    const prompt = buildLegislativeAnalysisPrompt(doc);

    // ADR-009: "context" - doc is a public Federal Register record this app
    // fetched itself, not a veteran-uploaded document.
    const response = await generateAI(prompt, {
      dataClass: AI_DATA_CLASS.CONTEXT,
    });

    if (response) {
      setAIAnalysis((prev) => ({
        ...prev,
        [doc.id]: response,
      }));
    } else {
      setError("Failed to analyze document.");
    }
  } catch (err) {
    console.error("AI analysis error:", err);
    setError("An error occurred during AI analysis.");
  } finally {
    setAnalyzingDoc(null);
  }
}

// Fetch from the Federal Register API and store the results
async function loadFederalRegisterAlerts({
  setFederalRegisterDocs,
  setLastUpdated,
  setError,
}) {
  try {
    const relevantDocs = await fetchRelevantFederalRegisterDocs();
    setFederalRegisterDocs(relevantDocs);
    setLastUpdated(new Date());
  } catch (err) {
    console.error("Federal Register API error:", err);
    setError(
      "Could not fetch live updates. Try again later, or read the Federal Register directly.",
    );
    setFederalRegisterDocs([]);
  }
}

// Count updates needing urgent attention or open for public comment
function computeAlertCounts(allUpdates) {
  return {
    urgentCount: allUpdates.filter((u) => u.urgency === "high").length,
    commentPeriodCount: allUpdates.filter((u) => u.status === "comment_period")
      .length,
  };
}

function useLegislativeWatchdogState() {
  const [loading, setLoading] = useState(true);
  const [federalRegisterDocs, setFederalRegisterDocs] = useState([]);
  const [error, setError] = useState(null);
  const [activeFilter, setActiveFilter] = useState("all"); // 'all', 'proposed', 'active', 'urgent'
  const [searchTerm, setSearchTerm] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [analyzingDoc, setAnalyzingDoc] = useState(null);
  const [aiAnalysis, setAIAnalysis] = useState({});

  // Fetch from Federal Register API
  const fetchFederalRegister = useCallback(
    () =>
      loadFederalRegisterAlerts({
        setFederalRegisterDocs,
        setLastUpdated,
        setError,
      }),
    [],
  );

  // Static snapshot first (no API hit, works offline); live API on miss.
  const loadStaticAlerts = useCallback(() => loadStaticAlertsSnapshot(), []);

  useEffect(() => {
    loadLegislativeAlerts({
      loadStaticAlerts,
      fetchFederalRegister,
      setLoading,
      setFederalRegisterDocs,
      setLastUpdated,
    });
  }, [loadStaticAlerts, fetchFederalRegister]);

  // AI Analysis Handler
  const handleAIAnalysis = (doc) =>
    runLegislativeAIAnalysis(doc, { setError, setAnalyzingDoc, setAIAnalysis });

  const today = localDateString();
  const allUpdates = federalRegisterDocs.map((doc) => readAlert(doc, today));

  // Filter updates
  const filteredUpdates = filterUpdates(allUpdates, activeFilter, searchTerm);

  // Check for conditions that might need attention
  const { urgentCount, commentPeriodCount } = computeAlertCounts(allUpdates);

  return {
    loading,
    error,
    activeFilter,
    setActiveFilter,
    searchTerm,
    setSearchTerm,
    lastUpdated,
    analyzingDoc,
    aiAnalysis,
    handleAIAnalysis,
    filteredUpdates,
    urgentCount,
    commentPeriodCount,
  };
}

const LegislativeWatchdog = ({ onClose, onReportBug }) => {
  const {
    loading,
    error,
    activeFilter,
    setActiveFilter,
    searchTerm,
    setSearchTerm,
    lastUpdated,
    analyzingDoc,
    aiAnalysis,
    handleAIAnalysis,
    filteredUpdates,
    urgentCount,
    commentPeriodCount,
  } = useLegislativeWatchdogState();

  const footer = <WatchdogFooter onClose={onClose} />;

  return (
    <ResponsiveModal
      isOpen
      onClose={onClose}
      size="xl"
      labelledBy="watchdog-title"
      header={
        <WatchdogHeader
          onClose={onClose}
          onReportBug={onReportBug}
          urgentCount={urgentCount}
          commentPeriodCount={commentPeriodCount}
        />
      }
      footer={footer}
    >
      <div className="space-y-6">
        {/* Why This Matters */}
        <WhyTrackRuleChanges />

        {/* Search and Filters */}
        <WatchdogFilters
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          activeFilter={activeFilter}
          setActiveFilter={setActiveFilter}
        />

        <WatchdogUpdatesList
          loading={loading}
          error={error}
          filteredUpdates={filteredUpdates}
          analyzingDoc={analyzingDoc}
          aiAnalysis={aiAnalysis}
          handleAIAnalysis={handleAIAnalysis}
        />

        {/* Last Updated */}
        {lastUpdated && (
          <p className="text-xs text-center text-gray-500 dark:text-gray-400">
            Last checked: {lastUpdated.toLocaleString()}
          </p>
        )}

        {/* Helpful Links */}
        <HelpfulLinksSection />

        {/* Air-Gap Notice */}
        <AirGapNotice />
      </div>
    </ResponsiveModal>
  );
};

export default LegislativeWatchdog;
