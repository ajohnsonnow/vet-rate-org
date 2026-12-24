/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Unauthorized copying, use, or distribution is strictly prohibited.
 * See COPYRIGHT.js for full license terms.
 */

/**
 * WHAT'S NEW MODAL - "The Briefing"
 *
 * Shows changelog after an update.
 * Only appears once per version.
 *
 * DEPLOYMENT UPDATE PROCESS:
 * 1. Add the release's dated notes to src/data/changelog.json
 * 2. Update the APP_VERSION in src/utils/version.js
 * 3. Deploy - modal will automatically show for users
 */

import {
  X,
  Sparkles,
  CheckCircle,
  Wrench,
  Shield,
  Zap,
  Star,
  Rocket,
  Gift,
} from "lucide-react";
import ResponsiveModal from "./common/ResponsiveModal";
import { useLanguage } from "../contexts/LanguageContext";
import { formatRateDate } from "../utils/rateFormat";

// Icon mapping for different update types
const getIcon = (type, isNew) => {
  if (isNew) return <Rocket className="w-5 h-5 text-emerald-500" />;
  switch (type) {
    case "feature":
      return (
        <Sparkles className="w-5 h-5 text-green-600 dark:text-green-400" />
      );
    case "fix":
      return <Wrench className="w-5 h-5 text-blue-600 dark:text-blue-400" />;
    case "security":
      return <Shield className="w-5 h-5 text-red-600 dark:text-red-400" />;
    case "improvement":
      return <Zap className="w-5 h-5 text-yellow-600 dark:text-yellow-400" />;
    default:
      return (
        <CheckCircle className="w-5 h-5 text-gray-600 dark:text-gray-400" />
      );
  }
};

const getTypeLabel = (type, isNew, t) => {
  if (isNew) return t("whatsNew", "labelNew");
  const labels = {
    feature: t("whatsNew", "labelFeature"),
    fix: t("whatsNew", "labelBugFix"),
    security: t("whatsNew", "labelSecurity"),
    improvement: t("whatsNew", "labelImprovement"),
    change: t("whatsNew", "labelChange"),
  };
  return labels[type] || t("whatsNew", "labelUpdate");
};

const getTypeBadgeColor = (type, isNew) => {
  if (isNew) return "bg-gradient-to-r from-emerald-500 to-green-500 text-white";
  const colors = {
    feature:
      "bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-300",
    fix: "bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-300",
    security: "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-300",
    improvement:
      "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/50 dark:text-yellow-300",
  };
  return (
    colors[type] ||
    "bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300"
  );
};

const ModalHeader = ({ t, version, releaseDate, onClose }) => (
  <div className="relative bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white p-4 sm:p-6 overflow-hidden">
    {/* Decorative elements */}
    <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full -translate-y-16 translate-x-16"></div>
    <div className="absolute bottom-0 left-0 w-24 h-24 bg-white/5 rounded-full translate-y-12 -translate-x-12"></div>

    <div className="flex items-start justify-between gap-2 relative">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-3 mb-2">
          <div className="p-2 bg-white/20 rounded-xl backdrop-blur">
            <Gift className="w-7 h-7" />
          </div>
          <div className="min-w-0 flex-1 basis-[12rem] [overflow-wrap:anywhere]">
            <h2 id="whats-new-title" className="text-xl sm:text-2xl font-bold">
              {t("whatsNew", "title")}{" "}
              <span className="px-1.5 py-0.5 bg-amber-700 text-white text-[10px] font-bold rounded align-middle">
                {t("common", "beta")}
              </span>
            </h2>
            <p className="text-emerald-100 text-sm">
              {t("whatsNew", "version")} {version}
              {releaseDate && ` • ${releaseDate}`}
            </p>
          </div>
        </div>
      </div>
      <button
        onClick={onClose}
        className="grid min-h-[44px] min-w-[44px] shrink-0 place-items-center p-2 hover:bg-white/20 rounded-lg transition-colors"
        aria-label={t("common", "close")}
        data-header-close
      >
        <X className="w-6 h-6" />
      </button>
    </div>
  </div>
);

const NewFeaturesSection = ({ newFeatures, t }) => {
  if (newFeatures.length === 0) return null;
  return (
    <div className="mb-6">
      <div className="flex items-center gap-2 mb-4">
        <Star className="w-5 h-5 text-emerald-500" />
        <h3 className="text-lg font-bold text-gray-900 dark:text-white">
          {t("whatsNew", "justDeployed")}
        </h3>
      </div>
      <div className="space-y-3">
        {newFeatures.map((item) => (
          <div
            key={item.title}
            className="flex gap-4 p-4 bg-gradient-to-r from-emerald-50 to-green-50 dark:from-emerald-900/30 dark:to-green-900/30 border border-emerald-200 dark:border-emerald-800 rounded-xl hover:shadow-md transition-all"
          >
            <div className="flex-shrink-0 mt-0.5">
              {getIcon(item.type, true)}
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span
                  className={`text-xs font-bold px-2 py-0.5 rounded-full ${getTypeBadgeColor(item.type, true)}`}
                >
                  {getTypeLabel(item.type, true, t)}
                </span>
              </div>
              <p className="text-gray-900 dark:text-white font-semibold mb-1">
                {item.title}
              </p>
              {item.description && (
                <p className="text-sm text-gray-600 dark:text-gray-300">
                  {item.description}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

const ExistingFeaturesSection = ({ existingFeatures, hasNewFeatures, t }) => {
  if (existingFeatures.length === 0) return null;
  return (
    <div>
      {hasNewFeatures && (
        <div className="flex items-center gap-2 mb-4">
          <Sparkles className="w-5 h-5 text-gray-500" />
          <h3 className="text-lg font-bold text-gray-700 dark:text-gray-300">
            {t("whatsNew", "platformHighlights")}
          </h3>
        </div>
      )}
      <div className="space-y-3">
        {existingFeatures.map((item) => (
          <div
            key={item.title}
            className="flex gap-4 p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            <div className="flex-shrink-0 mt-0.5">
              {getIcon(item.type, false)}
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <span
                  className={`text-xs font-semibold px-2 py-0.5 rounded-full ${getTypeBadgeColor(item.type, false)}`}
                >
                  {getTypeLabel(item.type, false, t)}
                </span>
              </div>
              <p className="text-gray-900 dark:text-white font-medium mb-1">
                {item.title}
              </p>
              {item.description && (
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {item.description}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

const WhatsNewModal = ({ changelog = [], version, date, onClose }) => {
  const { t, language } = useLanguage();

  // Separate NEW features from existing
  const newFeatures = changelog.filter((item) => item.isNew);
  const existingFeatures = changelog.filter((item) => !item.isNew);

  const handleClose = () => {
    // Dispatch event so tour knows What's New has closed
    window.dispatchEvent(new CustomEvent("whatsNewClosed"));
    onClose();
  };

  return (
    <ResponsiveModal
      isOpen
      onClose={handleClose}
      labelledBy="whats-new-title"
      size="lg"
      closeOnEscape={false}
      crisisLink
      zIndex={50}
      footer={
        <div className="text-center">
          <button
            onClick={handleClose}
            className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white px-8 py-3 rounded-xl font-bold hover:from-emerald-700 hover:to-teal-700 transition-all shadow-lg hover:shadow-xl transform hover:-translate-y-0.5"
          >
            {t("whatsNew", "rogerThat")}
          </button>
        </div>
      }
      header={
        <ModalHeader
          t={t}
          version={version}
          releaseDate={date && formatRateDate(date, language)}
          onClose={handleClose}
        />
      }
    >
      <div data-whats-new-modal="true">
        <NewFeaturesSection newFeatures={newFeatures} t={t} />

        <ExistingFeaturesSection
          existingFeatures={existingFeatures}
          hasNewFeatures={newFeatures.length > 0}
          t={t}
        />

        {changelog.length === 0 && (
          <div className="text-center py-8 text-gray-500">
            <p>{t("whatsNew", "noChangelog")}</p>
          </div>
        )}

        {/* Footer Message */}
        <div className="mt-6 p-4 bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-900/30 dark:to-teal-900/30 border border-emerald-200 dark:border-emerald-800 rounded-xl">
          <p className="text-sm text-emerald-900 dark:text-emerald-100">
            <strong>{t("whatsNew", "missionReadyTitle")}</strong>{" "}
            {t("whatsNew", "missionReadyMessage")}
          </p>
        </div>
      </div>
    </ResponsiveModal>
  );
};

export default WhatsNewModal;
