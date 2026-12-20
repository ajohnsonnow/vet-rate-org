/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * FeatureRequest Component
 * Modal to capture feature ideas and suggestions from veterans
 * The request leaves by email only: the person opens a ready email in their own
 * email app, or copies the text. Nothing is sent from this component.
 *
 * Built by a fellow veteran. "Your ideas make us stronger."
 */

import { useState, useEffect, useRef } from "react";
import { useLanguage } from "../contexts/LanguageContext";
import { getSystemInfo } from "../utils/bugReportUtils";
import {
  saveFeatureRequest,
  generateFeatureId,
  saveFeatureToLocalStorage,
} from "../utils/featureRequestStorage";
import ResponsiveModal from "./common/ResponsiveModal";
import HeaderCloseSlot from "./common/HeaderCloseSlot";
import FeedbackEmailActions from "./common/FeedbackEmailActions";
import { scrubText } from "../utils/piiScrubber";

// Feature request categories - keys for translation
const FEATURE_CATEGORY_KEYS = [
  "NEW_TOOL",
  "ENHANCEMENT",
  "UI_UX",
  "ACCESSIBILITY",
  "INTEGRATION",
  "MOBILE",
  "DATA",
  "DOCUMENTATION",
  "OTHER",
];

// Priority levels - keys for translation
const PRIORITY_LEVEL_KEYS = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
const PRIORITY_EMOJIS = {
  CRITICAL: "🔥",
  HIGH: "⚡",
  MEDIUM: "💡",
  LOW: "💭",
};
const PRIORITY_VALUES = {
  CRITICAL: "critical",
  HIGH: "high",
  MEDIUM: "medium",
  LOW: "low",
};

// Modules for context - keys for translation
const APP_MODULE_KEYS = [
  "SEARCH",
  "CAP_SIMULATOR",
  "NEXUS_BUILDER",
  "MY_PACKET",
  "SECONDARY_SCOUT",
  "TACTICAL_CALCULATOR",
  "CFILE_ANALYZER",
  "FORMS_HELPER",
  "VSO_FINDER",
  "GENERAL",
  "OTHER",
];

function _charCountClass(length, minLength) {
  if (length >= minLength) return "text-green-600 dark:text-green-400";
  if (length > 0) return "text-red-500 dark:text-red-400";
  return "text-gray-500 dark:text-gray-400";
}

async function _saveFeatureRequestLocally(featureId, formData) {
  const systemInfo = getSystemInfo();
  try {
    await saveFeatureRequest({
      request_id: featureId,
      priority: PRIORITY_VALUES[formData.priority] || "medium",
      category: formData.category,
      module: formData.module,
      title: formData.title,
      description: formData.description,
      problemSolved: formData.problemSolved,
      proposedSolution: formData.proposedSolution,
      alternativesConsidered: formData.alternativesConsidered,
      additionalContext: formData.additionalContext,
      veteranEmail: formData.veteranEmail || null,
      systemInfo,
    });

    // eslint-disable-next-line no-console
    console.log(`✅ Feature request ${featureId} saved to My Tickets`);
  } catch (storageError) {
    // Fallback to localStorage if IndexedDB fails
    console.warn(
      "IndexedDB save failed, using localStorage fallback:",
      storageError,
    );
    saveFeatureToLocalStorage({
      request_id: featureId,
      priority: PRIORITY_VALUES[formData.priority],
      category: formData.category,
      module: formData.module,
      title: formData.title,
      description: formData.description,
      created_at: new Date().toISOString(),
    });
  }
}

function _isValidEmail(email) {
  if (!email || email.trim() === "") return true; // Empty is OK (optional field)
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  return emailRegex.test(email.trim());
}

function _updateFormField(field, value, ctx) {
  const { setFormData, setEmailError, t } = ctx;
  setFormData((prev) => ({ ...prev, [field]: value }));

  // Validate email when it changes
  if (field === "veteranEmail") {
    if (value && value.trim() !== "" && !_isValidEmail(value)) {
      setEmailError(t("featureRequest", "emailInvalidError"));
    } else {
      setEmailError("");
    }
  }
}

function _formatFeatureRequest(formData, featureId, t) {
  const priorityLabel = formData.priority
    ? t("featureRequest", `priority${formData.priority}Label`)
    : t("featureRequest", "notSpecified");
  const moduleKey = `module${formData.module}`;
  const translatedModule = t("featureRequest", moduleKey);
  // The app can pass its own display name instead of one of the listed keys.
  const moduleLabel =
    translatedModule === moduleKey ? formData.module : translatedModule;
  const categoryLabel = formData.category
    ? t("featureRequest", `category${formData.category}`)
    : "";
  const notSpecified = t("featureRequest", "notSpecified");
  const lines = [
    "Vet-Rate.org feature request",
    `Request ID: ${featureId}`,
    `Prepared: ${new Date().toISOString().split("T")[0]}`,
    "",
    `Title: ${formData.title}`,
    `Category: ${categoryLabel}`,
    `Priority: ${priorityLabel}`,
    `Related module: ${moduleLabel}`,
    "",
    "Description:",
    formData.description,
    "",
    "Problem this would solve:",
    formData.problemSolved || notSpecified,
    "",
    "Proposed solution:",
    formData.proposedSolution || notSpecified,
    "",
    "Alternatives considered:",
    formData.alternativesConsidered || t("featureRequest", "noneMentioned"),
    "",
    "Additional context:",
    formData.additionalContext || t("common", "none"),
  ];
  const text = scrubText(lines.join("\n"));
  // The reply address is typed on purpose so the developer can answer, so it
  // is added after the scrub that would otherwise remove it.
  const reply = formData.veteranEmail.trim();
  return reply ? `${text}\n\nReply email: ${reply}` : text;
}

function _requestSubject(formData, featureId, t) {
  const parts = [`[${featureId}]`];
  if (formData.priority) {
    parts.push(t("featureRequest", `priority${formData.priority}Label`), "-");
  }
  parts.push(formData.title.trim());
  return parts.join(" ");
}

function _computeFeatureRequestDerivedState(step, formData, emailError, t) {
  const canProceedStep1 = formData.category && formData.priority;
  const canProceedStep2 =
    formData.title.trim().length >= 5 &&
    formData.description.trim().length >= 20 &&
    _isValidEmail(formData.veteranEmail);

  const backButtonUsesClose = step === 1;

  const backButtonLabel =
    step === 1 ? t("common", "cancel") : `← ${t("common", "back")}`;

  let step2ValidationMessage = "";
  const titleTooShort = formData.title.trim().length < 5;
  const descTooShort = formData.description.trim().length < 20;
  if (titleTooShort && descTooShort) {
    step2ValidationMessage = `⚠️ ${t("featureRequest", "validationTitleAndDesc")}`;
  } else if (titleTooShort) {
    step2ValidationMessage = `⚠️ ${t("featureRequest", "validationTitleOnly")}`;
  } else if (descTooShort) {
    step2ValidationMessage = `⚠️ ${t("featureRequest", "validationDescOnly")}`;
  } else if (emailError) {
    step2ValidationMessage = `⚠️ ${t("featureRequest", "validationEmailFix")}`;
  }

  const canProceedCurrentStep = step === 1 ? canProceedStep1 : canProceedStep2;

  return {
    canProceedStep1,
    canProceedStep2,
    backButtonUsesClose,
    backButtonLabel,
    step2ValidationMessage,
    canProceedCurrentStep,
  };
}

function FeatureRequestProgressSteps({ t, step }) {
  return (
    <>
      <div className="flex items-center mt-6">
        {[1, 2, 3].map((s, index) => (
          <div key={s} className="flex items-center flex-1">
            <div
              className={`flex items-center justify-center w-8 h-8 rounded-full font-bold text-sm flex-shrink-0 ${
                step >= s
                  ? "bg-white text-purple-600"
                  : "bg-white/30 text-white"
              }`}
            >
              {step > s ? "✓" : s}
            </div>
            {index < 2 && (
              <div
                className={`flex-1 h-1 mx-2 rounded ${
                  step > s ? "bg-white" : "bg-white/30"
                }`}
              ></div>
            )}
          </div>
        ))}
      </div>
      <div className="flex text-xs text-purple-100 mt-2">
        <span className="flex-1 text-center">
          {t("featureRequest", "step1Label")}
        </span>
        <span className="flex-1 text-center">
          {t("featureRequest", "step2Label")}
        </span>
        <span className="flex-1 text-center">
          {t("featureRequest", "step3Label")}
        </span>
      </div>
    </>
  );
}

function FeatureRequestHeader({ t, step, onClose }) {
  return (
    <div className="bg-gradient-to-r from-purple-600 to-indigo-600 text-white px-6 py-5">
      <HeaderCloseSlot
        close={
          <button
            onClick={onClose}
            className="grid h-11 w-11 shrink-0 place-items-center text-white/80 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
            aria-label={t("featureRequest", "closeAriaLabel")}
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
                d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
              />
            </svg>
          </div>
          <div className="min-w-0">
            <h2 id="feature-request-title" className="text-2xl font-bold">
              💡 {t("featureRequest", "title")}
            </h2>
            <p className="text-purple-100 text-sm">
              {t("featureRequest", "subtitle")}
            </p>
          </div>
        </div>
      </HeaderCloseSlot>

      {/* Progress Steps */}
      <FeatureRequestProgressSteps t={t} step={step} />
    </div>
  );
}

function FeatureRequestFooter({
  t,
  step,
  backButtonHandler,
  backButtonLabel,
  canProceedStep2,
  step2ValidationMessage,
  canProceedCurrentStep,
  handleGenerateReport,
  setStep,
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
        <div className="flex flex-col items-end gap-1">
          {step === 2 && !canProceedStep2 && (
            <p className="text-xs text-red-500 dark:text-red-400">
              {step2ValidationMessage}
            </p>
          )}
          <button
            onClick={() =>
              step === 2 ? handleGenerateReport() : setStep(step + 1)
            }
            disabled={!canProceedCurrentStep}
            className={`min-h-[44px] px-6 py-2 rounded-lg font-semibold transition-all ${
              canProceedCurrentStep
                ? "bg-purple-600 text-white hover:bg-purple-700"
                : "bg-gray-300 text-gray-500 cursor-not-allowed"
            }`}
          >
            {step === 2
              ? `${t("featureRequest", "generateRequestButton")} →`
              : `${t("common", "next")} →`}
          </button>
        </div>
      ) : (
        <button
          onClick={onClose}
          className="min-h-[44px] px-6 py-2 bg-green-700 text-white rounded-lg font-semibold hover:bg-green-800 transition-colors"
        >
          {t("featureRequest", "doneButton")}
        </button>
      )}
    </div>
  );
}

function FeatureRequestPriorityField({ t, formData, handleInputChange }) {
  return (
    <div role="group" aria-labelledby="feature-request-priority-label">
      <p
        id="feature-request-priority-label"
        className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
      >
        {t("featureRequest", "priorityLabel")}{" "}
        <span className="text-red-500">*</span>
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {PRIORITY_LEVEL_KEYS.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={formData.priority === key}
            onClick={() => handleInputChange("priority", key)}
            className={`p-3 rounded-lg border-2 text-left transition-all ${
              formData.priority === key
                ? "border-purple-500 bg-purple-50 dark:bg-purple-900/30"
                : "border-gray-200 dark:border-gray-600 hover:border-purple-300"
            }`}
          >
            <div className="flex items-center gap-2">
              <span className="text-lg">{PRIORITY_EMOJIS[key]}</span>
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                {t("featureRequest", `priority${key}Label`)}
              </span>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              {t("featureRequest", `priority${key}Desc`)}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
}

function FeatureRequestStep1({ step, t, formData, handleInputChange }) {
  if (step !== 1) return null;
  return (
    <div className="space-y-6">
      <div className="bg-purple-50 dark:bg-purple-900/30 border border-purple-200 dark:border-purple-700 rounded-lg p-4">
        <p className="text-sm text-purple-800 dark:text-purple-200">
          <strong>💡 {t("featureRequest", "ideasMatterTitle")}</strong>{" "}
          {t("featureRequest", "ideasMatterText")}
        </p>
      </div>

      {/* Category Selection */}
      <div>
        <label
          htmlFor="feature-request-category"
          className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
        >
          {t("featureRequest", "categoryLabel")}{" "}
          <span className="text-red-500">*</span>
        </label>
        <select
          id="feature-request-category"
          value={formData.category}
          onChange={(e) => handleInputChange("category", e.target.value)}
          className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-purple-500 focus:border-transparent"
        >
          <option value="">
            {t("featureRequest", "selectCategoryPlaceholder")}
          </option>
          {FEATURE_CATEGORY_KEYS.map((key) => (
            <option key={key} value={key}>
              {t("featureRequest", `category${key}`)}
            </option>
          ))}
        </select>
      </div>

      {/* Related Module */}
      <div>
        <label
          htmlFor="feature-request-module"
          className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
        >
          {t("featureRequest", "relatedModuleLabel")}
        </label>
        <select
          id="feature-request-module"
          value={formData.module}
          onChange={(e) => handleInputChange("module", e.target.value)}
          className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-purple-500 focus:border-transparent"
        >
          {APP_MODULE_KEYS.map((key) => (
            <option key={key} value={key}>
              {t("featureRequest", `module${key}`)}
            </option>
          ))}
        </select>
      </div>

      {/* Priority */}
      <FeatureRequestPriorityField
        t={t}
        formData={formData}
        handleInputChange={handleInputChange}
      />
    </div>
  );
}

function FeatureRequestTitleField({ t, formData, handleInputChange }) {
  return (
    <div>
      <label
        htmlFor="feature-request-title-input"
        className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
      >
        {t("featureRequest", "featureTitleLabel")}{" "}
        <span className="text-red-500">*</span>
      </label>
      <input
        id="feature-request-title-input"
        type="text"
        value={formData.title}
        onChange={(e) => handleInputChange("title", e.target.value)}
        placeholder={t("featureRequest", "featureTitlePlaceholder")}
        maxLength={100}
        className={`w-full px-4 py-3 border rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-purple-500 focus:border-transparent ${
          formData.title.trim().length > 0 && formData.title.trim().length < 5
            ? "border-red-400 dark:border-red-500"
            : "border-gray-300 dark:border-gray-600"
        }`}
      />
      <p
        className={`text-xs mt-1 ${_charCountClass(formData.title.trim().length, 5)}`}
      >
        {formData.title.trim().length >= 5
          ? `✓ ${formData.title.length}/100 ${t("featureRequest", "characters")}`
          : `${formData.title.trim().length}/5 ${t("featureRequest", "minCharsRequired")}`}
      </p>
    </div>
  );
}

function FeatureRequestDescriptionField({ t, formData, handleInputChange }) {
  return (
    <div>
      <label
        htmlFor="feature-request-description"
        className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
      >
        {t("featureRequest", "describeIdeaLabel")}{" "}
        <span className="text-red-500">*</span>
      </label>
      <textarea
        id="feature-request-description"
        value={formData.description}
        onChange={(e) => handleInputChange("description", e.target.value)}
        placeholder={t("featureRequest", "describeIdeaPlaceholder")}
        rows={4}
        className={`w-full px-4 py-3 border rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-purple-500 focus:border-transparent resize-none ${
          formData.description.trim().length > 0 &&
          formData.description.trim().length < 20
            ? "border-red-400 dark:border-red-500"
            : "border-gray-300 dark:border-gray-600"
        }`}
      />
      <p
        className={`text-xs mt-1 ${_charCountClass(formData.description.trim().length, 20)}`}
      >
        {formData.description.trim().length >= 20
          ? `✓ ${formData.description.trim().length} ${t("featureRequest", "characters")}`
          : `${formData.description.trim().length}/20 ${t("featureRequest", "minCharsRequired")}`}
      </p>
    </div>
  );
}

function FeatureRequestProblemSolvedField({ t, formData, handleInputChange }) {
  return (
    <div>
      <label
        htmlFor="feature-request-problem"
        className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
      >
        {t("featureRequest", "problemSolvedLabel")}
      </label>
      <textarea
        id="feature-request-problem"
        value={formData.problemSolved}
        onChange={(e) => handleInputChange("problemSolved", e.target.value)}
        placeholder={t("featureRequest", "problemSolvedPlaceholder")}
        rows={3}
        className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-purple-500 focus:border-transparent resize-none"
      />
    </div>
  );
}

function FeatureRequestProposedSolutionField({
  t,
  formData,
  handleInputChange,
}) {
  return (
    <div>
      <label
        htmlFor="feature-request-solution"
        className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
      >
        {t("featureRequest", "proposedSolutionLabel")}
      </label>
      <textarea
        id="feature-request-solution"
        value={formData.proposedSolution}
        onChange={(e) => handleInputChange("proposedSolution", e.target.value)}
        placeholder={t("featureRequest", "proposedSolutionPlaceholder")}
        rows={3}
        className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-purple-500 focus:border-transparent resize-none"
      />
    </div>
  );
}

function FeatureRequestAlternativesField({ t, formData, handleInputChange }) {
  return (
    <div>
      <label
        htmlFor="feature-request-alternatives"
        className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
      >
        {t("featureRequest", "alternativesLabel")}
      </label>
      <textarea
        id="feature-request-alternatives"
        value={formData.alternativesConsidered}
        onChange={(e) =>
          handleInputChange("alternativesConsidered", e.target.value)
        }
        placeholder={t("featureRequest", "alternativesPlaceholder")}
        rows={2}
        className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-purple-500 focus:border-transparent resize-none"
      />
    </div>
  );
}

function FeatureRequestAdditionalContextField({
  t,
  formData,
  handleInputChange,
}) {
  return (
    <div>
      <label
        htmlFor="feature-request-context"
        className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2"
      >
        {t("featureRequest", "additionalContextLabel")}
      </label>
      <textarea
        id="feature-request-context"
        value={formData.additionalContext}
        onChange={(e) => handleInputChange("additionalContext", e.target.value)}
        placeholder={t("featureRequest", "additionalContextPlaceholder")}
        rows={2}
        className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-purple-500 focus:border-transparent resize-none"
      />
    </div>
  );
}

function FeatureRequestPrivacySection({
  t,
  formData,
  handleInputChange,
  emailError,
}) {
  return (
    <div className="bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-700 rounded-lg p-4 space-y-4">
      <h4 className="text-sm font-semibold text-purple-800 dark:text-purple-200 flex items-center gap-2">
        <span>🔒</span> {t("featureRequest", "privacyTrackingTitle")}
      </h4>

      {/* Save to My Tickets */}
      {/* eslint-disable-next-line jsx-a11y/label-has-associated-control */}
      <label className="flex items-start gap-3 cursor-pointer">
        <input
          type="checkbox"
          checked={formData.saveToMyTickets}
          onChange={(e) =>
            handleInputChange("saveToMyTickets", e.target.checked)
          }
          className="mt-1 w-4 h-4 text-purple-600 rounded focus:ring-purple-500"
        />
        <div>
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
            {t("featureRequest", "saveToMyTicketsLabel")}
          </span>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {t("featureRequest", "saveToMyTicketsDesc")}
          </p>
        </div>
      </label>

      {/* Optional Email */}
      <div>
        <label
          htmlFor="feature-request-email"
          className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1"
        >
          {t("featureRequest", "emailOptionalLabel")}
        </label>
        <input
          id="feature-request-email"
          type="email"
          autoComplete="email"
          value={formData.veteranEmail}
          onChange={(e) => handleInputChange("veteranEmail", e.target.value)}
          placeholder="email@example.com"
          className={`w-full px-3 py-2 border rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-purple-500 focus:border-transparent text-sm ${
            emailError
              ? "border-red-500 dark:border-red-400"
              : "border-gray-300 dark:border-gray-600"
          }`}
        />
        {emailError ? (
          <p className="text-xs text-red-600 dark:text-red-400 mt-1 flex items-center gap-1">
            <span>⚠️</span> {emailError}
          </p>
        ) : (
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 italic">
            {t("featureRequest", "emailPrivacyNote")}
          </p>
        )}
      </div>
    </div>
  );
}

function FeatureRequestStep2({
  step,
  t,
  formData,
  handleInputChange,
  emailError,
}) {
  if (step !== 2) return null;
  return (
    <div className="space-y-6">
      <FeatureRequestTitleField
        t={t}
        formData={formData}
        handleInputChange={handleInputChange}
      />

      <FeatureRequestDescriptionField
        t={t}
        formData={formData}
        handleInputChange={handleInputChange}
      />

      <FeatureRequestProblemSolvedField
        t={t}
        formData={formData}
        handleInputChange={handleInputChange}
      />

      <FeatureRequestProposedSolutionField
        t={t}
        formData={formData}
        handleInputChange={handleInputChange}
      />

      <FeatureRequestAlternativesField
        t={t}
        formData={formData}
        handleInputChange={handleInputChange}
      />

      <FeatureRequestAdditionalContextField
        t={t}
        formData={formData}
        handleInputChange={handleInputChange}
      />

      <FeatureRequestPrivacySection
        t={t}
        formData={formData}
        handleInputChange={handleInputChange}
        emailError={emailError}
      />
    </div>
  );
}

function FeatureRequestRoadmapCta({ onClose, onOpenRoadmap }) {
  if (!onOpenRoadmap) return null;
  return (
    <div className="mt-6 pt-4 border-t border-green-200 dark:border-green-700">
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
        🗺️ See what is being built and vote on features:
      </p>
      <button
        onClick={() => {
          onClose();
          onOpenRoadmap();
        }}
        className="inline-flex min-h-[44px] items-center gap-2 px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg font-medium transition-colors"
      >
        <svg
          className="w-4 h-4"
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
        View Community Roadmap
      </button>
    </div>
  );
}

function FeatureRequestReviewView({
  generatedReport,
  subject,
  onOpenEmail,
  onClose,
  onOpenRoadmap,
}) {
  return (
    <>
      <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
        Your request is ready. The text below is exactly what will go in the
        email.
      </p>

      <div>
        <label
          htmlFor="feature-request-email-text"
          className="mb-2 block text-sm font-semibold text-gray-700 dark:text-gray-300"
        >
          Full text of your email
        </label>
        <textarea
          id="feature-request-email-text"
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

      <FeatureRequestRoadmapCta
        onClose={onClose}
        onOpenRoadmap={onOpenRoadmap}
      />
    </>
  );
}

function FeatureRequestStep3({
  step,
  generatedReport,
  subject,
  onOpenEmail,
  onClose,
  onOpenRoadmap,
}) {
  if (step !== 3) return null;
  return (
    <div className="space-y-4">
      <FeatureRequestReviewView
        generatedReport={generatedReport}
        subject={subject}
        onOpenEmail={onOpenEmail}
        onClose={onClose}
        onOpenRoadmap={onOpenRoadmap}
      />
    </div>
  );
}

function FeatureRequestModal({ s }) {
  const {
    onClose,
    onOpenRoadmap,
    step,
    setStep,
    formData,
    emailError,
    generatedReport,
    subject,
    t,
    handleInputChange,
    handleGenerateReport,
    handleOpenEmail,
    backButtonHandler,
    backButtonLabel,
    canProceedStep2,
    step2ValidationMessage,
    canProceedCurrentStep,
  } = s;

  return (
    <ResponsiveModal
      isOpen
      onClose={onClose}
      size="lg"
      zIndex={100}
      labelledBy="feature-request-title"
      footer={
        <FeatureRequestFooter
          t={t}
          step={step}
          backButtonHandler={backButtonHandler}
          backButtonLabel={backButtonLabel}
          canProceedStep2={canProceedStep2}
          step2ValidationMessage={step2ValidationMessage}
          canProceedCurrentStep={canProceedCurrentStep}
          handleGenerateReport={handleGenerateReport}
          setStep={setStep}
          onClose={onClose}
        />
      }
      header={<FeatureRequestHeader t={t} step={step} onClose={onClose} />}
    >
      <FeatureRequestStep1
        step={step}
        t={t}
        formData={formData}
        handleInputChange={handleInputChange}
      />

      <FeatureRequestStep2
        step={step}
        t={t}
        formData={formData}
        handleInputChange={handleInputChange}
        emailError={emailError}
      />

      <FeatureRequestStep3
        step={step}
        generatedReport={generatedReport}
        subject={subject}
        onOpenEmail={handleOpenEmail}
        onClose={onClose}
        onOpenRoadmap={onOpenRoadmap}
      />
    </ResponsiveModal>
  );
}

function FeatureRequest({ onClose, appState = {}, onOpenRoadmap }) {
  const { t } = useLanguage();

  const [step, setStep] = useState(1);
  const [generatedReport, setGeneratedReport] = useState("");
  const [featureId, setFeatureId] = useState("");
  const [emailError, setEmailError] = useState("");

  // Form state
  const [formData, setFormData] = useState({
    module: appState.currentModule || "GENERAL",
    category: "",
    priority: null,
    title: "",
    description: "",
    problemSolved: "",
    proposedSolution: "",
    alternativesConsidered: "",
    additionalContext: "",
    saveToMyTickets: true, // Save to My Packet for tracking
    veteranEmail: "", // Optional email for follow-up
  });

  // Generate feature ID on mount
  useEffect(() => {
    setFeatureId(generateFeatureId());
  }, []);

  const handleInputChange = (field, value) =>
    _updateFormField(field, value, { setFormData, setEmailError, t });

  const handleGenerateReport = () => {
    setGeneratedReport(_formatFeatureRequest(formData, featureId, t));
    setStep(3);
  };

  const savedLocally = useRef(false);
  const handleOpenEmail = () => {
    if (!formData.saveToMyTickets || savedLocally.current) return;
    savedLocally.current = true;
    _saveFeatureRequestLocally(featureId, formData);
  };

  const derived = _computeFeatureRequestDerivedState(
    step,
    formData,
    emailError,
    t,
  );
  const backButtonHandler = derived.backButtonUsesClose
    ? onClose
    : () => setStep(step - 1);

  return (
    <FeatureRequestModal
      s={{
        onClose,
        onOpenRoadmap,
        step,
        setStep,
        formData,
        emailError,
        generatedReport,
        subject: _requestSubject(formData, featureId, t),
        t,
        handleInputChange,
        handleGenerateReport,
        handleOpenEmail,
        backButtonHandler,
        backButtonLabel: derived.backButtonLabel,
        canProceedStep2: derived.canProceedStep2,
        step2ValidationMessage: derived.step2ValidationMessage,
        canProceedCurrentStep: derived.canProceedCurrentStep,
      }}
    />
  );
}

export default FeatureRequest;
