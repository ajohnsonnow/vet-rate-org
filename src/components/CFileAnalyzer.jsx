/**
 * Vet-Rate.org - C-File Analyzer Component
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * The "Kill Shot" feature - Client-side C-File analysis that competitors charge $500+ for
 * Analyzes veteran claims files locally using AI to identify evidence and claim opportunities
 */

import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import { useLanguage } from "../contexts/LanguageContext";
import ResponsiveModal from "./common/ResponsiveModal";
import HeaderCloseSlot from "./common/HeaderCloseSlot";
import { formatFileSize } from "../utils/pdfExtractor";
import { isPdfFile } from "../utils/fileTypeGuards";
import SystemRequirementsNotice from "./SystemRequirementsNotice";
import FormationTourReview from "./FormationTourReview";
import useFormationTourReview from "../hooks/useFormationTourReview";
import {
  documentTourItems,
  firstTourProblem,
  savedTourSnapshot,
} from "../utils/formationTours";
import { PlainDocumentError } from "../utils/fileReadFailure";
import {
  processFormationDocument,
  persistFormationDocument,
  stripIdentifiersFromFormationResult,
  DocumentPersistIncompleteError,
  PROCESSING_STATES,
} from "../utils/musterCallProcessor";
import { describePersistIncomplete } from "../utils/persistIncompleteMessage";
import {
  analyzeCFile,
  getCFilePrivacyDisclosure,
} from "../utils/cfileAnalyzer";
import { isAnyAIAvailable, getAIStatus } from "../utils/unifiedAIService";
import { AIStatusBadge } from "./AIModeSelector";
import { LLMRecommendationBadge } from "./LLMRecommendation";
import SmartAILoadButton from "./SmartAILoadButton";
import ReportBugLink from "./ReportBugLink";
import { mergeAnalysisIntoVkb } from "../utils/veteranContextProvider";
import { planCFileSave } from "../utils/cfileSavePlan";
import { convergeTimelineStoreWithVKB } from "../utils/timelineStoreSync";
import { getStorageStats } from "../utils/storage";
import { getPacketIndex } from "../utils/myPacketManager";

// Sub-components for the dashboard
import CFileTimeline from "./CFileTimeline";
import CFileClaimsCards from "./CFileClaimsCards";
import CFileSemanticSearch from "./CFileSemanticSearch";
import DocumentReadingNotices from "./musterCall/DocumentReadingNotices";
import { getReadingNotices } from "../utils/readingNotices";

// Reading the file writes nothing (deferPersist): the veteran decides on the
// results screen, and name, date of birth and VA file and claim numbers are
// never part of what is saved (omitIdentifiers).
export async function _extractTextForAnalysis(file, ctx, options) {
  const musterResult = await processFormationDocument(
    file,
    (progress) => {
      // Map MusterCall progress events → CFileAnalyzer UI state
      if (progress.state === PROCESSING_STATES.EXTRACTING) {
        ctx.setExtractionProgress({
          current: progress.currentPage || 0,
          total: progress.totalPages || 0,
        });
        if (progress.message) ctx.setProcessingStage(progress.message);
      }
    },
    { ...options, deferPersist: true, omitIdentifiers: true },
  );

  // Normalise to the shape the rest of handleConsentAndProcess expects
  const extractionResult = {
    text: musterResult.text || "",
    hasText: (musterResult.text || "").trim().length > 100,
    totalPages: musterResult.pageCount || 1,
    totalCharacters: (musterResult.text || "").length,
    avgCharsPerPage: musterResult.text
      ? Math.round(musterResult.text.length / (musterResult.pageCount || 1))
      : 0,
    method: musterResult.method || "ocr",
    ocrUsed: musterResult.ocrUsed ?? true,
    confidence: musterResult.confidence ?? null,
    coverageNote: musterResult.coverageNote ?? null,
    pagesOCRd: musterResult.pagesOCRd ?? null,
    pagesBlank: musterResult.pagesBlank ?? [],
    pagesSkipped: musterResult.pagesSkipped ?? [],
    pagesFailed: musterResult.pagesFailed ?? [],
    deferredResult: musterResult,
  };

  if (!extractionResult.hasText) {
    ctx.setError(
      `Unable to extract text from this document (${extractionResult.avgCharsPerPage} chars/page avg). ` +
        `The file may be corrupted or an unsupported scan format.`,
    );
    ctx.setIsProcessing(false);
    return null;
  }

  ctx.setExtractedText(extractionResult);
  return extractionResult;
}

async function _runAiAnalysis(extractionResult, ctx) {
  const result = await analyzeCFile(
    null, // API key handled by unified AI service
    extractionResult.text,
    (status, progressData) => {
      ctx.setProcessingStage(status);
      // Handle multi-chunk progress data
      if (progressData) {
        ctx.setChunkProgress({
          current: progressData.current || 0,
          total: progressData.total || 0,
          phase: progressData.phase || "",
          startPage: progressData.startPage || 0,
          endPage: progressData.endPage || 0,
        });
      }
    },
    ctx.abortControllerRef.current, // Pass abort controller
  );

  ctx.setAnalysisResult(result.analysis);
  ctx.setAnalysisMetadata(result.metadata);
  ctx.setProcessingStage("");

  return result;
}

async function _checkStorageQuota(extractionResult, result, ctx) {
  // Storage-quota pre-flight: warn when the remaining quota looks too
  // small for the payload, but still attempt the save
  try {
    const stats = await getStorageStats();
    const estimatedPayloadBytes =
      (extractionResult.text?.length || 0) * 2 +
      JSON.stringify(result.analysis || {}).length;
    const remaining = (stats.quotaLimit || 0) - (stats.quotaUsage || 0);
    if (
      stats.quotaLimit > 0 &&
      (remaining < 50 * 1024 * 1024 || remaining < estimatedPayloadBytes * 2)
    ) {
      ctx.setStorageWarning(
        `Browser storage is nearly full (${stats.quotaUsageMB} MB used of ${stats.quotaLimitMB} MB available). ` +
          `Saving this analysis may fail or may not persist. Consider exporting your packet as a backup or freeing up space.`,
      );
    }
  } catch (quotaErr) {
    console.warn("Storage quota pre-flight failed:", quotaErr);
  }
}

// Filed once, under the document's real type, and only after the veteran chose
// to save. Both stores key a document on its name and size and the merges skip
// what is already there, so saving again or analysing the same file again adds
// nothing new. A service period in the document that matches a saved one is
// written only as the veteran chose (tourChoices); without a choice nothing is
// written and the save fails with a plain message.
export async function _saveCFileToRecords(
  extractionResult,
  analysis,
  ticked = [],
  tourChoices = {},
) {
  const plan = planCFileSave(analysis, extractionResult, { ticked });
  const filed = stripIdentifiersFromFormationResult(
    extractionResult.deferredResult,
  );
  const tourProblem = firstTourProblem(
    documentTourItems(filed.filename, filed),
    tourChoices,
    savedTourSnapshot(),
  );
  if (tourProblem) throw new PlainDocumentError(tourProblem);
  const filedTours = await persistFormationDocument(
    { name: filed.filename, size: filed.size },
    filed,
    { tourChoices },
  );
  const tourNotices = filedTours?.notices ?? [];
  try {
    await _mergeFiledCFile(filed, plan);
  } catch (err) {
    throw Object.assign(err ?? new Error("Save failed"), { tourNotices });
  }
  return { tourNotices };
}

async function _mergeFiledCFile(filed, plan) {
  const packetIndex = await getPacketIndex();
  const filedRecord = packetIndex.find(
    (entry) =>
      entry.fileName === filed.filename &&
      (entry.fileSize || 0) === (filed.size || 0),
  );
  await mergeAnalysisIntoVkb({
    toolName: "C-File Analyzer",
    vkbMergeData: plan.vkbMergeData,
    sourceDocumentId: filedRecord?.id ?? null,
  });
  await convergeTimelineStoreWithVKB({
    onlyIfStoreHasEvents: true,
    cfileDocumentIds: filedRecord?.id ? [filedRecord.id] : [],
  });
}

const SAVE_IDLE = {
  phase: "idle",
  message: "",
  saves: 0,
  tries: 0,
  notices: [],
};

function _describeSaveFailure(err, fileName) {
  if (err instanceof DocumentPersistIncompleteError) {
    return describePersistIncomplete(fileName, "Save to my records", err);
  }
  if (err instanceof PlainDocumentError) return err.message;
  return "Saving did not finish. Nothing was lost. Choose Save to my records to try again.";
}

// Nothing is written until the veteran chooses this: it says what will be
// kept, and closing the tool without it leaves the stored data as it was.
function SavePlanLists({ plan, ticked, onToggle }) {
  return (
    <div className="mt-2 text-sm text-blue-900 dark:text-blue-100">
      <p className="font-medium">Conditions saved ({plan.conditions.length})</p>
      <ul className="list-disc pl-5" data-testid="cfile-save-conditions">
        {plan.conditions.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
      {plan.leftOut.length > 0 && (
        <fieldset data-testid="cfile-save-left-out" className="mt-2">
          <legend className="font-medium">
            Not recognised as a condition ({plan.leftOut.length}), left out
            unless you tick it
          </legend>
          {plan.leftOut.map((item) => (
            <label
              key={item.key}
              className="flex items-center gap-2 min-h-[44px]"
            >
              <input
                type="checkbox"
                checked={ticked.includes(item.key)}
                onChange={() => onToggle(item.key)}
              />
              <span>{item.name}</span>
            </label>
          ))}
        </fieldset>
      )}
      <p className="mt-2 font-medium">
        Timeline events saved ({plan.timeline.length})
      </p>
      <ul className="list-disc pl-5" data-testid="cfile-save-timeline">
        {plan.timeline.map((e, i) => (
          <li key={`${e.date}|${e.eventType}|${i}`}>
            {e.date || "no date found"}: {e.description}
          </li>
        ))}
      </ul>
      {plan.timelineLeftOut.length > 0 && (
        <>
          <p className="mt-2 font-medium">
            Timeline events left out ({plan.timelineLeftOut.length})
          </p>
          <ul
            className="list-disc pl-5"
            data-testid="cfile-save-timeline-left-out"
          >
            {plan.timelineLeftOut.map((e, i) => (
              <li key={`${e.date}|${e.description}|${i}`}>
                {e.date || "no date"}: {e.description || "no description"}. Left
                out: {e.reason}.
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

const NO_TICKS = [];

function SaveTourNotices({ status }) {
  if (status.notices.length === 0) return null;
  return (
    <ul
      role="status"
      data-testid="cfile-save-tour-notices"
      className="mt-2 list-disc pl-5 text-sm text-blue-900 dark:text-blue-100"
    >
      {status.notices.map((notice) => (
        <li key={notice}>{notice}</li>
      ))}
    </ul>
  );
}

// A service period that matches a saved one needs the veteran's choice first;
// the panel beside it says what is missing.
async function _runSave({ review, setStatus, save, fileName }) {
  if (review.check()) return;
  setStatus((s) => ({ ...s, phase: "saving", message: "", notices: [] }));
  try {
    const { tourNotices } = await save();
    setStatus((s) => ({
      phase: "saved",
      message: "",
      saves: s.saves + 1,
      tries: s.tries + 1,
      notices: tourNotices,
    }));
  } catch (err) {
    console.warn("C-File save did not finish:", err?.name);
    setStatus((s) => ({
      ...s,
      phase: "error",
      message: _describeSaveFailure(err, fileName),
      tries: s.tries + 1,
      notices: err?.tourNotices ?? [],
    }));
  }
}

export function CFileSaveToRecords({ file, extractedText, analysisResult }) {
  const [status, setStatus] = useState(SAVE_IDLE);
  const [ticked, setTicked] = useState(NO_TICKS);
  useEffect(() => {
    setStatus(SAVE_IDLE);
    setTicked(NO_TICKS);
  }, [analysisResult, extractedText]);
  const plan = useMemo(
    () => planCFileSave(analysisResult, extractedText, { ticked }),
    [analysisResult, extractedText, ticked],
  );
  const toggleTick = useCallback(
    (key) =>
      setTicked((cur) =>
        cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key],
      ),
    [],
  );
  const fileName = file?.name || "this document";
  const review = useFormationTourReview(
    fileName,
    extractedText?.deferredResult &&
      stripIdentifiersFromFormationResult(extractedText.deferredResult),
    status.tries,
  );

  const handleSave = () =>
    _runSave({
      review,
      setStatus,
      fileName,
      save: () =>
        _saveCFileToRecords(
          extractedText,
          analysisResult,
          ticked,
          review.choices,
        ),
    });

  return (
    <section
      className="mb-6 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/30 p-4"
      data-testid="cfile-save-to-records"
      aria-label="Save to my records"
      data-saves={status.saves}
    >
      <p className="text-sm text-blue-900 dark:text-blue-100">
        {status.saves > 0
          ? "Saved to your records on this device."
          : "Nothing has been saved yet."}{" "}
        Saving keeps the conditions and timeline events listed below, the
        summary, exposures and action items the analysis wrote, any service
        periods, awards, deployments and ratings found in the document, and the
        document "{fileName}" in your Knowledge Base and My Packet. Saving again
        replaces the events earlier saved from this document, so none is
        repeated. The text the analysis wrote can repeat details from the
        document. Your name, date of birth, VA file number and claim number are
        not saved as fields. Closing this screen without saving keeps nothing.
      </p>
      <SavePlanLists plan={plan} ticked={ticked} onToggle={toggleTick} />
      <FormationTourReview review={review} />
      <SaveTourNotices status={status} />
      {status.phase === "error" && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
          {status.message}
        </p>
      )}
      <button
        type="button"
        onClick={handleSave}
        disabled={status.phase === "saving"}
        aria-busy={status.phase === "saving"}
        className="mt-3 min-h-[44px] px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg font-medium transition-colors"
      >
        {status.phase === "saving" ? "Saving..." : "Save to my records"}
      </button>
    </section>
  );
}

async function _runConsentAndProcess(file, t, ctx, options = {}) {
  ctx.setHasConsented(true);
  ctx.setShowPrivacyConsent(false);
  ctx.setIsProcessing(true);
  ctx.setError(null);
  ctx.setStorageWarning(null);
  ctx.setChunkProgress({
    current: 0,
    total: 0,
    phase: "",
    startPage: 0,
    endPage: 0,
  });

  // Create abort controller
  ctx.abortControllerRef.current = new AbortController();

  try {
    // Stage 1: (processFormationDocument accepts the File directly - no pre-read needed)

    // Stage 2: Extract text - route through MusterCall pipeline for full
    // Tesseract OCR support (handles scanned / image-only PDFs)
    ctx.setProcessingStage(t("cfileAnalyzer", "extractingText"));
    const extractionResult = await _extractTextForAnalysis(file, ctx, options);
    if (!extractionResult) return;

    // Stage 3: Analyze with AI (uses unified AI service with automatic chunking)
    ctx.setProcessingStage(t("cfileAnalyzer", "analyzingWithAi"));
    const result = await _runAiAnalysis(extractionResult, ctx);

    await _checkStorageQuota(extractionResult, result, ctx);
  } catch (err) {
    console.error("Analysis error:", err);
    console.error("Error stack:", err.stack);
    console.error("Error details:", {
      message: err.message,
      name: err.name,
      cause: err.cause,
    });

    // Check if it was a cancellation
    if (err.message === "Analysis cancelled by user") {
      ctx.setError("Analysis stopped by user");
    } else {
      // Provide detailed error message
      const errorMessage =
        err.message || err.toString() || t("cfileAnalyzer", "analysisError");
      ctx.setError(errorMessage);
    }
  } finally {
    ctx.setIsProcessing(false);
    ctx.abortControllerRef.current = null;
  }
}

// D19-2: a result with zero potential claims is not a completed analysis
// with nothing interesting to report - it is the off-device fallback (or,
// in principle, a real AI pass) finding nothing at all, which must never be
// labeled "Analysis Complete". The off-device fallback (cfileAnalyzer.js's
// _buildOffDeviceFallbackResult) always writes a non-empty summary - even
// its "found nothing" summary says so in prose - so a blank-summary check
// can never fire for that path. metadata.foundNothing is the fallback's own
// authoritative signal and takes priority; the summary/claims heuristic
// only covers paths (e.g. a real AI pass) that never set that field.
function _cfileFoundNothing(analysisResult, analysisMetadata) {
  if (typeof analysisMetadata?.foundNothing === "boolean") {
    return analysisMetadata.foundNothing;
  }
  return (
    (analysisResult?.potential_claims?.length || 0) === 0 &&
    !analysisResult?.summary?.trim()
  );
}

export function CFileDashboardHeader({
  t,
  file,
  extractedText,
  analysisMetadata,
  analysisResult,
  onReset,
}) {
  const foundNothing = _cfileFoundNothing(analysisResult, analysisMetadata);
  return (
    <div
      className={`bg-gradient-to-r rounded-xl p-6 mb-6 text-white ${
        foundNothing
          ? "from-amber-500 to-orange-600"
          : "from-green-500 to-emerald-600"
      }`}
    >
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            {foundNothing
              ? `⚠️ ${t("cfileAnalyzer", "analysisNoFindings")}`
              : `✅ ${t("cfileAnalyzer", "analysisComplete")}`}
          </h2>
          <p className="mt-1 opacity-90">
            {file?.name} • {extractedText?.totalPages}{" "}
            {t("cfileAnalyzer", "pagesAnalyzed")} •{" "}
            {extractedText?.totalCharacters?.toLocaleString()}{" "}
            {t("cfileAnalyzer", "charactersExtracted")}
          </p>
          {/* Multi-chunk indicator */}
          {analysisMetadata?.chunksProcessed > 1 && (
            <p className="mt-1 text-sm opacity-75 flex items-center gap-2">
              📦{" "}
              {t("cfileAnalyzer", "processedInChunks").replace(
                "{count}",
                analysisMetadata.chunksProcessed,
              )}
              {analysisMetadata.aiMode && (
                <span className="px-2 py-0.5 bg-white/20 rounded text-xs">
                  {analysisMetadata.aiMode}
                </span>
              )}
            </p>
          )}
        </div>
        <button
          onClick={onReset}
          className="px-4 py-2 bg-white/20 hover:bg-white/30 rounded-lg font-medium transition-colors"
        >
          {t("cfileAnalyzer", "analyzeAnotherFile")}
        </button>
      </div>
    </div>
  );
}

// How completely the document was read: blank pages, OCR'd pages, and any
// scanned pages that were not read, with a real action to read the rest.
export function CFileReadCoverage({ extractedText, onReadRemainingPages }) {
  const { coverageNote, pagesNotRead } = getReadingNotices(extractedText);
  if (!coverageNote) return null;
  const hasSkipped = (extractedText.pagesSkipped?.length || 0) > 0;
  return (
    <div className="mb-6 space-y-2" data-testid="cfile-read-coverage">
      <DocumentReadingNotices
        coverageNote={coverageNote}
        pagesNotRead={pagesNotRead}
      />
      {hasSkipped && (
        <button
          type="button"
          onClick={onReadRemainingPages}
          className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-medium transition-colors"
        >
          Read remaining pages
        </button>
      )}
    </div>
  );
}

function CFileDashboardWarnings({
  analysisResult,
  analysisMetadata,
  storageWarning,
}) {
  return (
    <>
      {/* ADR-009: only an off-device AI is configured - shown when the
          built-in documented-term scan ran instead of sending the C-File
          off-device. */}
      {analysisMetadata?.offDeviceBlocked && (
        <div
          role="alert"
          className="bg-amber-50 dark:bg-amber-900/30 border-l-4 border-amber-500 p-4 mb-6 rounded-r-lg"
        >
          <div className="flex items-start gap-3">
            <span className="text-2xl">🔒</span>
            <p className="text-amber-700 dark:text-amber-300 text-sm">
              {analysisMetadata.offDeviceNotice}
            </p>
          </div>
        </div>
      )}

      {/* Partial-analysis warning - a veteran must never mistake a partial
          analysis for a complete one */}
      {analysisResult.failedChunks?.length > 0 && (
        <div
          role="alert"
          className="bg-amber-50 dark:bg-amber-900/30 border-l-4 border-amber-500 p-4 mb-6 rounded-r-lg"
        >
          <div className="flex items-start gap-3">
            <span className="text-2xl">⚠️</span>
            <div>
              <h3 className="font-bold text-amber-800 dark:text-amber-200">
                Partial analysis - {analysisResult.failedChunks.length} of{" "}
                {analysisMetadata?.totalChunks ||
                  analysisResult.failedChunks.length}{" "}
                sections could not be analyzed
              </h3>
              <p className="text-amber-700 dark:text-amber-300 text-sm mt-1">
                Pages not analyzed:{" "}
                {analysisResult.failedChunks
                  .map((fc) => `${fc.startPage}-${fc.endPage}`)
                  .join(", ")}
                . Findings from those pages are missing, so do not treat these
                results as complete. Try running the analysis again.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Storage warning */}
      {storageWarning && (
        <div
          role="alert"
          className="bg-amber-50 dark:bg-amber-900/30 border-l-4 border-amber-500 p-4 mb-6 rounded-r-lg"
        >
          <div className="flex items-start gap-3">
            <span className="text-2xl">💾</span>
            <p className="text-amber-700 dark:text-amber-300 text-sm">
              {storageWarning}
            </p>
          </div>
        </div>
      )}
    </>
  );
}

// S24: pages excluded from the AI pass by the time-budget cap. These pages
// were NOT read by the AI, but ARE in the semantic search index - so the
// veteran can still find evidence on them. Making this visible fixes the
// previous silent drop (console-only).
function CFileExcludedPagesWarning({
  analysisMetadata,
  setShowSemanticSearch,
}) {
  if ((analysisMetadata?.pagesExcludedFromAI || 0) <= 0) return null;
  return (
    <div className="bg-blue-50 dark:bg-blue-900/30 border-l-4 border-blue-500 p-4 mb-6 rounded-r-lg">
      <div className="flex items-start gap-3">
        <span className="text-2xl">🔎</span>
        <div className="flex-1">
          <h3 className="font-bold text-blue-800 dark:text-blue-200">
            {analysisMetadata.pagesExcludedFromAI} page
            {analysisMetadata.pagesExcludedFromAI === 1 ? "" : "s"} were not
            read by the AI analysis
          </h3>
          <p className="text-blue-700 dark:text-blue-300 text-sm mt-1">
            To finish in a reasonable time on your device, the AI reads the
            highest-relevance pages first. The pages above are still fully
            indexed - search your entire document by meaning to make sure
            nothing was missed.
          </p>
          {analysisMetadata?.semanticIndex?.indexed !== false && (
            <button
              onClick={() => setShowSemanticSearch(true)}
              className="mt-3 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold transition-colors"
            >
              Search the full document →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function CFileSemanticSearchPanel({
  analysisMetadata,
  showSemanticSearch,
  setShowSemanticSearch,
}) {
  if (analysisMetadata?.semanticIndex?.indexed === false) return null;
  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl p-6 mb-6 border border-gray-200 dark:border-gray-700">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold text-gray-800 dark:text-gray-200 flex items-center gap-2">
          🔎 Search your full document
        </h3>
        <button
          onClick={() => setShowSemanticSearch((v) => !v)}
          className="text-sm text-violet-600 dark:text-violet-400 hover:underline"
        >
          {showSemanticSearch ? "Hide" : "Open search"}
        </button>
      </div>
      {showSemanticSearch && (
        <div className="mt-4">
          <CFileSemanticSearch
            sessionKey={analysisMetadata?.semanticIndex?.sessionKey}
            excludedPageCount={analysisMetadata?.pagesExcludedFromAI || 0}
          />
        </div>
      )}
    </div>
  );
}

function CFileExecutiveSummary({ t, analysisResult }) {
  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl p-6 mb-6 border border-gray-200 dark:border-gray-700">
      <h3 className="text-xl font-bold text-gray-800 dark:text-gray-200 mb-3 flex items-center gap-2">
        📋 {t("cfileAnalyzer", "executiveSummary")}
      </h3>
      <p className="text-gray-700 dark:text-gray-300 text-lg leading-relaxed">
        {analysisResult.summary}
      </p>

      {analysisResult.servicePeriod && (
        <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-4">
          {analysisResult.servicePeriod.branch && (
            <div className="bg-gray-50 dark:bg-gray-700 rounded-lg p-3">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                {t("cfileAnalyzer", "branch")}
              </div>
              <div className="font-semibold text-gray-800 dark:text-gray-200">
                {analysisResult.servicePeriod.branch}
              </div>
            </div>
          )}
          {analysisResult.servicePeriod.mos && (
            <div className="bg-gray-50 dark:bg-gray-700 rounded-lg p-3">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                {t("cfileAnalyzer", "mos")}
              </div>
              <div className="font-semibold text-gray-800 dark:text-gray-200">
                {analysisResult.servicePeriod.mos}
              </div>
            </div>
          )}
          {analysisResult.servicePeriod.entryDate && (
            <div className="bg-gray-50 dark:bg-gray-700 rounded-lg p-3">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                {t("cfileAnalyzer", "entryDate")}
              </div>
              <div className="font-semibold text-gray-800 dark:text-gray-200">
                {analysisResult.servicePeriod.entryDate}
              </div>
            </div>
          )}
          {analysisResult.servicePeriod.separationDate && (
            <div className="bg-gray-50 dark:bg-gray-700 rounded-lg p-3">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                {t("cfileAnalyzer", "separationDate")}
              </div>
              <div className="font-semibold text-gray-800 dark:text-gray-200">
                {analysisResult.servicePeriod.separationDate}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CFileTabNavigation({ t, activeTab, setActiveTab, analysisResult }) {
  return (
    <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
      {[
        {
          id: "claims",
          label: `🎯 ${t("cfileAnalyzer", "tabPotentialClaims")}`,
          count: analysisResult.potential_claims?.length,
        },
        {
          id: "timeline",
          label: `📅 ${t("cfileAnalyzer", "tabTimeline")}`,
          count: analysisResult.timeline?.length,
        },
        {
          id: "exposures",
          label: `☢️ ${t("cfileAnalyzer", "tabExposures")}`,
          count: analysisResult.exposures?.length,
        },
        {
          id: "mental",
          label: `🧠 ${t("cfileAnalyzer", "tabMentalHealth")}`,
        },
        {
          id: "actions",
          label: `✅ ${t("cfileAnalyzer", "tabActionItems")}`,
          count: analysisResult.actionItems?.length,
        },
      ].map((tab) => (
        <button
          key={tab.id}
          onClick={() => setActiveTab(tab.id)}
          className={`px-4 py-2 rounded-lg font-medium whitespace-nowrap transition-colors ${
            activeTab === tab.id
              ? "bg-blue-600 text-white"
              : "bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600"
          }`}
        >
          {tab.label}
          {tab.count > 0 && (
            <span className="ml-2 px-2 py-0.5 text-xs bg-white/20 rounded-full">
              {tab.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

function CFileExposuresTab({ t, exposures }) {
  return (
    <div className="p-6">
      <h3 className="text-lg font-bold text-gray-800 dark:text-gray-200 mb-4">
        {t("cfileAnalyzer", "toxicExposures")}
      </h3>
      {exposures?.length > 0 ? (
        <div className="space-y-4">
          {exposures.map((exposure) => (
            <div
              key={exposure.type}
              className="bg-orange-50 dark:bg-orange-900/30 border border-orange-200 dark:border-orange-800 rounded-lg p-4"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h4 className="font-bold text-orange-800 dark:text-orange-200">
                    {exposure.type}
                  </h4>
                  {exposure.location && (
                    <p className="text-sm text-orange-700 dark:text-orange-300">
                      📍 {exposure.location}
                    </p>
                  )}
                  {exposure.timeframe && (
                    <p className="text-sm text-orange-700 dark:text-orange-300">
                      📅 {exposure.timeframe}
                    </p>
                  )}
                </div>
                {exposure.page_number && (
                  <span className="text-xs bg-orange-200 dark:bg-orange-800 text-orange-800 dark:text-orange-200 px-2 py-1 rounded">
                    {t("cfileAnalyzer", "page")} {exposure.page_number}
                  </span>
                )}
              </div>
              {exposure.presumptive_conditions?.length > 0 && (
                <div className="mt-3">
                  <p className="text-xs font-semibold text-orange-800 dark:text-orange-200 mb-1">
                    {t("cfileAnalyzer", "presumptiveConditions")}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {exposure.presumptive_conditions.map((condition) => (
                      <span
                        key={condition}
                        className="text-xs bg-orange-100 dark:bg-orange-800/50 text-orange-700 dark:text-orange-300 px-2 py-0.5 rounded"
                      >
                        {condition}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-gray-500 dark:text-gray-400">
          {t("cfileAnalyzer", "noExposuresFound")}
        </p>
      )}
    </div>
  );
}

function CFileMentalHealthTab({ t, mentalHealth }) {
  return (
    <div className="p-6">
      <h3 className="text-lg font-bold text-gray-800 dark:text-gray-200 mb-4">
        {t("cfileAnalyzer", "mentalHealthIndicators")}
      </h3>
      {mentalHealth && (
        <div className="space-y-4">
          {mentalHealth.diagnoses?.length > 0 && (
            <div className="bg-purple-50 dark:bg-purple-900/30 border border-purple-200 dark:border-purple-800 rounded-lg p-4">
              <h4 className="font-bold text-purple-800 dark:text-purple-200 mb-2">
                {t("cfileAnalyzer", "diagnosesFound")}
              </h4>
              <div className="flex flex-wrap gap-2">
                {mentalHealth.diagnoses.map((dx) => (
                  <span
                    key={dx}
                    className="bg-purple-100 dark:bg-purple-800/50 text-purple-700 dark:text-purple-300 px-3 py-1 rounded-full text-sm"
                  >
                    {dx}
                  </span>
                ))}
              </div>
            </div>
          )}

          {mentalHealth.indicators?.length > 0 && (
            <div className="bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800 rounded-lg p-4">
              <h4 className="font-bold text-blue-800 dark:text-blue-200 mb-2">
                {t("cfileAnalyzer", "indicators")}
              </h4>
              <ul className="list-disc list-inside text-blue-700 dark:text-blue-300 text-sm space-y-1">
                {mentalHealth.indicators.map((indicator) => (
                  <li key={indicator}>{indicator}</li>
                ))}
              </ul>
            </div>
          )}

          {mentalHealth.stressors?.length > 0 && (
            <div className="bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 rounded-lg p-4">
              <h4 className="font-bold text-amber-800 dark:text-amber-200 mb-2">
                {t("cfileAnalyzer", "documentedStressors")}
              </h4>
              <ul className="list-disc list-inside text-amber-700 dark:text-amber-300 text-sm space-y-1">
                {mentalHealth.stressors.map((stressor) => (
                  <li key={stressor}>{stressor}</li>
                ))}
              </ul>
            </div>
          )}

          {mentalHealth.pages?.length > 0 && (
            <p className="text-sm text-gray-600 dark:text-gray-400">
              📄 {t("cfileAnalyzer", "seePages")}{" "}
              {mentalHealth.pages.join(", ")}
            </p>
          )}
        </div>
      )}
      {(!mentalHealth ||
        (!mentalHealth.diagnoses?.length &&
          !mentalHealth.indicators?.length)) && (
        <p className="text-gray-500 dark:text-gray-400">
          {t("cfileAnalyzer", "noMentalHealthIndicators")}
        </p>
      )}
    </div>
  );
}

function CFileActionItemsTab({ t, actionItems }) {
  return (
    <div className="p-6">
      <h3 className="text-lg font-bold text-gray-800 dark:text-gray-200 mb-4">
        {t("cfileAnalyzer", "recommendedNextSteps")}
      </h3>
      {actionItems?.length > 0 ? (
        <div className="space-y-3">
          {actionItems.map((action, idx) => (
            <div
              key={action}
              className="flex items-start gap-3 bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 rounded-lg p-4"
            >
              <span className="flex-shrink-0 w-8 h-8 flex items-center justify-center bg-green-500 text-white rounded-full font-bold text-sm">
                {idx + 1}
              </span>
              <p className="text-green-800 dark:text-green-200">{action}</p>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-gray-500 dark:text-gray-400">
          {t("cfileAnalyzer", "noActionItems")}
        </p>
      )}
    </div>
  );
}

function CFileRedFlagsSection({ t, redFlags }) {
  if (!redFlags?.length) return null;
  return (
    <div className="mt-6 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-xl p-6">
      <h3 className="text-lg font-bold text-red-800 dark:text-red-200 mb-4 flex items-center gap-2">
        🚨 {t("cfileAnalyzer", "attentionNeeded")}
      </h3>
      <div className="space-y-3">
        {redFlags.map((flag) => (
          <div
            key={flag.issue}
            className="bg-white dark:bg-gray-800 rounded-lg p-4 border border-red-200 dark:border-red-700"
          >
            <div className="flex items-start justify-between">
              <p className="font-medium text-red-800 dark:text-red-200">
                {flag.issue}
              </p>
              {flag.page_number && (
                <span className="text-xs bg-red-100 dark:bg-red-800 text-red-700 dark:text-red-200 px-2 py-1 rounded">
                  {t("cfileAnalyzer", "page")} {flag.page_number}
                </span>
              )}
            </div>
            {flag.suggestion && (
              <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
                💡 {flag.suggestion}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function CFileCombatIndicatorsSection({ t, combatIndicators }) {
  if (!combatIndicators?.length) return null;
  return (
    <div className="mt-6 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-800 rounded-xl p-6">
      <h3 className="text-lg font-bold text-indigo-800 dark:text-indigo-200 mb-4 flex items-center gap-2">
        🎖️ {t("cfileAnalyzer", "combatIndicatorsFound")}
      </h3>
      <div className="space-y-3">
        {combatIndicators.map((indicator) => (
          <div
            key={indicator.indicator}
            className="flex items-start justify-between bg-white dark:bg-gray-800 rounded-lg p-4 border border-indigo-200 dark:border-indigo-700"
          >
            <div>
              <p className="font-medium text-indigo-800 dark:text-indigo-200">
                {indicator.indicator}
              </p>
              {indicator.significance && (
                <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                  {indicator.significance}
                </p>
              )}
            </div>
            {indicator.page_number && (
              <span className="text-xs bg-indigo-100 dark:bg-indigo-800 text-indigo-700 dark:text-indigo-200 px-2 py-1 rounded">
                {t("cfileAnalyzer", "page")} {indicator.page_number}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// Render the analysis dashboard
function CFileSaveAndCoverage({
  file,
  extractedText,
  analysisResult,
  onReadRemainingPages,
}) {
  return (
    <>
      <CFileSaveToRecords
        file={file}
        extractedText={extractedText}
        analysisResult={analysisResult}
      />
      <CFileReadCoverage
        extractedText={extractedText}
        onReadRemainingPages={onReadRemainingPages}
      />
    </>
  );
}

function CFileDashboard({
  t,
  file,
  extractedText,
  analysisResult,
  analysisMetadata,
  storageWarning,
  activeTab,
  setActiveTab,
  showSemanticSearch,
  setShowSemanticSearch,
  handleReset,
  onReadRemainingPages,
}) {
  return (
    <div className="max-w-7xl mx-auto">
      <CFileDashboardHeader
        t={t}
        file={file}
        extractedText={extractedText}
        analysisMetadata={analysisMetadata}
        analysisResult={analysisResult}
        onReset={handleReset}
      />
      <CFileSaveAndCoverage
        file={file}
        extractedText={extractedText}
        analysisResult={analysisResult}
        onReadRemainingPages={onReadRemainingPages}
      />
      <CFileDashboardWarnings
        analysisResult={analysisResult}
        analysisMetadata={analysisMetadata}
        storageWarning={storageWarning}
      />
      <CFileExcludedPagesWarning
        analysisMetadata={analysisMetadata}
        setShowSemanticSearch={setShowSemanticSearch}
      />
      <CFileSemanticSearchPanel
        analysisMetadata={analysisMetadata}
        showSemanticSearch={showSemanticSearch}
        setShowSemanticSearch={setShowSemanticSearch}
      />
      <CFileExecutiveSummary t={t} analysisResult={analysisResult} />
      <CFileTabNavigation
        t={t}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        analysisResult={analysisResult}
      />

      {/* Tab Content */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
        {activeTab === "claims" && (
          <CFileClaimsCards claims={analysisResult.potential_claims || []} />
        )}
        {activeTab === "timeline" && (
          <CFileTimeline events={analysisResult.timeline || []} />
        )}
        {activeTab === "exposures" && (
          <CFileExposuresTab t={t} exposures={analysisResult.exposures} />
        )}
        {activeTab === "mental" && (
          <CFileMentalHealthTab
            t={t}
            mentalHealth={analysisResult.mentalHealth}
          />
        )}
        {activeTab === "actions" && (
          <CFileActionItemsTab t={t} actionItems={analysisResult.actionItems} />
        )}
      </div>

      <CFileRedFlagsSection t={t} redFlags={analysisResult.redFlags} />
      <CFileCombatIndicatorsSection
        t={t}
        combatIndicators={analysisResult.combatIndicators}
      />
    </div>
  );
}

// Render the drop zone form
function CFileDropZone({
  t,
  isDragging,
  file,
  fileInputRef,
  handleDrop,
  handleDragOver,
  handleDragLeave,
  handleFileSelect,
  setFile,
}) {
  let dropZoneClass =
    "border-gray-300 dark:border-gray-600 hover:border-blue-400 dark:hover:border-blue-500";
  if (isDragging)
    dropZoneClass = "border-blue-500 bg-blue-50 dark:bg-blue-900/30";
  else if (file)
    dropZoneClass = "border-green-500 bg-green-50 dark:bg-green-900/30";
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      className={`border-3 border-dashed rounded-xl p-12 text-center transition-all cursor-pointer ${dropZoneClass}`}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onClick={() => fileInputRef.current?.click()}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={handleFileSelect}
        className="hidden"
      />

      {file ? (
        <div className="space-y-3">
          <div className="text-5xl">📄</div>
          <div className="text-lg font-semibold text-gray-800 dark:text-gray-200">
            {file.name}
          </div>
          <div className="text-gray-600 dark:text-gray-400">
            {formatFileSize(file.size)}
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setFile(null);
            }}
            className="text-sm text-red-600 hover:text-red-800 dark:text-red-400"
          >
            {t("cfileAnalyzer", "removeFile")}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="text-5xl">📁</div>
          <div className="text-lg font-semibold text-gray-800 dark:text-gray-200">
            {t("cfileAnalyzer", "dropYourCFile")}
          </div>
          <div className="text-gray-600 dark:text-gray-400">
            {t("cfileAnalyzer", "orClickToBrowse")}
          </div>
          <div className="text-sm text-gray-500 dark:text-gray-500">
            {t("cfileAnalyzer", "supportsPdfUpTo")}
          </div>
        </div>
      )}
    </div>
  );
}

function CFileUploadFormBanners({ t }) {
  return (
    <>
      {/* Warning Banner */}
      <div className="bg-amber-50 dark:bg-amber-900/30 border-l-4 border-amber-500 p-4 mb-6 rounded-r-lg">
        <div className="flex items-start gap-3">
          <span className="text-2xl">⚠️</span>
          <div>
            <h3 className="font-bold text-amber-800 dark:text-amber-200">
              {t("cfileAnalyzer", "securityNotice")}
            </h3>
            <p className="text-amber-700 dark:text-amber-300 text-sm">
              {t("cfileAnalyzer", "securityNoticeDesc")}
            </p>
          </div>
        </div>
      </div>

      {/* AI Tip - Compact */}
      {isAnyAIAvailable() && (
        <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-300 dark:border-blue-700 rounded-lg p-3 mb-6">
          <div className="flex items-center gap-2 text-sm text-blue-800 dark:text-blue-200">
            <span>💡</span>
            <span>
              <strong>{t("cfileAnalyzer", "unlimitedFileSize")}</strong>{" "}
              {t("cfileAnalyzer", "unlimitedFileSizeDesc")}
            </span>
          </div>
        </div>
      )}
    </>
  );
}

function CFileUploadForm({
  t,
  isDragging,
  file,
  error,
  fileInputRef,
  handleDrop,
  handleDragOver,
  handleDragLeave,
  handleFileSelect,
  setFile,
  handleStartAnalysis,
}) {
  return (
    <div className="max-w-4xl mx-auto">
      <CFileUploadFormBanners t={t} />

      <CFileDropZone
        t={t}
        isDragging={isDragging}
        file={file}
        fileInputRef={fileInputRef}
        handleDrop={handleDrop}
        handleDragOver={handleDragOver}
        handleDragLeave={handleDragLeave}
        handleFileSelect={handleFileSelect}
        setFile={setFile}
      />

      {/* Error Display */}
      {error && (
        <div className="mt-6 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-lg p-4">
          <div className="flex items-start gap-3">
            <span className="text-xl">❌</span>
            <div className="text-red-700 dark:text-red-300">{error}</div>
          </div>
        </div>
      )}

      {/* Smart AI Load Button */}
      {!isAnyAIAvailable() && (
        <div className="mt-6">
          <SmartAILoadButton
            toolId="cfile-analyzer"
            onLoadComplete={(model) =>
              // eslint-disable-next-line no-console
              console.log("Smart AI loaded for C-File Analyzer:", model?.name)
            }
          />
        </div>
      )}

      {/* System requirements + timing notice */}
      <div className="mt-6">
        <SystemRequirementsNotice
          fileSizeMB={file ? file.size / 1024 / 1024 : null}
          toolName="C-File Analyzer"
        />
      </div>

      {/* Analyze Button */}
      <div className="mt-6 flex justify-center">
        <button
          onClick={handleStartAnalysis}
          disabled={!file || !isAnyAIAvailable()}
          className={`px-8 py-4 rounded-xl font-bold text-lg transition-all ${
            file && isAnyAIAvailable()
              ? "bg-gradient-to-r from-violet-600 to-purple-600 text-white hover:from-violet-700 hover:to-purple-700 shadow-lg hover:shadow-xl transform hover:-translate-y-1"
              : "bg-gray-300 dark:bg-gray-700 text-gray-500 dark:text-gray-400 cursor-not-allowed"
          }`}
        >
          🔍 {t("cfileAnalyzer", "analyzeMyFile")}
        </button>
      </div>
    </div>
  );
}

function CFileExtractionProgressBar({
  t,
  extractionProgress,
  processingStage,
}) {
  if (!(extractionProgress.total > 0 && processingStage.includes("Extracting")))
    return null;
  return (
    <div className="max-w-md mx-auto mb-6">
      <div className="bg-gray-200 dark:bg-gray-700 rounded-full h-4 overflow-hidden">
        <div
          className="bg-blue-500 h-full transition-all duration-300"
          style={{
            width: `${(extractionProgress.current / extractionProgress.total) * 100}%`,
          }}
        ></div>
      </div>
      <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
        {t("cfileAnalyzer", "page")} {extractionProgress.current} /{" "}
        {extractionProgress.total}
      </p>
    </div>
  );
}

function CFileChunkProgressBar({ t, chunkProgress, chunkPercent }) {
  if (!(chunkProgress.total > 1 && chunkProgress.phase === "analyze"))
    return null;
  return (
    <div className="max-w-md mx-auto mb-6">
      <div className="bg-violet-100 dark:bg-violet-900/30 rounded-xl p-4 border border-violet-300 dark:border-violet-700">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-violet-800 dark:text-violet-200">
            {t("cfileAnalyzer", "chunkOf")
              .replace("{current}", chunkProgress.current)
              .replace("{total}", chunkProgress.total)}
          </span>
          <span className="text-sm font-bold text-violet-600 dark:text-violet-400">
            {chunkPercent}%
          </span>
        </div>
        <div className="bg-violet-200 dark:bg-violet-800 rounded-full h-3 overflow-hidden">
          <div
            className="bg-gradient-to-r from-violet-500 to-purple-500 h-full transition-all duration-500"
            style={{ width: `${chunkPercent}%` }}
          ></div>
        </div>
        {chunkProgress.startPage > 0 && (
          <p className="mt-2 text-xs text-violet-600 dark:text-violet-400">
            📄{" "}
            {t("cfileAnalyzer", "analyzingPages")
              .replace("{start}", chunkProgress.startPage)
              .replace("{end}", chunkProgress.endPage)}
          </p>
        )}
      </div>
    </div>
  );
}

// Render processing state
function CFileMergingIndicator({ t, chunkProgress }) {
  if (chunkProgress.phase !== "merge") return null;
  return (
    <div className="max-w-md mx-auto mb-6">
      <div className="bg-emerald-100 dark:bg-emerald-900/30 rounded-xl p-4 border border-emerald-300 dark:border-emerald-700">
        <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200">
          <span className="animate-pulse">🔀</span>
          <span className="font-medium">
            {t("cfileAnalyzer", "mergingChunks").replace(
              "{total}",
              chunkProgress.total,
            )}
          </span>
        </div>
      </div>
    </div>
  );
}

function CFileProcessingState({
  t,
  processingStage,
  elapsedSeconds,
  extractionProgress,
  chunkProgress,
  handleStopAnalysis,
}) {
  const isMultiChunk = chunkProgress.total > 1;
  const chunkPercent =
    chunkProgress.total > 0
      ? Math.round((chunkProgress.current / chunkProgress.total) * 100)
      : 0;

  return (
    <div className="max-w-2xl mx-auto text-center py-12">
      <div className="mb-8">
        <div className="inline-block animate-spin rounded-full h-16 w-16 border-4 border-blue-500 border-t-transparent"></div>
      </div>

      <h3 className="text-2xl font-bold text-gray-800 dark:text-gray-200 mb-4">
        {isMultiChunk
          ? `📦 ${t("cfileAnalyzer", "processingLargeCFile")}`
          : t("cfileAnalyzer", "analyzingYourCFile")}
      </h3>

      <p className="text-lg text-gray-600 dark:text-gray-400 mb-2">
        {processingStage}
      </p>

      <p className="text-sm text-gray-500 dark:text-gray-500 mb-6">
        ⏱️ Elapsed: {Math.floor(elapsedSeconds / 60)}:
        {String(elapsedSeconds % 60).padStart(2, "0")} - still working
      </p>

      <CFileExtractionProgressBar
        t={t}
        extractionProgress={extractionProgress}
        processingStage={processingStage}
      />

      <CFileChunkProgressBar
        t={t}
        chunkProgress={chunkProgress}
        chunkPercent={chunkPercent}
      />

      <CFileMergingIndicator t={t} chunkProgress={chunkProgress} />

      <div className="mt-8 p-4 bg-yellow-50 dark:bg-yellow-900/30 rounded-lg text-sm text-yellow-800 dark:text-yellow-200">
        {isMultiChunk ? (
          <>
            ⚡{" "}
            {t("cfileAnalyzer", "largeFileDetected").replace(
              "{total}",
              chunkProgress.total,
            )}
          </>
        ) : (
          <>⚡ {t("cfileAnalyzer", "largeFileMayTake")}</>
        )}
      </div>

      {/* Stop Button */}
      <div className="mt-6">
        <button
          onClick={handleStopAnalysis}
          className="px-6 py-3 bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium transition-colors flex items-center gap-2 mx-auto"
        >
          <span>🛑</span>
          <span>Stop Analyzing</span>
        </button>
      </div>
    </div>
  );
}

function _runElapsedSecondsTimer(isProcessing, setElapsedSeconds) {
  if (!isProcessing) {
    setElapsedSeconds(0);
    return undefined;
  }
  const startedAt = Date.now();
  const tick = setInterval(
    () => setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000)),
    1000,
  );
  return () => clearInterval(tick);
}

function _pollAIStatus(setAIStatus) {
  const interval = setInterval(() => {
    setAIStatus(getAIStatus());
  }, 1000);
  return () => clearInterval(interval);
}

function _validateAndAcceptFile(selectedFile, t, ctx) {
  if (!selectedFile) return;
  if (!selectedFile.size) {
    ctx.setError(t("cfileAnalyzer", "emptyPdfFile"));
    return;
  }
  if (!isPdfFile(selectedFile)) {
    ctx.setError(t("cfileAnalyzer", "pleaseDropPdf"));
    return;
  }
  ctx.setFile(selectedFile);
  ctx.setError(null);
  ctx.setAnalysisResult(null);
}

function _startAnalysisIfReady(file, t, ctx) {
  if (!file) {
    ctx.setError(t("cfileAnalyzer", "pleaseDropFileFirst"));
    return;
  }
  // Check if ANY AI is available (Cloud or Local)
  if (!isAnyAIAvailable()) {
    ctx.setError(t("cfileAnalyzer", "noAiAvailable"));
    ctx.onOpenAISettings?.();
    return;
  }
  ctx.setShowPrivacyConsent(true);
}

function _resetAnalyzerState(ctx) {
  ctx.setFile(null);
  ctx.setAnalysisResult(null);
  ctx.setExtractedText(null);
  ctx.setError(null);
  ctx.setStorageWarning(null);
  ctx.setProcessingStage("");
  ctx.setExtractionProgress({ current: 0, total: 0 });
  ctx.setChunkProgress({
    current: 0,
    total: 0,
    phase: "",
    startPage: 0,
    endPage: 0,
  });
  ctx.setAnalysisMetadata(null);
  ctx.setHasConsented(false);
  ctx.setShowSemanticSearch(false);
}

function CFileAnalyzerHeader({ t, onOpenAISettings, onReportBug, onClose }) {
  return (
    <div className="flex-shrink-0 bg-gradient-to-r from-violet-600 to-purple-600 border-b border-violet-500 shadow-sm rounded-t-xl">
      <div className="px-4 py-4">
        <HeaderCloseSlot
          close={
            <button
              onClick={onClose}
              className="grid h-11 w-11 shrink-0 place-items-center hover:bg-white/10 rounded-lg transition-colors text-white"
              aria-label={t("cfileAnalyzer", "closeCFileAnalyzer")}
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
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <span className="text-3xl shrink-0">🔬</span>
            <div className="min-w-0">
              <h1
                id="cfile-analyzer-title"
                className="text-2xl font-bold text-white flex flex-wrap items-center gap-2"
              >
                {t("cfileAnalyzer", "title")}
                <span className="px-1.5 py-0.5 bg-violet-500 text-white text-[10px] font-bold rounded">
                  {t("cfileAnalyzer", "ai")}
                </span>
              </h1>
              <p className="text-sm text-violet-100">
                {t("cfileAnalyzer", "subtitle")}
              </p>
            </div>
            <span className="ml-2 px-2 py-1 bg-gradient-to-r from-violet-500 to-purple-500 text-white text-xs font-bold rounded-full">
              {t("cfileAnalyzer", "beta")}
            </span>
            <span
              className="ml-1 px-2 py-1 bg-blue-500/90 text-white text-xs font-semibold rounded-full flex items-center gap-1"
              aria-label="VA also uses AI for document classification in claims processing"
            >
              🤖 {t("cfileAnalyzer", "vaUsesSimilarAi")}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {/* AI Status & LLM Recommendation Badges */}
            <LLMRecommendationBadge toolId="cfile-analyzer" />
            <AIStatusBadge onClick={onOpenAISettings} showLabel={false} />
            {onReportBug && (
              <ReportBugLink
                onClick={onReportBug}
                variant="light"
                moduleName="C-File Analyzer"
              />
            )}
          </div>
        </HeaderCloseSlot>
      </div>
    </div>
  );
}

// Privacy consent gate - nested over the main analyzer shell (zIndex 70 > the
// shell's 60). Dismissable: Cancel / ESC / backdrop all decline.
function CFilePrivacyConsentModal({
  t,
  showPrivacyConsent,
  setShowPrivacyConsent,
  handleConsentAndProcess,
}) {
  return (
    <ResponsiveModal
      isOpen={showPrivacyConsent}
      onClose={() => setShowPrivacyConsent(false)}
      size="lg"
      zIndex={70}
      labelledBy="cfile-privacy-title"
      footer={
        <div className="flex gap-4">
          <button
            onClick={() => setShowPrivacyConsent(false)}
            className="flex-1 px-6 py-3 bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg font-medium hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
          >
            {t("cfileAnalyzer", "cancel")}
          </button>
          <button
            onClick={handleConsentAndProcess}
            className="flex-1 px-6 py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors"
          >
            {t("cfileAnalyzer", "iUnderstandStart")}
          </button>
        </div>
      }
    >
      <h2
        id="cfile-privacy-title"
        className="text-2xl font-bold text-gray-800 dark:text-gray-200 mb-4 flex items-center gap-2"
      >
        🔒 {t("cfileAnalyzer", "privacyDataHandling")}
      </h2>

      <div className="prose prose-sm dark:prose-invert max-w-none">
        <pre className="whitespace-pre-wrap text-sm bg-gray-50 dark:bg-gray-800 p-4 rounded-lg">
          {getCFilePrivacyDisclosure()}
        </pre>
      </div>
    </ResponsiveModal>
  );
}

function useCFileDropHandlers(ctx) {
  const { t, setIsDragging, setError, setFile, setAnalysisResult } = ctx;

  const handleDrop = useCallback(
    (e) => {
      e.preventDefault();
      setIsDragging(false);
      _validateAndAcceptFile(e.dataTransfer?.files?.[0], t, {
        setError,
        setFile,
        setAnalysisResult,
      });
    },
    [t, setIsDragging, setError, setFile, setAnalysisResult],
  );

  const handleDragOver = useCallback(
    (e) => {
      e.preventDefault();
      setIsDragging(true);
    },
    [setIsDragging],
  );

  const handleDragLeave = useCallback(
    (e) => {
      e.preventDefault();
      setIsDragging(false);
    },
    [setIsDragging],
  );

  const handleFileSelect = useCallback(
    (e) => {
      _validateAndAcceptFile(e.target.files?.[0], t, {
        setError,
        setFile,
        setAnalysisResult,
      });
    },
    [t, setError, setFile, setAnalysisResult],
  );

  return { handleDrop, handleDragOver, handleDragLeave, handleFileSelect };
}

// Stop/start handlers, split out of useCFileAnalysisHandlers purely to
// keep that hook's own line count down.
function useCFileStopStartHandlers(ctx) {
  const {
    t,
    file,
    onOpenAISettings,
    abortControllerRef,
    setError,
    setProcessingStage,
    setShowPrivacyConsent,
  } = ctx;

  // Stop analysis
  const handleStopAnalysis = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setProcessingStage("Stopping analysis...");
    }
  }, [abortControllerRef, setProcessingStage]);

  // Start analysis process
  const handleStartAnalysis = useCallback(() => {
    _startAnalysisIfReady(file, t, {
      setError,
      onOpenAISettings,
      setShowPrivacyConsent,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, t]);

  return { handleStopAnalysis, handleStartAnalysis };
}

// Consent/reset handlers, split out of useCFileAnalysisHandlers purely to
// keep that hook's own line count down.
function useCFileConsentResetHandlers(ctx) {
  const {
    t,
    file,
    setError,
    setFile,
    setAnalysisResult,
    setProcessingStage,
    setShowPrivacyConsent,
    setHasConsented,
    setIsProcessing,
    setStorageWarning,
    setChunkProgress,
    setExtractionProgress,
    setExtractedText,
    setAnalysisMetadata,
    setShowSemanticSearch,
    abortControllerRef,
  } = ctx;

  const runProcess = (options) =>
    _runConsentAndProcess(
      file,
      t,
      {
        setHasConsented,
        setShowPrivacyConsent,
        setIsProcessing,
        setError,
        setStorageWarning,
        setChunkProgress,
        setProcessingStage,
        setExtractionProgress,
        setExtractedText,
        setAnalysisResult,
        setAnalysisMetadata,
        abortControllerRef,
      },
      options,
    );

  // Process the file after consent
  const handleConsentAndProcess = useCallback(
    () => runProcess({}),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [file, t],
  );

  // Re-read the same file with the scan limit lifted so scanned pages that
  // were skipped are read too.
  const handleReadRemainingPages = useCallback(
    () => runProcess({ readAllPages: true }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [file, t],
  );

  // Reset to start over
  const handleReset = useCallback(() => {
    _resetAnalyzerState({
      setFile,
      setAnalysisResult,
      setExtractedText,
      setError,
      setStorageWarning,
      setProcessingStage,
      setExtractionProgress,
      setChunkProgress,
      setAnalysisMetadata,
      setHasConsented,
      setShowSemanticSearch,
    });
  }, [
    setFile,
    setAnalysisResult,
    setExtractedText,
    setError,
    setStorageWarning,
    setProcessingStage,
    setExtractionProgress,
    setChunkProgress,
    setAnalysisMetadata,
    setHasConsented,
    setShowSemanticSearch,
  ]);

  return { handleConsentAndProcess, handleReadRemainingPages, handleReset };
}

function useCFileAnalysisHandlers(ctx) {
  const { handleStopAnalysis, handleStartAnalysis } =
    useCFileStopStartHandlers(ctx);
  const { handleConsentAndProcess, handleReadRemainingPages, handleReset } =
    useCFileConsentResetHandlers(ctx);

  return {
    handleStopAnalysis,
    handleStartAnalysis,
    handleConsentAndProcess,
    handleReadRemainingPages,
    handleReset,
  };
}

function CFileAnalyzerMainContent({ state }) {
  const {
    t,
    isDragging,
    file,
    error,
    fileInputRef,
    handleDrop,
    handleDragOver,
    handleDragLeave,
    handleFileSelect,
    setFile,
    handleStartAnalysis,
    isProcessing,
    processingStage,
    elapsedSeconds,
    extractionProgress,
    chunkProgress,
    handleStopAnalysis,
    analysisResult,
    extractedText,
    analysisMetadata,
    storageWarning,
    activeTab,
    setActiveTab,
    showSemanticSearch,
    setShowSemanticSearch,
    handleReset,
    handleReadRemainingPages,
  } = state;

  if (isProcessing) {
    return (
      <CFileProcessingState
        t={t}
        processingStage={processingStage}
        elapsedSeconds={elapsedSeconds}
        extractionProgress={extractionProgress}
        chunkProgress={chunkProgress}
        handleStopAnalysis={handleStopAnalysis}
      />
    );
  }
  if (analysisResult) {
    return (
      <CFileDashboard
        t={t}
        file={file}
        extractedText={extractedText}
        analysisResult={analysisResult}
        analysisMetadata={analysisMetadata}
        storageWarning={storageWarning}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        showSemanticSearch={showSemanticSearch}
        setShowSemanticSearch={setShowSemanticSearch}
        handleReset={handleReset}
        onReadRemainingPages={handleReadRemainingPages}
      />
    );
  }
  return (
    <CFileUploadForm
      t={t}
      isDragging={isDragging}
      file={file}
      error={error}
      fileInputRef={fileInputRef}
      handleDrop={handleDrop}
      handleDragOver={handleDragOver}
      handleDragLeave={handleDragLeave}
      handleFileSelect={handleFileSelect}
      setFile={setFile}
      handleStartAnalysis={handleStartAnalysis}
    />
  );
}

function CFileAnalyzerView({ state }) {
  const {
    t,
    onClose,
    onOpenAISettings,
    onReportBug,
    showPrivacyConsent,
    setShowPrivacyConsent,
    handleConsentAndProcess,
  } = state;

  return (
    <>
      <ResponsiveModal
        isOpen
        onClose={onClose}
        size="full"
        labelledBy="cfile-analyzer-title"
        footer={
          <p className="text-center text-xs text-gray-500 dark:text-gray-400 max-w-prose mx-auto">
            ⚠️ {t("cfileAnalyzer", "footerDisclaimer")}
          </p>
        }
        header={
          <CFileAnalyzerHeader
            t={t}
            onOpenAISettings={onOpenAISettings}
            onReportBug={onReportBug}
            onClose={onClose}
          />
        }
      >
        <CFileAnalyzerMainContent state={state} />
      </ResponsiveModal>
      <CFilePrivacyConsentModal
        t={t}
        showPrivacyConsent={showPrivacyConsent}
        setShowPrivacyConsent={setShowPrivacyConsent}
        handleConsentAndProcess={handleConsentAndProcess}
      />
    </>
  );
}

// AI status state (unified AI service handles API keys internally). The
// status value itself is unused outside the polling effect.
function useCFileAIStatusPolling() {
  const [, setAIStatus] = useState(getAIStatus());
  useEffect(() => _pollAIStatus(setAIStatus), []);
}

function useCFileFileDropState() {
  const [file, setFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  return { file, setFile, isDragging, setIsDragging, fileInputRef };
}

// Heartbeat while processing: long phases (opening a 300MB document, first
// model generation) are otherwise silent for minutes - a ticking clock
// tells the veteran the pipeline is alive, not frozen.
function useCFileProcessingState() {
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStage, setProcessingStage] = useState("");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  useEffect(
    () => _runElapsedSecondsTimer(isProcessing, setElapsedSeconds),
    [isProcessing],
  );
  const [extractionProgress, setExtractionProgress] = useState({
    current: 0,
    total: 0,
  });
  const [chunkProgress, setChunkProgress] = useState({
    current: 0,
    total: 0,
    phase: "",
    startPage: 0,
    endPage: 0,
  });
  const [error, setError] = useState(null);
  const [storageWarning, setStorageWarning] = useState(null);
  const abortControllerRef = useRef(null);

  return {
    isProcessing,
    setIsProcessing,
    processingStage,
    setProcessingStage,
    elapsedSeconds,
    extractionProgress,
    setExtractionProgress,
    chunkProgress,
    setChunkProgress,
    error,
    setError,
    storageWarning,
    setStorageWarning,
    abortControllerRef,
  };
}

// Consent gate + analysis-results state (S24: showSemanticSearch is the
// semantic search panel over the just-analyzed document).
function useCFileResultsAndConsentState() {
  const [analysisMetadata, setAnalysisMetadata] = useState(null);
  const [showPrivacyConsent, setShowPrivacyConsent] = useState(false);
  const [, setHasConsented] = useState(false);
  const [analysisResult, setAnalysisResult] = useState(null);
  const [extractedText, setExtractedText] = useState(null);
  const [activeTab, setActiveTab] = useState("summary");
  const [showSemanticSearch, setShowSemanticSearch] = useState(false);

  return {
    analysisMetadata,
    setAnalysisMetadata,
    showPrivacyConsent,
    setShowPrivacyConsent,
    setHasConsented,
    analysisResult,
    setAnalysisResult,
    extractedText,
    setExtractedText,
    activeTab,
    setActiveTab,
    showSemanticSearch,
    setShowSemanticSearch,
  };
}

export default function CFileAnalyzer({
  onClose,
  onOpenAISettings,
  onReportBug,
}) {
  const { t } = useLanguage();

  useCFileAIStatusPolling();

  const fileDropState = useCFileFileDropState();
  const processingState = useCFileProcessingState();
  const resultsState = useCFileResultsAndConsentState();

  const { handleDrop, handleDragOver, handleDragLeave, handleFileSelect } =
    useCFileDropHandlers({
      t,
      setIsDragging: fileDropState.setIsDragging,
      setError: processingState.setError,
      setFile: fileDropState.setFile,
      setAnalysisResult: resultsState.setAnalysisResult,
    });

  const {
    handleStopAnalysis,
    handleStartAnalysis,
    handleConsentAndProcess,
    handleReadRemainingPages,
    handleReset,
  } = useCFileAnalysisHandlers({
    t,
    file: fileDropState.file,
    onOpenAISettings,
    abortControllerRef: processingState.abortControllerRef,
    setError: processingState.setError,
    setFile: fileDropState.setFile,
    setAnalysisResult: resultsState.setAnalysisResult,
    setProcessingStage: processingState.setProcessingStage,
    setShowPrivacyConsent: resultsState.setShowPrivacyConsent,
    setHasConsented: resultsState.setHasConsented,
    setIsProcessing: processingState.setIsProcessing,
    setStorageWarning: processingState.setStorageWarning,
    setChunkProgress: processingState.setChunkProgress,
    setExtractionProgress: processingState.setExtractionProgress,
    setExtractedText: resultsState.setExtractedText,
    setAnalysisMetadata: resultsState.setAnalysisMetadata,
    setShowSemanticSearch: resultsState.setShowSemanticSearch,
  });

  return (
    <CFileAnalyzerView
      state={{
        t,
        onClose,
        onOpenAISettings,
        onReportBug,
        ...fileDropState,
        ...processingState,
        ...resultsState,
        handleDrop,
        handleDragOver,
        handleDragLeave,
        handleFileSelect,
        handleStartAnalysis,
        handleStopAnalysis,
        handleReset,
        handleConsentAndProcess,
        handleReadRemainingPages,
      }}
    />
  );
}
