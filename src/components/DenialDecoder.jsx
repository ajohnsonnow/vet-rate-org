/**
 * Vet-Rate.org - The Denials Decoder (OCR + AI Simplifier)
 *
 * Helps veterans understand their VA denial letters.
 * Uses local OCR (Tesseract.js) to scan denial letters, then AI to:
 * 1. Identify the specific reason for denial
 * 2. Translate legalese into plain English
 * 3. Provide actionable next steps
 *
 * Updated: Now uses Unified AI Service for seamless Cloud/Local AI switching
 */

import { useState, useRef, useEffect } from "react";
import { useLanguage } from "../contexts/LanguageContext";
import {
  Camera,
  Upload,
  FileText,
  AlertCircle,
  CheckCircle,
  Loader,
  Eye,
  Lightbulb,
} from "lucide-react";
import { createWorker } from "tesseract.js";
import {
  generateAI,
  isAnyAIAvailable,
  getAIStatus,
  getDocumentAIRouting,
} from "../utils/unifiedAIService";
import {
  AI_DATA_CLASS,
  buildDocumentOffDeviceNotice,
} from "../utils/aiDataClassPolicy";
import { parseDecisionLetter } from "../utils/vaDocumentParser";
import { AIStatusBadge } from "./AIModeSelector";
import { LLMRecommendationBadge } from "./LLMRecommendation";
import HeaderCloseSlot from "./common/HeaderCloseSlot";
import ResponsiveModal from "./common/ResponsiveModal";
import {
  getVeteranAIContext,
  saveAnalysisResults,
  PACKET_DOC_TYPES,
} from "../utils/veteranContextProvider";
import { scanDocumentForCrisis } from "../utils/crisisInterceptor";

// AI System Prompt for analyzing denial letters
const DENIAL_ANALYSIS_PROMPT = `You are a VA claims expert helping veterans understand their denial letters.

Your job is to:
1. Identify the SPECIFIC legal reason for denial (not just "denied")
2. Translate VA legalese into 5th-grade English
3. Explain what evidence was missing or insufficient
4. Provide 2-3 actionable next steps

**COMMON DENIAL REASONS:**
- Lack of Current Diagnosis (no medical proof of the condition)
- Lack of In-Service Event or Stressor (no proof it happened in service)
- Lack of Nexus (no medical link between service and current condition)
- Insufficient Medical Evidence (diagnosis exists but not detailed enough)
- Insufficient Lay Evidence (need buddy statements or personal statements)
- Not Service-Connected (condition exists but not related to service)
- Claim Not Well-Grounded (missing one of the three elements)

**OUTPUT FORMAT:**
Return ONLY valid JSON (no markdown, no code fences):

{
  "denialReason": "Primary legal reason (short)",
  "simplifiedExplanation": "Plain English explanation (2-3 sentences, 5th grade level)",
  "whatWasMissing": "Specific evidence that was missing or weak",
  "nextSteps": [
    "Step 1: Specific action to take",
    "Step 2: Another specific action",
    "Step 3: Final action"
  ],
  "urgency": "high|medium|low",
  "appealDeadline": "Extract any deadline mentioned, or 'Not specified'"
}

Now analyze this denial letter text:`;

const getUrgencyColor = (urgency) => {
  switch (urgency) {
    case "high":
      return "bg-red-50 border-red-300 text-red-900";
    case "medium":
      return "bg-yellow-50 border-yellow-300 text-yellow-900";
    case "low":
      return "bg-blue-50 border-blue-300 text-blue-900";
    default:
      return "bg-gray-50 border-gray-300 text-gray-900";
  }
};

// ADR-009: only an off-device AI is configured. Denial letter text stays
// on-device only, so fall back to the local regex decision-letter parser
// (vaDocumentParser.js, already used elsewhere for this exact letter
// shape) instead of a dead end.
//
// `_hasRealReason`/`_hasRealMissing` mark which of the fields below are
// actually grounded in the letter text vs. a UI hedge shown when the
// built-in parser found nothing - "never present a guess as a printed
// fact" means _saveDenialAnalysis must not persist the hedge text (or the
// invented "medium" urgency this used to default to) as if it were a real
// finding about the veteran's claim.
export function _buildOffDeviceFallbackAnalysis(text) {
  const parsed = parseDecisionLetter(text);
  const reasons = parsed.reasonsForDenial || [];
  const hasRealReason = reasons.length > 0;
  const hasRealMissing = Boolean(parsed.evidenceConsidered?.length);
  return {
    denialReason: hasRealReason
      ? reasons[0]
      : "Not determined by the built-in reader - load the on-device AI for a full analysis.",
    simplifiedExplanation: hasRealReason
      ? `The letter states: ${reasons.join("; ")}`
      : "The built-in reader could not identify a specific denial reason in this letter.",
    whatWasMissing: hasRealMissing
      ? `Evidence considered: ${parsed.evidenceConsidered.join(", ")}`
      : "Not determined by the built-in reader.",
    nextSteps: [
      "Load the on-device AI (Warrant Council or Wllama) for a full plain-English translation.",
      "Contact a VSO for free claim assistance.",
      "Request a copy of your C-File to understand what evidence VA used.",
    ],
    // Unknown, not "medium" - the built-in reader has no basis to guess
    // urgency; getUrgencyColor's default case renders this neutrally.
    urgency: null,
    appealDeadline: parsed.appealDeadline || "Not specified",
    _hasRealReason: hasRealReason,
    _hasRealMissing: hasRealMissing,
  };
}

// Both the off-device-blocked fallback and a successful AI analysis save
// the identical VKB/My Packet shape, keyed off whichever `parsedAnalysis`
// they produced - pulled out once so analyzeWithAI doesn't carry it twice.
//
// _hasRealReason/_hasRealMissing are only ever set (to false) by
// _buildOffDeviceFallbackAnalysis when the built-in parser found nothing -
// a real AI response never carries them, so `!== false` defaults to "real"
// for the AI path and only excludes the fallback's own UI hedge text.
export async function _saveDenialAnalysis(text, parsedAnalysis) {
  const hasRealReason = parsedAnalysis._hasRealReason !== false;
  const hasRealMissing = parsedAnalysis._hasRealMissing !== false;

  await saveAnalysisResults({
    toolName: "Denial Decoder",
    classification: PACKET_DOC_TYPES.VA_CORRESPONDENCE,
    rawText: text,
    extractedData: parsedAnalysis,
    vkbDocument: {
      classification: "va_decision",
      rawText: text,
      extractedData: parsedAnalysis,
      source: "DenialDecoder",
    },
    vkbMergeData: {
      aiInsights: {
        ...(hasRealReason && { lastDenialReason: parsedAnalysis.denialReason }),
        ...(hasRealMissing && {
          lastDenialMissing: parsedAnalysis.whatWasMissing,
        }),
        ...(parsedAnalysis.urgency && {
          denialUrgency: parsedAnalysis.urgency,
        }),
        appealDeadline: parsedAnalysis.appealDeadline,
      },
      keyFacts: hasRealReason
        ? [
            {
              source: "DenialDecoder",
              fact: `Denial reason: ${parsedAnalysis.denialReason}`,
              date: new Date().toISOString(),
            },
          ]
        : [],
    },
  });
}

async function analyzeWithAI(text, ctx) {
  const {
    setError,
    setAnalysis,
    setStep,
    setOffDeviceNotice,
    onOpenAISettings,
  } = ctx;

  scanDocumentForCrisis(text);

  // Check if AI is available
  if (!isAnyAIAvailable()) {
    setError(
      "No AI available. Please configure an API key or enable Local AI in settings.",
    );
    onOpenAISettings?.();
    setStep("upload");
    return;
  }

  const routing = getDocumentAIRouting();
  if (!routing.onDeviceReady) {
    const parsedAnalysis = _buildOffDeviceFallbackAnalysis(text);
    setOffDeviceNotice?.(
      buildDocumentOffDeviceNotice(routing.blockedProviderLabel),
    );
    setAnalysis(parsedAnalysis);
    setStep("results");
    await _saveDenialAnalysis(text, parsedAnalysis);
    return;
  }

  try {
    // Load veteran context from VKB + My Packet for smarter analysis
    const veteranContext = await getVeteranAIContext({
      maxPacketTokens: 600,
    });
    const contextBlock = veteranContext
      ? `\n\nVETERAN CASE DATA (use to correlate denial with known evidence):\n${veteranContext}\n\n`
      : "";
    const fullPrompt = DENIAL_ANALYSIS_PROMPT + contextBlock + "\n\n" + text;

    // Use unified AI service - ADR-009: "document" - text is the veteran's
    // denial letter (uploaded/OCR'd or pasted), stays on-device only.
    const response = await generateAI(fullPrompt, {
      dataClass: AI_DATA_CLASS.DOCUMENT,
      toolId: "denial-decoder",
      temperature: 0.3,
      maxTokens: 1500,
      expectJSON: true,
    });

    // generateAI returns { text, mode } object - extract the text content
    const aiResponse = response?.text || response;
    const responseStr =
      typeof aiResponse === "string" ? aiResponse : JSON.stringify(aiResponse);

    // Parse JSON response
    let parsedAnalysis = null;
    try {
      const cleanedResponse = responseStr
        .replace(/```json\n?/g, "")
        .replace(/```\n?/g, "")
        .trim();

      parsedAnalysis = JSON.parse(cleanedResponse);
    } catch (parseError) {
      console.error("Failed to parse AI response:", parseError);
      throw new Error(
        "Could not understand the denial letter. Please try manual review.",
      );
    }

    setAnalysis(parsedAnalysis);
    setStep("results");
    await _saveDenialAnalysis(text, parsedAnalysis);
  } catch (err) {
    console.error("AI Analysis Error:", err);
    setError(
      err.message ||
        "Failed to analyze denial letter. Check your internet connection.",
    );
    setStep("upload");
  }
}

// Handle file upload or camera capture
async function handleImageSelect(file, ctx) {
  const {
    setStep,
    setError,
    setOffDeviceNotice,
    setProgress,
    setExtractedText,
  } = ctx;

  if (!file) return;

  setStep("processing");
  setError(null);
  setOffDeviceNotice?.(null);
  setProgress(0);

  try {
    // Create Tesseract worker for OCR
    const worker = await createWorker("eng", 1, {
      logger: (m) => {
        if (m.status === "recognizing text") {
          setProgress(Math.round(m.progress * 100));
        }
      },
    });

    // Perform OCR
    const {
      data: { text },
    } = await worker.recognize(file);
    await worker.terminate();

    if (!text || text.trim().length < 50) {
      throw new Error(
        "Could not extract enough text from image. Make sure the image is clear and well-lit.",
      );
    }

    setExtractedText(text);
    setStep("analyzing");

    // Now analyze with AI
    await analyzeWithAI(text, ctx);
  } catch (err) {
    console.error("OCR Error:", err);
    setError(
      err.message ||
        "Failed to process image. Please try again with a clearer photo.",
    );
    setStep("upload");
  }
}

const DenialDecoderHeader = ({ t, onClose, onOpenAISettings }) => (
  <div className="bg-gradient-to-r from-blue-600 to-blue-700 text-white p-6 rounded-t-lg">
    <HeaderCloseSlot
      close={
        onClose && (
          <button
            type="button"
            onClick={onClose}
            className="grid h-11 w-11 shrink-0 place-items-center hover:bg-white/10 rounded-lg transition-colors"
            aria-label={t("common.close")}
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
        )
      }
    >
      <div className="flex min-w-0 items-center gap-3">
        <FileText className="w-8 h-8 shrink-0" />
        <div className="min-w-0">
          <h2
            id="denial-decoder-title"
            className="text-2xl font-bold flex flex-wrap items-center gap-2"
          >
            {t("denialDecoder.title")}
            <span className="px-1.5 py-0.5 bg-blue-500 text-white text-[10px] font-bold rounded">
              {t("denialDecoder.ai")}
            </span>
            <span className="px-1.5 py-0.5 bg-amber-700 text-white text-[10px] font-bold rounded">
              BETA
            </span>
          </h2>
          <p className="text-blue-100 text-sm mt-1">
            {t("denialDecoder.subtitle")}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <LLMRecommendationBadge toolId="denial-decoder" />
        <AIStatusBadge onClick={onOpenAISettings} showLabel={false} />
      </div>
    </HeaderCloseSlot>
  </div>
);

const UploadNotices = ({ t, aiStatus, error }) => (
  <>
    {/* Privacy Notice */}
    <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700 rounded-lg p-4">
      <div className="flex items-start gap-3">
        <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-300 flex-shrink-0 mt-0.5" />
        <div className="text-sm text-green-900 dark:text-green-100">
          <p className="font-semibold mb-1">
            {t("denialDecoder.privacyProtected")}
          </p>
          <p className="text-green-800 dark:text-green-200">
            {t("denialDecoder.ocrProcessingLocal")}{" "}
            {aiStatus.isPrivate
              ? t("denialDecoder.aiAnalysisLocal")
              : t("denialDecoder.onlyTextSentToAi")}
          </p>
        </div>
      </div>
    </div>

    {/* AI Setup Message */}
    {!isAnyAIAvailable() && (
      <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-lg p-4">
        <div className="flex items-start gap-3">
          <Lightbulb className="w-5 h-5 text-amber-600 dark:text-amber-300 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-amber-900 dark:text-amber-100">
            <p className="font-semibold mb-1">
              {t("denialDecoder.aiRequired")}
            </p>
            <p className="text-amber-800 dark:text-amber-200">
              {t("denialDecoder.aiSetupMessage")}
            </p>
          </div>
        </div>
      </div>
    )}
    {error && (
      <div
        className="bg-red-50 border border-red-200 rounded-lg p-4"
        role="alert"
        aria-live="polite"
      >
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-red-900">{error}</p>
        </div>
      </div>
    )}
  </>
);

const UploadDropZone = ({
  cameraInputRef,
  fileInputRef,
  handleFileUpload,
  t,
}) => (
  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
    {/* Camera Button */}
    <button
      type="button"
      onClick={() => cameraInputRef.current?.click()}
      className="flex flex-col items-center justify-center gap-3 p-8 border-2 border-dashed border-gray-300 rounded-lg hover:border-blue-500 hover:bg-blue-50 transition-all"
    >
      <Camera className="w-12 h-12 text-blue-600" />
      <div className="text-center">
        <p className="font-semibold text-gray-900">
          {t("denialDecoder.takePhoto")}
        </p>
        <p className="text-xs text-gray-600 mt-1">
          {t("denialDecoder.useYourCamera")}
        </p>
      </div>
    </button>

    {/* File Drop In Button */}
    <button
      type="button"
      onClick={() => fileInputRef.current?.click()}
      className="flex flex-col items-center justify-center gap-3 p-8 border-2 border-dashed border-gray-300 rounded-lg hover:border-blue-500 hover:bg-blue-50 transition-all"
    >
      <Upload className="w-12 h-12 text-blue-600" />
      <div className="text-center">
        <p className="font-semibold text-gray-900">Select Image</p>
        <p className="text-xs text-gray-600 mt-1">
          Choose from files (stays in your browser)
        </p>
      </div>
    </button>

    <input
      ref={cameraInputRef}
      type="file"
      accept="image/*"
      capture="environment"
      onChange={handleFileUpload}
      className="hidden"
    />
    <input
      ref={fileInputRef}
      type="file"
      accept="image/*"
      onChange={handleFileUpload}
      className="hidden"
    />
  </div>
);

const UploadStep = ({
  t,
  aiStatus,
  error,
  cameraInputRef,
  fileInputRef,
  handleFileUpload,
}) => (
  <div className="space-y-6">
    <UploadNotices t={t} aiStatus={aiStatus} error={error} />

    {/* Drop In Buttons */}
    <UploadDropZone
      cameraInputRef={cameraInputRef}
      fileInputRef={fileInputRef}
      handleFileUpload={handleFileUpload}
      t={t}
    />

    {/* Tips */}
    <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
      <p className="text-sm font-semibold text-blue-900 mb-2">
        {t("denialDecoder.tipsTitle")}
      </p>
      <ul className="text-xs text-blue-800 space-y-1 ml-4 list-disc">
        <li>{t("denialDecoder.tipWellLit")}</li>
        <li>{t("denialDecoder.tipNoShadows")}</li>
        <li>{t("denialDecoder.tipEntirePage")}</li>
        <li>{t("denialDecoder.tipSteady")}</li>
      </ul>
    </div>
  </div>
);

const ProcessingStep = ({ t, progress }) => (
  <div className="text-center py-12">
    <Loader className="w-16 h-16 text-blue-600 animate-spin mx-auto mb-4" />
    <p className="text-lg font-semibold text-gray-900 mb-2">
      {t("denialDecoder.readingLetter")}
    </p>
    <p className="text-sm text-gray-600 mb-4">
      {t("denialDecoder.processingLocally")}
    </p>
    <div className="max-w-md mx-auto bg-gray-200 rounded-full h-3 overflow-hidden">
      <div
        className="bg-blue-600 h-full transition-all duration-300"
        style={{ width: `${progress}%` }}
      />
    </div>
    <p className="text-sm text-gray-500 mt-2">{progress}%</p>
  </div>
);

const AnalyzingStep = ({ t }) => (
  <div className="text-center py-12">
    <Loader className="w-16 h-16 text-blue-600 animate-spin mx-auto mb-4" />
    <p className="text-lg font-semibold text-gray-900 mb-2">
      {t("denialDecoder.analyzingDenialReason")}
    </p>
    <p className="text-sm text-gray-600">
      {t("denialDecoder.translatingLegalese")}
    </p>
  </div>
);

const ResultsSummary = ({ t, analysis }) => (
  <>
    {/* Main Analysis */}
    <div
      className={`border-2 rounded-lg p-6 ${getUrgencyColor(analysis.urgency)}`}
    >
      <h3 className="text-xl font-bold mb-2">{t("denialDecoder.whyDenied")}</h3>
      <p className="text-lg font-semibold mb-4">{analysis.denialReason}</p>

      <h4 className="font-semibold text-sm uppercase tracking-wide mb-2">
        {t("denialDecoder.inPlainEnglish")}
      </h4>
      <p className="text-base leading-relaxed mb-4">
        {analysis.simplifiedExplanation}
      </p>

      <h4 className="font-semibold text-sm uppercase tracking-wide mb-2">
        {t("denialDecoder.whatWasMissing")}
      </h4>
      <p className="text-base leading-relaxed">{analysis.whatWasMissing}</p>
    </div>

    {/* Deadline Warning */}
    {analysis.appealDeadline && analysis.appealDeadline !== "Not specified" && (
      <div className="bg-red-50 border-2 border-red-300 rounded-lg p-4">
        <div className="flex items-center gap-3">
          <AlertCircle className="w-6 h-6 text-red-600 flex-shrink-0" />
          <div>
            <p className="font-bold text-red-900">
              {t("denialDecoder.appealDeadline")}
            </p>
            <p className="text-red-800">{analysis.appealDeadline}</p>
          </div>
        </div>
      </div>
    )}
  </>
);

const ResultsRawTextToggle = ({
  t,
  showRawText,
  setShowRawText,
  extractedText,
}) => (
  <div className="text-center">
    <button
      type="button"
      onClick={() => setShowRawText(!showRawText)}
      className="text-sm text-blue-600 hover:text-blue-800 flex items-center gap-2 mx-auto"
    >
      <Eye className="w-4 h-4" />
      {showRawText
        ? t("denialDecoder.hideExtractedText")
        : t("denialDecoder.showExtractedText")}
    </button>

    {showRawText && (
      <div className="mt-4 bg-gray-50 border border-gray-300 rounded-lg p-4 text-left">
        <pre className="text-xs font-mono whitespace-pre-wrap text-gray-700">
          {extractedText}
        </pre>
      </div>
    )}
  </div>
);

// ADR-009: shown when only an off-device AI was configured, so the local
// decision-letter parser ran instead of sending the denial letter off-device.
const OffDeviceNotice = ({ notice }) => {
  if (!notice) return null;
  return (
    <div
      className="bg-amber-50 border border-amber-200 rounded-lg p-4"
      role="status"
    >
      <div className="flex items-start gap-3">
        <Lightbulb
          className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <p className="text-sm text-amber-900">{notice}</p>
      </div>
    </div>
  );
};

const ResultsStep = ({
  t,
  analysis,
  offDeviceNotice,
  showRawText,
  setShowRawText,
  extractedText,
  handleReset,
  onClose,
}) => (
  <div className="space-y-6">
    <OffDeviceNotice notice={offDeviceNotice} />
    <ResultsSummary t={t} analysis={analysis} />

    {/* Next Steps */}
    <div className="bg-white border-2 border-gray-300 rounded-lg p-6">
      <div className="flex items-center gap-2 mb-4">
        <Lightbulb className="w-6 h-6 text-yellow-600" />
        <h3 className="text-lg font-bold text-gray-900">
          {t("denialDecoder.yourNextSteps")}
        </h3>
      </div>
      <ol className="space-y-3">
        {analysis.nextSteps.map((step, index) => (
          <li key={step} className="flex gap-3">
            <span className="font-bold text-blue-600 flex-shrink-0">
              {index + 1}.
            </span>
            <span className="text-gray-800">{step}</span>
          </li>
        ))}
      </ol>
    </div>

    {/* Show Raw Text Toggle */}
    <ResultsRawTextToggle
      t={t}
      showRawText={showRawText}
      setShowRawText={setShowRawText}
      extractedText={extractedText}
    />

    {/* Actions */}
    <div className="flex gap-3">
      <button
        type="button"
        onClick={handleReset}
        className="flex-1 bg-gray-200 text-gray-800 py-3 px-6 rounded-lg font-semibold hover:bg-gray-300 transition-colors"
      >
        {t("denialDecoder.scanAnotherLetter")}
      </button>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="flex-1 bg-blue-600 text-white py-3 px-6 rounded-lg font-semibold hover:bg-blue-700 transition-colors"
        >
          {t("common.close")}
        </button>
      )}
    </div>
  </div>
);

const DenialDecoderView = ({
  t,
  onClose,
  onOpenAISettings,
  step,
  aiStatus,
  error,
  offDeviceNotice,
  cameraInputRef,
  fileInputRef,
  handleFileUpload,
  progress,
  analysis,
  showRawText,
  setShowRawText,
  extractedText,
  handleReset,
}) => (
  <ResponsiveModal
    isOpen
    onClose={onClose}
    size="xl"
    labelledBy="denial-decoder-title"
    header={
      <DenialDecoderHeader
        t={t}
        onClose={onClose}
        onOpenAISettings={onOpenAISettings}
      />
    }
  >
    {/* Upload Step */}
    {step === "upload" && (
      <UploadStep
        t={t}
        aiStatus={aiStatus}
        error={error}
        cameraInputRef={cameraInputRef}
        fileInputRef={fileInputRef}
        handleFileUpload={handleFileUpload}
      />
    )}

    {/* Processing Step */}
    {step === "processing" && <ProcessingStep t={t} progress={progress} />}

    {/* Analyzing Step */}
    {step === "analyzing" && <AnalyzingStep t={t} />}

    {/* Results Step */}
    {step === "results" && analysis && (
      <ResultsStep
        t={t}
        analysis={analysis}
        offDeviceNotice={offDeviceNotice}
        showRawText={showRawText}
        setShowRawText={setShowRawText}
        extractedText={extractedText}
        handleReset={handleReset}
        onClose={onClose}
      />
    )}
  </ResponsiveModal>
);

const DenialDecoder = ({ onClose, onOpenAISettings }) => {
  const { t } = useLanguage();
  const [step, setStep] = useState("upload"); // upload, processing, analyzing, results
  const [extractedText, setExtractedText] = useState("");
  const [analysis, setAnalysis] = useState(null);
  const [error, setError] = useState(null);
  const [offDeviceNotice, setOffDeviceNotice] = useState(null);
  const [progress, setProgress] = useState(0);
  const [showRawText, setShowRawText] = useState(false);
  const [aiStatus, setAIStatus] = useState(getAIStatus());

  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  // Monitor AI status
  useEffect(() => {
    const interval = setInterval(() => {
      setAIStatus(getAIStatus());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      handleImageSelect(file, {
        setStep,
        setError,
        setOffDeviceNotice,
        setProgress,
        setExtractedText,
        setAnalysis,
        onOpenAISettings,
      });
    }
  };

  const handleReset = () => {
    setStep("upload");
    setExtractedText("");
    setAnalysis(null);
    setError(null);
    setOffDeviceNotice(null);
    setProgress(0);
    setShowRawText(false);
  };

  return (
    <DenialDecoderView
      t={t}
      onClose={onClose}
      onOpenAISettings={onOpenAISettings}
      step={step}
      aiStatus={aiStatus}
      error={error}
      offDeviceNotice={offDeviceNotice}
      cameraInputRef={cameraInputRef}
      fileInputRef={fileInputRef}
      handleFileUpload={handleFileUpload}
      progress={progress}
      analysis={analysis}
      showRawText={showRawText}
      setShowRawText={setShowRawText}
      extractedText={extractedText}
      handleReset={handleReset}
    />
  );
};

export default DenialDecoder;
