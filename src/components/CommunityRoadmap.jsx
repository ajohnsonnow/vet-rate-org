/**
 * Vet-Rate.org - Community Roadmap Component
 * Copyright (c) 2024-2026 Anthony Johnson
 *
 * Privacy-First Community Feature Request & Roadmap Board
 *
 * ⚠️ IMPORTANT: Ideas go by email only, through the person's own email app.
 * ONLY the information explicitly typed/selected goes in the email.
 * No tracking, no PII harvesting, no hidden data collection.
 *
 * Built by a fellow veteran. "Your voice shapes the mission."
 */

import { useState, useEffect, useCallback, useMemo } from "react";
import ResponsiveModal from "./common/ResponsiveModal";
import HeaderCloseSlot from "./common/HeaderCloseSlot";
import changelogData from "../data/changelog.json";
import { SQUASHED_BUGS } from "../data/squashedBugs";
import FeedbackEmailActions from "./common/FeedbackEmailActions";
import { useLanguage } from "../contexts/LanguageContext";
import { prepareFeedbackEmail } from "../utils/feedbackScrub";
import EmailPreview from "./common/EmailPreview";
import useCloseLabel from "../hooks/useCloseLabel";

// ============================================
// CONFIGURATION
// ============================================
const STORAGE_KEY_VOTES = "vetrate_roadmap_votes";
const STORAGE_KEY_SUBMISSIONS = "vetrate_roadmap_submissions";

// ============================================
// ROADMAP COLUMNS (Kanban-style)
// ============================================
const ROADMAP_COLUMNS = [
  {
    id: "requested",
    title: "💡 Ideas saved on this device",
    subtitle: "Ideas you wrote here earlier. New ideas go by email.",
    color: "purple",
    bgColor: "bg-purple-50 dark:bg-purple-900/20",
    borderColor: "border-purple-300 dark:border-purple-700",
    headerBg: "bg-purple-100 dark:bg-purple-900/40",
  },
  {
    id: "planned",
    title: "📋 Planned",
    subtitle: "Accepted & scheduled",
    color: "blue",
    bgColor: "bg-blue-50 dark:bg-blue-900/20",
    borderColor: "border-blue-300 dark:border-blue-700",
    headerBg: "bg-blue-100 dark:bg-blue-900/40",
  },
  {
    id: "in-progress",
    title: "🔨 In Development",
    subtitle: "Currently being built",
    color: "amber",
    bgColor: "bg-amber-50 dark:bg-amber-900/20",
    borderColor: "border-amber-300 dark:border-amber-700",
    headerBg: "bg-amber-100 dark:bg-amber-900/40",
  },
  {
    id: "testing",
    title: "🧪 Testing",
    subtitle: "Quality assurance",
    color: "orange",
    bgColor: "bg-orange-50 dark:bg-orange-900/20",
    borderColor: "border-orange-300 dark:border-orange-700",
    headerBg: "bg-orange-100 dark:bg-orange-900/40",
  },
  {
    id: "live",
    title: "✅ Live",
    subtitle: "Deployed to Vet-Rate.org",
    color: "green",
    bgColor: "bg-green-50 dark:bg-green-900/20",
    borderColor: "border-green-300 dark:border-green-700",
    headerBg: "bg-green-100 dark:bg-green-900/40",
  },
];

// ============================================
// GENERATE ROADMAP FROM CHANGELOG + SQUASHED BUGS
// Comprehensive log of ALL features and bug fixes
// ============================================

// Map changelog categories to roadmap categories
const CHANGELOG_CATEGORY_MAP = {
  "AI & Privacy": "AI",
  "Local AI": "AI",
  "AI Configuration": "AI",
  AI: "AI",
  Performance: "Infrastructure",
  Infrastructure: "Infrastructure",
  "Build System": "Infrastructure",
  "Build Your Evidence": "Tools",
  "Discover Your Claims": "Tools",
  "Calculate Your Rating": "Calculator",
  "Quality Control": "Tools",
  Support: "Community",
  "Support & Resources": "Community",
  "DD214 Analyzer": "AI",
  Security: "Infrastructure",
  Privacy: "Infrastructure",
  "Document Processing": "Tools",
  "Appeals Intelligence": "Tools",
  Appeals: "Tools",
  "Data Integration": "Tools",
  "Data Pipeline": "Infrastructure",
  "UI/UX": "Community",
  Accessibility: "Accessibility",
  Data: "Tools",
  Platform: "Infrastructure",
  "Maximize Your Rating": "Calculator",
  Maintenance: "Infrastructure",
  Other: "Infrastructure",
};

// Map changelog type to display type
const CHANGELOG_TYPE_MAP = {
  feature: "Feature",
  improvement: "Improvement",
  fix: "Bug Fix",
  security: "Security",
  documentation: "Docs",
  chore: "Maintenance",
};

// Map squashed-bug categories to roadmap categories
const BUG_CATEGORY_MAP = {
  UI: "Community",
  Data: "Tools",
  Feature: "Tools",
  Performance: "Infrastructure",
  Mobile: "Mobile",
  Accessibility: "Accessibility",
  Build: "Infrastructure",
  Search: "Tools",
  PDF: "Tools",
};

// Build roadmap items from every changelog entry across all versions
const buildChangelogRoadmapItems = () => {
  const items = [];
  let itemIndex = 0;

  changelogData.updates.forEach((update) => {
    update.changelog.forEach((entry) => {
      items.push({
        id: `changelog-${itemIndex++}`,
        // eslint-disable-next-line no-misleading-character-class, sonarjs/no-misleading-character-class, sonarjs/duplicates-in-character-class -- emoji grapheme clusters share UTF-16 code units (e.g. variation selectors); a code-unit-level dedup would corrupt the surrogate pairs and break the match
        title: entry.title.replace(/^[🎖️🌐🖥️⚡🧹💰🔍📝🎯🤝🛡️]+\s*/g, "").trim(),
        description: entry.description,
        category: CHANGELOG_CATEGORY_MAP[entry.category] || "Tools",
        itemType: CHANGELOG_TYPE_MAP[entry.type] || "Feature",
        status: "live",
        votes: 0,
        isOfficial: true,
        isNew: entry.isNew || false,
        dateAdded: update.date,
        version: update.version,
      });
    });
  });

  return items;
};

// Build roadmap items from squashed bugs, skipping any with a very similar
// title already present in the changelog-derived items
const buildSquashedBugRoadmapItems = (changelogTitles) => {
  const items = [];

  SQUASHED_BUGS.forEach((bug) => {
    const bugTitleLower = bug.title.toLowerCase();
    const isDuplicate = [...changelogTitles].some(
      (t) =>
        t.includes(bugTitleLower.slice(0, 30)) ||
        bugTitleLower.includes(t.slice(0, 30)),
    );
    if (isDuplicate) return;

    items.push({
      id: `bug-${bug.id}`,
      title: bug.title,
      description: bug.description || bug.fix || "",
      category: BUG_CATEGORY_MAP[bug.category] || "Tools",
      itemType: "Bug Fix",
      status: "live",
      votes: 0,
      isOfficial: true,
      isNew: bug.isRecent || false,
      dateAdded: bug.squashedDate || bug.reportedDate || "N/A",
      reportedBy: bug.reportedBy || "Internal",
      severity: bug.severity || "Medium",
    });
  });

  return items;
};

const generateRoadmapFromChangelog = () => {
  const items = buildChangelogRoadmapItems();

  // Deduplicate squashed bugs by checking title similarity
  const changelogTitles = new Set(items.map((i) => i.title.toLowerCase()));
  items.push(...buildSquashedBugRoadmapItems(changelogTitles));

  // Sort by date (newest first)
  items.sort((a, b) => (b.dateAdded || "").localeCompare(a.dateAdded || ""));

  return items;
};

// Generate initial items from changelog
const INITIAL_ROADMAP_ITEMS = generateRoadmapFromChangelog();

// ============================================
// CATEGORY BADGES
// ============================================
const CATEGORY_STYLES = {
  AI: "bg-violet-100 text-violet-800 dark:bg-violet-900/50 dark:text-violet-200",
  Tools: "bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200",
  Mobile: "bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200",
  Accessibility:
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200",
  Infrastructure:
    "bg-slate-100 text-slate-800 dark:bg-slate-900/50 dark:text-slate-200",
  Community:
    "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200",
  Calculator:
    "bg-cyan-100 text-cyan-800 dark:bg-cyan-900/50 dark:text-cyan-200",
  Documentation:
    "bg-gray-100 text-gray-800 dark:bg-gray-900/50 dark:text-gray-200",
};

// Item type badge styles
const TYPE_STYLES = {
  Feature:
    "bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-200",
  "Bug Fix": "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200",
  Improvement:
    "bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200",
  Security:
    "bg-orange-100 text-orange-800 dark:bg-orange-900/50 dark:text-orange-200",
  Docs: "bg-gray-100 text-gray-800 dark:bg-gray-900/50 dark:text-gray-200",
  Maintenance:
    "bg-slate-100 text-slate-800 dark:bg-slate-900/50 dark:text-slate-200",
};

// Filter tabs for browsing the live log
const FILTER_TABS = [
  { id: "all", label: "All", icon: "📋" },
  { id: "Feature", label: "Features", icon: "✨" },
  { id: "Bug Fix", label: "Bug Fixes", icon: "🐛" },
  { id: "Improvement", label: "Improvements", icon: "⬆️" },
  { id: "Security", label: "Security", icon: "🛡️" },
];

// ============================================
// ROADMAP CARD COMPONENT
// ============================================
const RoadmapCardVoteButton = ({ item, onVote, hasVoted, isSubmitting }) => {
  const votes = item.votes + (hasVoted ? 1 : 0);
  return (
    <button
      onClick={() => onVote(item.id)}
      disabled={isSubmitting}
      className={`
            flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all
            ${
              hasVoted
                ? "bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300"
                : "bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600"
            }
          `}
      aria-label={`${votes} ${votes === 1 ? "vote" : "votes"} - ${hasVoted ? "You voted for this!" : "Vote for this feature"}`}
    >
      <svg
        className="w-3.5 h-3.5"
        fill={hasVoted ? "currentColor" : "none"}
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M5 15l7-7 7 7"
        />
      </svg>
      <span>{votes}</span>
    </button>
  );
};

const RoadmapCard = ({ item, onVote, hasVoted, isSubmitting }) => {
  return (
    <div
      className={`
      bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700
      p-4 mb-3 transition-all hover:shadow-md
      ${item.isOfficial ? "ring-1 ring-blue-300 dark:ring-blue-700" : ""}
    `}
    >
      {/* Header: Title + Official Badge */}
      <div className="flex items-start justify-between gap-2 mb-2">
        <h4 className="font-semibold text-gray-900 dark:text-white text-sm leading-tight">
          {item.title}
        </h4>
        {item.isNew && (
          <span className="shrink-0 text-xs bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-200 px-2 py-0.5 rounded-full font-medium">
            New
          </span>
        )}
      </div>

      {/* Description */}
      <p className="text-xs text-gray-600 dark:text-gray-400 mb-3 line-clamp-2">
        {item.description}
      </p>

      {/* Footer: Type + Category + Meta */}
      <div className="flex items-center justify-between flex-wrap gap-1.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Item type badge (Feature / Bug Fix / etc) */}
          {item.itemType && (
            <span
              className={`text-xs px-2 py-0.5 rounded-full font-medium ${TYPE_STYLES[item.itemType] || TYPE_STYLES["Feature"]}`}
            >
              {item.itemType}
            </span>
          )}
          {/* Category badge */}
          <span
            className={`text-xs px-2 py-0.5 rounded-full font-medium ${CATEGORY_STYLES[item.category] || CATEGORY_STYLES["Tools"]}`}
          >
            {item.category}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Version tag */}
          {item.version && (
            <span className="text-xs text-gray-600 dark:text-gray-400 font-mono">
              v{item.version}
            </span>
          )}
          {/* Date */}
          {item.dateAdded && item.dateAdded !== "N/A" && (
            <span className="text-xs text-gray-600 dark:text-gray-400">
              {item.dateAdded}
            </span>
          )}
          {/* Vote button */}
          <RoadmapCardVoteButton
            item={item}
            onVote={onVote}
            hasVoted={hasVoted}
            isSubmitting={isSubmitting}
          />
        </div>
      </div>
    </div>
  );
};

// ============================================
// SUBMIT FEATURE FORM
// ============================================

const PrivacyNoticeBox = () => (
  <div className="bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 rounded-lg p-4 mb-6">
    <div className="flex items-start gap-3">
      <div className="shrink-0 mt-0.5">
        <svg
          className="w-6 h-6 text-amber-600 dark:text-amber-400"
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
      <div>
        <h4 className="font-bold text-amber-800 dark:text-amber-200 mb-1">
          📋 Privacy Notice: What Goes in the Email
        </h4>
        <ul className="text-sm text-amber-700 dark:text-amber-300 space-y-1">
          <li>
            ✅ <strong>Only what you type</strong> in the Title and Description
            fields
          </li>
          <li>
            ✅ <strong>The Category</strong> you select
          </li>
          <li>
            ✅ <strong>Nothing else</strong> is added for you
          </li>
          <li className="pt-2 border-t border-amber-200 dark:border-amber-600">
            ❌ <strong>NO</strong> device data or browsing history
          </li>
          <li>
            ❌ <strong>NO</strong> connection to your claims or medical data
          </li>
          <li>
            ⚠️ <strong>Please do not type personal details.</strong> We try to
            remove numbers like Social Security and phone, but we can miss some,
            and names are never removed. Read the text before you send.
          </li>
        </ul>
        <p className="text-xs text-amber-600 dark:text-amber-400 mt-3 italic">
          Your idea helps improve Vet-Rate.org for all veterans. The email opens
          in your own email app, so you can read and change it before you press
          Send.
        </p>
      </div>
    </div>
  </div>
);

const FeatureTitleDescriptionFields = ({ formData, setFormData }) => (
  <>
    {/* Title */}
    <div>
      <label
        htmlFor="roadmap-idea-title"
        className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1"
      >
        Feature Title <span className="text-red-500">*</span>
      </label>
      <input
        id="roadmap-idea-title"
        type="text"
        value={formData.title}
        onChange={(e) =>
          setFormData((prev) => ({ ...prev, title: e.target.value }))
        }
        placeholder="e.g., 'Dark mode for PDFs' or 'Export to Excel'"
        maxLength={100}
        className="w-full min-h-[44px] px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-purple-500 focus:border-transparent"
      />
      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
        {formData.title.length}/100 characters (minimum 5)
      </p>
    </div>

    {/* Description */}
    <div>
      <label
        htmlFor="roadmap-idea-description"
        className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1"
      >
        Description <span className="text-red-500">*</span>
      </label>
      <textarea
        id="roadmap-idea-description"
        value={formData.description}
        onChange={(e) =>
          setFormData((prev) => ({ ...prev, description: e.target.value }))
        }
        placeholder="Describe what the feature should do and why it would help veterans..."
        maxLength={500}
        rows={4}
        className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-purple-500 focus:border-transparent resize-none"
      />
      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
        {formData.description.length}/500 characters (minimum 20)
      </p>
    </div>
  </>
);

const FeatureFormFields = ({ formData, setFormData, categories }) => (
  <div className="space-y-4">
    <FeatureTitleDescriptionFields
      formData={formData}
      setFormData={setFormData}
    />

    {/* Category */}
    <div>
      <label
        htmlFor="roadmap-idea-category"
        className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1"
      >
        Category
      </label>
      <select
        id="roadmap-idea-category"
        value={formData.category}
        onChange={(e) =>
          setFormData((prev) => ({ ...prev, category: e.target.value }))
        }
        className="w-full min-h-[44px] px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-purple-500 focus:border-transparent"
      >
        {categories.map((cat) => (
          <option key={cat} value={cat}>
            {cat}
          </option>
        ))}
      </select>
    </div>
  </div>
);

const MIN_TITLE_CHARS = 5;
const MIN_DESCRIPTION_CHARS = 20;

const buildIdeaEmail = ({ title, description, category }) => ({
  subject: `Vet-Rate.org feature idea: ${title.trim()}`,
  body: [
    "Feature idea from the Community Roadmap",
    "",
    `Title: ${title.trim()}`,
    `Category: ${category}`,
    "",
    "Description:",
    description.trim(),
  ].join("\n"),
});

const SubmitFeatureForm = ({ onCancel }) => {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    category: "Tools",
  });

  const categories = [
    "AI",
    "Tools",
    "Mobile",
    "Accessibility",
    "Calculator",
    "Community",
    "Documentation",
  ];

  const ready =
    formData.title.trim().length >= MIN_TITLE_CHARS &&
    formData.description.trim().length >= MIN_DESCRIPTION_CHARS;
  const email = prepareFeedbackEmail(buildIdeaEmail(formData));

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl border-2 border-purple-300 dark:border-purple-700 p-6 shadow-lg">
      <PrivacyNoticeBox />
      <FeatureFormFields
        formData={formData}
        setFormData={setFormData}
        categories={categories}
      />
      <div className="mt-6 pt-4 border-t border-gray-200 dark:border-gray-700 space-y-4">
        {ready && (
          <EmailPreview
            kind="message"
            subject={email.subject}
            body={email.body}
            bodyHeight="h-48"
          />
        )}
        <FeedbackEmailActions
          subject={email.subject}
          body={email.body}
          disabled={!ready}
          disabledHint={t("feedbackEmail", "hintIdea")}
        />
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[44px] px-4 py-2 text-gray-700 dark:text-gray-300 hover:text-gray-900 dark:hover:text-gray-100 font-medium"
        >
          {t("feedbackEmail", "closeForm")}
        </button>
      </div>
    </div>
  );
};

// ============================================
// MAIN COMPONENT
// ============================================

// Derives the per-column item lists (filtered + sorted) and the header
// summary stats from the current roadmap items.
function useRoadmapDerivedData(roadmapItems, activeFilter, userVotes) {
  // Get items for each column, with type filtering
  const getItemsForColumn = useCallback(
    (columnId) => {
      return roadmapItems
        .filter((item) => item.status === columnId)
        .filter(
          (item) => activeFilter === "all" || item.itemType === activeFilter,
        )
        .sort(
          (a, b) =>
            b.votes +
            (userVotes.includes(b.id) ? 1 : 0) -
            (a.votes + (userVotes.includes(a.id) ? 1 : 0)),
        );
    },
    [roadmapItems, activeFilter, userVotes],
  );

  // Stats for the header — computed from full list
  const stats = useMemo(() => {
    const liveItems = roadmapItems.filter((i) => i.status === "live");
    return {
      totalShipped: liveItems.length,
      features: liveItems.filter((i) => i.itemType === "Feature").length,
      bugFixes: liveItems.filter((i) => i.itemType === "Bug Fix").length,
      improvements: liveItems.filter((i) => i.itemType === "Improvement")
        .length,
      inProgress: roadmapItems.filter((i) => i.status === "in-progress").length,
    };
  }, [roadmapItems]);

  return { getItemsForColumn, stats };
}

// Loads persisted votes/submissions, and exposes voting + submission
// handlers for the roadmap items and filter/form UI state.
function useCommunityRoadmapState() {
  const [roadmapItems, setRoadmapItems] = useState(INITIAL_ROADMAP_ITEMS);
  const [userVotes, setUserVotes] = useState([]);
  const [showSubmitForm, setShowSubmitForm] = useState(false);
  const [activeFilter, setActiveFilter] = useState("all");

  // Load saved votes and community submissions from localStorage
  useEffect(() => {
    try {
      const savedVotes = JSON.parse(
        localStorage.getItem(STORAGE_KEY_VOTES) || "[]",
      );
      setUserVotes(savedVotes);

      const savedSubmissions = JSON.parse(
        localStorage.getItem(STORAGE_KEY_SUBMISSIONS) || "[]",
      );
      if (savedSubmissions.length > 0) {
        // Loading can run twice (a remount), so an idea is added once by ID.
        setRoadmapItems((prev) => [
          ...prev,
          ...savedSubmissions.filter(
            (saved) => !prev.some((item) => item.id === saved.id),
          ),
        ]);
      }
    } catch (error) {
      console.error("Error loading roadmap data:", error);
    }
  }, []);

  // Handle voting
  const handleVote = useCallback((itemId) => {
    setUserVotes((prev) => {
      let newVotes;
      if (prev.includes(itemId)) {
        // Remove vote
        newVotes = prev.filter((id) => id !== itemId);
      } else {
        // Add vote
        newVotes = [...prev, itemId];
      }

      // Persist to localStorage
      localStorage.setItem(STORAGE_KEY_VOTES, JSON.stringify(newVotes));
      return newVotes;
    });
  }, []);

  return {
    roadmapItems,
    userVotes,
    showSubmitForm,
    setShowSubmitForm,
    activeFilter,
    setActiveFilter,
    handleVote,
  };
}

const RoadmapModalFooter = ({ onClose }) => {
  const closeLabel = useCloseLabel();
  return (
    <div className="flex items-center justify-between text-sm text-gray-600 dark:text-gray-400">
      <div className="flex items-center gap-2">
        <svg
          className="w-4 h-4 text-green-500"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
          />
        </svg>
        <span>
          <strong>Privacy-First:</strong> Your votes are stored on your device
          only
        </span>
      </div>
      <button
        onClick={onClose}
        className="min-h-[44px] px-4 py-2 text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 font-medium"
      >
        {closeLabel}
      </button>
    </div>
  );
};

const RoadmapStatsBar = ({ stats, userVotes }) => (
  <div className="flex items-center gap-4 mt-4 text-sm flex-wrap">
    <div className="flex items-center gap-2">
      <span className="bg-white/20 px-2 py-0.5 rounded-full">
        {stats.totalShipped} shipped
      </span>
    </div>
    <div className="flex items-center gap-2">
      <span className="bg-white/20 px-2 py-0.5 rounded-full">
        {stats.features} features
      </span>
    </div>
    <div className="flex items-center gap-2">
      <span className="bg-white/20 px-2 py-0.5 rounded-full">
        {stats.bugFixes} bugs squashed
      </span>
    </div>
    <div className="flex items-center gap-2">
      <span className="bg-white/20 px-2 py-0.5 rounded-full">
        {stats.improvements} improvements
      </span>
    </div>
    <div className="flex items-center gap-2">
      <span className="bg-white/20 px-2 py-0.5 rounded-full">
        {userVotes.length} your votes
      </span>
    </div>
  </div>
);

const RoadmapModalHeader = ({ onClose, stats, userVotes }) => {
  const closeLabel = useCloseLabel();
  return (
    <div className="bg-gradient-to-r from-indigo-600 via-purple-600 to-violet-600 text-white px-6 py-5 flex-shrink-0 rounded-t-2xl">
      <HeaderCloseSlot
        close={
          <button
            onClick={onClose}
            className="grid h-11 w-11 shrink-0 place-items-center text-white/80 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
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
                d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2"
              />
            </svg>
          </div>
          <div className="min-w-0">
            <h2 id="community-roadmap-title" className="text-2xl font-bold">
              🗺️ Community Roadmap
            </h2>
            <p className="text-white text-sm">
              Vote on features • See what&apos;s coming • Share your ideas
            </p>
          </div>
        </div>
      </HeaderCloseSlot>

      <RoadmapStatsBar stats={stats} userVotes={userVotes} />
    </div>
  );
};

const RoadmapActionBar = ({
  roadmapItems,
  activeFilter,
  setActiveFilter,
  onAddClick,
}) => (
  <div className="px-6 py-4 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 space-y-3">
    <div className="flex items-center justify-between">
      <div className="text-sm text-gray-600 dark:text-gray-400">
        <span className="font-medium text-gray-900 dark:text-white">
          Your voice matters!
        </span>{" "}
        Vote for features you want, or email your own idea.
      </div>

      <button
        onClick={onAddClick}
        className="px-4 py-2 bg-purple-600 text-white rounded-lg font-semibold hover:bg-purple-700 transition-colors flex items-center gap-2 shadow-lg shrink-0"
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
            d="M12 4v16m8-8H4"
          />
        </svg>
        Suggest a feature
      </button>
    </div>

    {/* Filter Tabs */}
    <div className="flex items-center gap-2 flex-wrap">
      {FILTER_TABS.map((tab) => {
        const count =
          tab.id === "all"
            ? roadmapItems.filter((i) => i.status === "live").length
            : roadmapItems.filter(
                (i) => i.status === "live" && i.itemType === tab.id,
              ).length;
        return (
          <button
            key={tab.id}
            onClick={() => setActiveFilter(tab.id)}
            className={`
                      px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5
                      ${
                        activeFilter === tab.id
                          ? "bg-indigo-600 text-white shadow-md"
                          : "bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600"
                      }
                    `}
          >
            <span>{tab.icon}</span>
            <span>{tab.label}</span>
            <span
              className={`
                      px-1.5 py-0.5 rounded-full text-xs
                      ${
                        activeFilter === tab.id
                          ? "bg-black/25"
                          : "bg-gray-200 dark:bg-gray-600"
                      }
                    `}
            >
              {count}
            </span>
          </button>
        );
      })}
    </div>
  </div>
);

// Ideas can no longer be added here, so the column of ideas written on this
// device earlier only shows while there is one; none are ever deleted.
const RoadmapKanbanBoard = ({
  getItemsForColumn,
  handleVote,
  userVotes,
  hasSavedIdeas,
}) => {
  const columns = ROADMAP_COLUMNS.filter(
    (column) => column.id !== "requested" || hasSavedIdeas,
  );
  const wide = hasSavedIdeas ? "xl:grid-cols-5" : "xl:grid-cols-4";
  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ${wide} gap-4`}
      >
        {columns.map((column) => {
          const items = getItemsForColumn(column.id);

          return (
            <div
              key={column.id}
              className={`
                        rounded-xl ${column.bgColor} border ${column.borderColor}
                        flex flex-col max-h-[600px]
                      `}
            >
              {/* Column Header */}
              <div
                className={`${column.headerBg} rounded-t-xl px-4 py-3 border-b ${column.borderColor}`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-gray-900 dark:text-white text-sm">
                    {column.title}
                  </h3>
                  <span className="bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 text-xs px-2 py-0.5 rounded-full font-medium">
                    {items.length}
                  </span>
                </div>
                <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">
                  {column.subtitle}
                </p>
              </div>

              {/* Column Items - Scrollable */}
              <div className="flex-1 overflow-y-auto p-3 space-y-3">
                {items.length === 0 ? (
                  <div className="text-center py-8 text-gray-500 dark:text-gray-400 text-sm">
                    {column.id === "requested" ? (
                      <p>No earlier ideas saved on this device.</p>
                    ) : (
                      <p>Nothing here yet</p>
                    )}
                  </div>
                ) : (
                  items.map((item) => (
                    <RoadmapCard
                      key={item.id}
                      item={item}
                      onVote={handleVote}
                      hasVoted={userVotes.includes(item.id)}
                      isSubmitting={false}
                    />
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

function CommunityRoadmap({ onClose }) {
  const {
    roadmapItems,
    userVotes,
    showSubmitForm,
    setShowSubmitForm,
    activeFilter,
    setActiveFilter,
    handleVote,
  } = useCommunityRoadmapState();

  const { getItemsForColumn, stats } = useRoadmapDerivedData(
    roadmapItems,
    activeFilter,
    userVotes,
  );

  return (
    <ResponsiveModal
      isOpen
      onClose={onClose}
      size="full"
      labelledBy="community-roadmap-title"
      className="!bg-gray-100 dark:!bg-gray-900"
      footer={<RoadmapModalFooter onClose={onClose} />}
      header={
        <RoadmapModalHeader
          onClose={onClose}
          stats={stats}
          userVotes={userVotes}
        />
      }
    >
      {/* Action Bar */}
      <RoadmapActionBar
        roadmapItems={roadmapItems}
        activeFilter={activeFilter}
        setActiveFilter={setActiveFilter}
        onAddClick={() => setShowSubmitForm(true)}
      />

      {/* Submit Form (when open) */}
      {showSubmitForm && (
        <div className="px-6 py-4">
          <SubmitFeatureForm onCancel={() => setShowSubmitForm(false)} />
        </div>
      )}

      {/* Kanban Board */}
      {!showSubmitForm && (
        <RoadmapKanbanBoard
          getItemsForColumn={getItemsForColumn}
          handleVote={handleVote}
          userVotes={userVotes}
          hasSavedIdeas={roadmapItems.some((i) => i.status === "requested")}
        />
      )}
    </ResponsiveModal>
  );
}

export default CommunityRoadmap;
