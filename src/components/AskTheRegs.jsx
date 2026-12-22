import { useState } from "react";
import { Scale, AlertTriangle, ShieldAlert } from "lucide-react";
import ResponsiveModal from "./common/ResponsiveModal";
import { LegalCitationList } from "./LegalCitation";
import CrisisCard from "./CrisisCard";
import { checkTypedText } from "../utils/crisisWatch";
import {
  generateAI,
  getAIStatus,
  isAnyAIAvailable,
} from "../utils/unifiedAIService";
import { smallModelAnswering } from "../utils/smallModelAnswering";
import ModelAnswerCaveat from "./ModelAnswerCaveat";
import { onDeviceModelAnswering } from "../utils/modelAnswerCaveat";
import {
  NEEDS_AI_FOR_ANSWER,
  REGULATION_SEARCH_DISCLOSURE,
  SEARCH_RESULTS_LABEL,
  isReservedPassage,
  passageHeading,
} from "../utils/regulationSearchNotes";
import { AI_DATA_CLASS } from "../utils/aiDataClassPolicy";
import { AIStatusBadge } from "./AIModeSelector";
import {
  answer as answerLegalQuestion,
  retrieveRegulationText,
} from "../services/legalAnswerer";

const MAX_QUESTION_LENGTH = 500;

/**
 * unifiedAIService.generateAI resolves { text, mode }, not a plain string -
 * legalAnswerer.js's dual-LLM split expects deps.generateAI to resolve a
 * string (dualLLM.js does String(raw) on it, so an unwrapped object would
 * silently coerce to "[object Object]" and every question would refuse).
 *
 * ADR-009: "context" - the extractor/synthesizer split here only ever
 * handles retrieved eCFR regulation text (public, app-fetched) plus the
 * veteran's own typed question, never an uploaded/pasted document. Declared
 * explicitly so this legitimately off-device-eligible flow doesn't fail
 * closed to "document" by omission.
 */
async function generateAIText(prompt, options) {
  const result = await generateAI(prompt, {
    ...options,
    dataClass: AI_DATA_CLASS.CONTEXT,
    answerChecks: options?.taskType !== "extraction",
    skipCrisisCheck: true, // handleAsk checks the question before any call
  });
  if (typeof result === "string") return result;
  return result?.text ?? "";
}

function AskTheRegsIntro() {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-blue-50 p-3 text-sm text-blue-900 dark:bg-blue-900/20 dark:text-blue-200">
      <Scale className="mt-0.5 h-4 w-4 shrink-0" />
      <p>
        Ask a question about VA disability regulations (38 CFR Part 4). Answers
        cite the specific regulation and when it was last fetched.{" "}
        <strong>Not legal advice</strong> - verify with an accredited VSO or
        attorney before relying on it.
      </p>
    </div>
  );
}

function AskTheRegsQuestionForm({
  question,
  setQuestion,
  isAsking,
  handleSubmit,
}) {
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor="ask-the-regs-input"
          className="text-sm font-medium text-gray-700 dark:text-gray-300"
        >
          Your question
        </label>
        <AIStatusBadge />
      </div>

      <form
        id="ask-the-regs-form"
        onSubmit={handleSubmit}
        className="space-y-2"
      >
        <textarea
          id="ask-the-regs-input"
          value={question}
          onChange={(e) =>
            setQuestion(e.target.value.slice(0, MAX_QUESTION_LENGTH))
          }
          placeholder='e.g. "How does VA combine multiple disability ratings?"'
          rows={3}
          maxLength={MAX_QUESTION_LENGTH}
          disabled={isAsking}
          className="w-full min-h-[44px] rounded-lg border border-gray-300 p-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
        />
        <div className="text-right text-xs text-gray-600 dark:text-gray-400">
          {question.length}/{MAX_QUESTION_LENGTH}
        </div>
      </form>
    </>
  );
}

const SEARCH_ONLY_TITLE = "Search results, not an AI answer";

// ADR-010 sections 11 and 14: a small-class model is not asked to answer. The
// veteran asked for this search, so it is shown, labelled as a search. Every
// passage sits under its section number and heading, a reserved section is
// never shown, and the first-use download of the search model is disclosed.
function SearchOnlyResult({ passages, needsAI }) {
  const shown = passages.filter((passage) => !isReservedPassage(passage));
  return (
    <div className="space-y-3">
      <div
        role="note"
        aria-label={SEARCH_ONLY_TITLE}
        className="rounded-lg border-2 border-blue-700 bg-blue-50 p-3 text-sm text-blue-950 dark:border-blue-400 dark:bg-blue-950 dark:text-blue-50"
      >
        <p className="min-w-0">{SEARCH_RESULTS_LABEL}</p>
        <p className="mt-2 min-w-0 text-xs">{REGULATION_SEARCH_DISCLOSURE}</p>
        {needsAI && (
          <p className="mt-2 min-w-0 text-xs">{NEEDS_AI_FOR_ANSWER}</p>
        )}
      </div>
      {shown.length === 0 && (
        <p className="text-sm text-gray-800 dark:text-gray-200">
          The search found no regulation text for that question. Try naming the
          condition or the rule you are asking about.
        </p>
      )}
      {shown.map((passage) => (
        <div
          key={`${passage.citation}-${passage.text.slice(0, 40)}`}
          className="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700"
        >
          <h3 className="min-w-0 break-words text-base font-bold text-gray-900 dark:text-white">
            {passageHeading(passage)}
          </h3>
          <p className="min-w-0 whitespace-pre-wrap break-words text-sm text-gray-800 dark:text-gray-200">
            {passage.text}
          </p>
          <LegalCitationList citations={[passage]} />
        </div>
      ))}
    </div>
  );
}

function AskTheRegsResult({ aiAvailable, error, result, onRetry }) {
  if (result?.passages) {
    return (
      <SearchOnlyResult passages={result.passages} needsAI={result.needsAI} />
    );
  }
  return (
    <>
      {!aiAvailable && (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          No AI mode is set up yet. Ask still searches the regulations and shows
          the closest text. Tap the AI status above to set up an AI mode for a
          written answer.
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="space-y-2 rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-900/20 dark:text-red-300"
        >
          <p className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[44px] rounded-lg bg-red-700 px-4 py-2 font-semibold text-white hover:bg-red-800"
          >
            Try again
          </button>
        </div>
      )}

      {result?.injectionAttempt && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-900/20 dark:text-red-300"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{result.answer}</p>
        </div>
      )}

      {result && !result.injectionAttempt && (
        <div className="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
          <p className="whitespace-pre-wrap text-sm text-gray-800 dark:text-gray-200">
            {result.answer}
          </p>
          {result.modelWritten && <ModelAnswerCaveat />}
          <LegalCitationList citations={result.citations} />
        </div>
      )}
    </>
  );
}

// The search needs no AI model: with none set up, or with only a small-class
// one, it is shown as a search, not as an answer.
async function searchOrAnswer(question, aiAvailable) {
  const status = getAIStatus();
  if (!aiAvailable || smallModelAnswering(status)) {
    return {
      passages: await retrieveRegulationText(question),
      needsAI: !aiAvailable,
    };
  }
  return {
    ...(await answerLegalQuestion(question, { generateAI: generateAIText })),
    modelWritten: onDeviceModelAnswering(status),
  };
}

/**
 * AskTheRegs - S23. Wires the security-critical dual-LLM answerer
 * (src/services/legalAnswerer.js, built + eval-gated in S18-S22) into a
 * user-facing modal for the first time. Wiring only: no changes to the
 * PII-scrub / dual-LLM / spotlighting security architecture.
 */
export default function AskTheRegs({ onClose }) {
  const [question, setQuestion] = useState("");
  const [isAsking, setIsAsking] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [crisisLevel, setCrisisLevel] = useState(null);

  const aiAvailable = isAnyAIAvailable();

  const handleAsk = async () => {
    const trimmed = question.trim();
    if (!trimmed) return;
    setError(null);
    setResult(null);
    const level = checkTypedText(trimmed, "ask-the-regs");
    setCrisisLevel(level);
    if (level === "page") return;
    setIsAsking(true);
    try {
      setResult(await searchOrAnswer(trimmed, aiAvailable));
    } catch (err) {
      console.error("Ask the Regs error:", err);
      setError(
        aiAvailable && !smallModelAnswering(getAIStatus())
          ? "Something went wrong answering that question. Try again."
          : "The regulation search could not run. Try again.",
      );
    } finally {
      setIsAsking(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    handleAsk();
  };

  return (
    <ResponsiveModal
      isOpen
      onClose={onClose}
      size="lg"
      title="Ask the Regs"
      labelledBy="ask-the-regs-title"
      footer={
        <button
          type="submit"
          form="ask-the-regs-form"
          disabled={isAsking || !question.trim()}
          className="min-h-[44px] w-full rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
        >
          {isAsking ? "Asking…" : "Ask"}
        </button>
      }
    >
      <div className="space-y-4">
        <AskTheRegsIntro />
        <AskTheRegsQuestionForm
          question={question}
          setQuestion={setQuestion}
          isAsking={isAsking}
          handleSubmit={handleSubmit}
        />
        {crisisLevel && <CrisisCard />}
        <AskTheRegsResult
          aiAvailable={aiAvailable}
          error={error}
          result={result}
          onRetry={handleAsk}
        />
      </div>
    </ResponsiveModal>
  );
}
