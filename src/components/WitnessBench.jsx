/**
 * Vet-Rate.org - The Witness Bench Component
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * "Buddy Letter Wizard" - AI-powered interview for spouses, family members, and battle buddies
 * Generates VA Form 21-10210 (Lay/Witness Statement) focusing on observable behaviors
 *
 * The key insight: Veterans downplay their symptoms. Witnesses see the truth.
 * This tool asks the RIGHT questions to get powerful buddy statements.
 */

import { useState, useCallback, useRef } from "react";
import { useLanguage } from "../contexts/LanguageContext";
import ResponsiveModal from "./common/ResponsiveModal";
import { smallModelAnswering } from "../utils/smallModelAnswering";
import { UnsavedEditDialog } from "./common/ChoiceDialog";
import useAskBeforeClose from "../hooks/useAskBeforeClose";
import HeaderCloseSlot from "./common/HeaderCloseSlot";
import { saveClaim } from "../utils/claimsStorage";
import {
  generateAI,
  isAnyAIAvailable,
  getAIStatus,
} from "../utils/unifiedAIService";
import { AI_DATA_CLASS } from "../utils/aiDataClassPolicy";
import { DRAFT_PATH } from "../utils/writerDraftCheck";
import { downloadDraft } from "../utils/draftExport";
import { copyDraftText, exportFailureMessage } from "../utils/exportBlanks";
import {
  WITNESS_DRAFT_NOTE,
  buildWitnessStatementBody,
  witnessRelationshipLabel,
} from "../utils/writerTemplates";
import StandardDraftNotice from "./common/StandardDraftNotice";
import { AIStatusBadge } from "./AIModeSelector";
import { LLMRecommendationBadge } from "./LLMRecommendation";
import SmartAILoadButton from "./SmartAILoadButton";
import ShareButton from "./ShareButton";
import ReportBugLink from "./ReportBugLink";
import VoiceInputButton from "./VoiceInput";
import CrisisWatch from "./CrisisWatch";
import {
  getVeteranAIContext,
  saveAnalysisResults,
  PACKET_DOC_TYPES,
} from "../utils/veteranContextProvider";
import { updatePacketDocument } from "../utils/myPacketManager";
import {
  substituteVeteranNamePlaceholder,
  resolveVeteranDisplayName,
} from "../utils/aiStatementHelper";
import useCloseLabel from "../hooks/useCloseLabel";

/**
 * Relationship types that affect the interview questions
 * Labels are translation keys that get resolved via getRelationshipLabel()
 */
const RELATIONSHIP_TYPES = [
  { value: "spouse", labelKey: "relationshipSpouse", icon: "💑" },
  { value: "parent", labelKey: "relationshipParent", icon: "👨‍👩‍👧" },
  { value: "child", labelKey: "relationshipChild", icon: "👨‍👧" },
  { value: "sibling", labelKey: "relationshipSibling", icon: "👫" },
  { value: "friend", labelKey: "relationshipFriend", icon: "🤝" },
  { value: "buddy", labelKey: "relationshipBuddy", icon: "🎖️" },
  { value: "coworker", labelKey: "relationshipCoworker", icon: "💼" },
  { value: "neighbor", labelKey: "relationshipNeighbor", icon: "🏠" },
];

/**
 * Common condition categories for tailored questions
 * Labels are translation keys that get resolved via t()
 */
const CONDITION_CATEGORIES = {
  mental: {
    labelKey: "categoryMental",
    conditions: [
      "ptsd",
      "depression",
      "anxiety",
      "bipolar",
      "panic",
      "sleep",
      "insomnia",
      "nightmare",
    ],
  },
  physical: {
    labelKey: "categoryPhysical",
    conditions: [
      "back",
      "spine",
      "knee",
      "shoulder",
      "neck",
      "arthritis",
      "pain",
      "mobility",
      "fibromyalgia",
    ],
  },
  neurological: {
    labelKey: "categoryNeurological",
    conditions: [
      "tbi",
      "headache",
      "migraine",
      "neuropathy",
      "tremor",
      "memory",
      "cognitive",
    ],
  },
  hearing: {
    labelKey: "categoryHearing",
    conditions: ["hearing", "tinnitus", "deaf", "ear"],
  },
  respiratory: {
    labelKey: "categoryRespiratory",
    conditions: ["asthma", "breathing", "sleep apnea", "copd", "lung"],
  },
  other: {
    labelKey: "categoryOther",
    conditions: [],
  },
};

const buildRelationshipContextQuestion = () => ({
  id: "relationship_context",
  question: `How long have you known the veteran, and in what capacity? (living together, see each other daily, etc.)`,
  placeholder:
    'Example: "I have been married to [Veteran] for 15 years and we live together."',
});

const buildMentalHealthQuestions = (relationship) => {
  const questions = [];

  if (["spouse", "parent", "child", "sibling"].includes(relationship)) {
    questions.push(
      {
        id: "sleep_behavior",
        question: `Describe the veteran's sleep behavior. Do they have nightmares? Do they talk or scream in their sleep? Do they sleep separately from others?`,
        placeholder:
          'Example: "He often wakes up drenched in sweat, yelling. I sleep in a separate room now because he once struck out in his sleep."',
      },
      {
        id: "social_withdrawal",
        question: `Tell me about a time you had to cancel plans or leave a social event because of the veteran's condition. Does the veteran avoid crowds or public places?`,
        placeholder:
          'Example: "We haven\'t been to a restaurant in 3 years. Last time we tried, he became agitated when seated with his back to the door."',
      },
      {
        id: "emotional_changes",
        question: `How has the veteran's personality changed since their service? Are there hobbies or activities they used to enjoy but stopped doing?`,
        placeholder:
          "Example: \"He used to love coaching our kids' baseball team. Now he won't go near the field because he says the loud noises trigger him.\"",
      },
    );
  }

  if (relationship === "buddy") {
    questions.push({
      id: "service_comparison",
      question: `How was the veteran during your time serving together? How is that different from how they are now?`,
      placeholder:
        'Example: "In country, he was sharp, always on point. Now when we meet up, he seems distant, jumpy at loud noises."',
    });
  }

  questions.push({
    id: "anger_irritability",
    question: `Have you witnessed outbursts of anger, irritability, or emotional reactions that seem out of proportion? Describe a specific incident.`,
    placeholder:
      'Example: "Last month, when a car backfired, he dropped to the ground and it took 10 minutes to calm him down."',
  });

  return questions;
};

const buildPhysicalQuestions = () => [
  {
    id: "daily_tasks",
    question: `What everyday tasks have you observed the veteran struggling with? Does the veteran need help with things like putting on socks, tying shoes, or getting out of bed?`,
    placeholder:
      'Example: "I have to help him put on his socks every morning because he cannot bend over. He uses a grabber tool for anything on the floor."',
  },
  {
    id: "mobility_changes",
    question: `How has the veteran's ability to move around changed? Do they use any assistive devices? How far can they walk before needing to rest?`,
    placeholder:
      'Example: "He used to run marathons. Now he uses a cane and can only walk about 100 yards before his back seizes up."',
  },
  {
    id: "pain_observations",
    question: `Describe how you can tell when the veteran is in pain. What does their body language look like? Do they take medications frequently?`,
    placeholder:
      'Example: "He grimaces when getting up from chairs. I see him reach for his back constantly. He takes ibuprofen like candy."',
  },
  {
    id: "activity_limitations",
    question: `What activities has the veteran had to give up because of their physical condition? What do they avoid doing?`,
    placeholder:
      'Example: "He can no longer play with our grandchildren on the floor. He avoids stairs and hasn\'t been able to mow the lawn in 3 years."',
  },
];

const buildNeurologicalQuestions = () => [
  {
    id: "memory_issues",
    question: `Have you noticed memory problems? Does the veteran forget conversations, appointments, or important dates? Give a specific example.`,
    placeholder:
      'Example: "He forgot our daughter\'s birthday last year. He often repeats the same story in a single conversation without realizing it."',
  },
  {
    id: "headache_frequency",
    question: `How often do you see the veteran suffering from headaches or migraines? What do they do when they have one?`,
    placeholder:
      'Example: "At least 3-4 times a week, he goes to a dark room for hours. He can\'t tolerate any light or noise during these episodes."',
  },
  {
    id: "cognitive_changes",
    question: `Have you noticed changes in the veteran's ability to concentrate, make decisions, or process information?`,
    placeholder:
      'Example: "He used to be so sharp with finances. Now I handle all the bills because he gets confused and overwhelmed."',
  },
];

const buildHearingQuestions = () => [
  {
    id: "communication_struggles",
    question: `How does the veteran's hearing affect your daily communication? Do they ask you to repeat yourself? Do you have to face them when speaking?`,
    placeholder:
      'Example: "I have to tap his shoulder before speaking and face him directly. He misses phone calls constantly."',
  },
  {
    id: "tinnitus_impact",
    question: `If they have tinnitus (ringing in ears), how does it affect them? Do they need background noise to sleep? Do they seem distracted by it?`,
    placeholder:
      'Example: "He sleeps with a fan on full blast. In quiet rooms, I see him rubbing his ears and looking distressed."',
  },
];

const buildRespiratoryQuestions = () => [
  {
    id: "breathing_observations",
    question: `Describe the veteran's breathing difficulties you have witnessed. When do they occur? What does it look like?`,
    placeholder:
      'Example: "He gets winded just walking up the stairs. I hear him wheezing at night even with his CPAP machine."',
  },
];

const buildClosingQuestions = () => [
  {
    id: "work_impact",
    question: `How has the veteran's condition affected their ability to work? Have they missed work, been written up, or lost jobs?`,
    placeholder:
      "Example: \"He's lost two jobs in the past year. He can't sit for long periods and has to call out frequently for medical appointments.\"",
  },
  {
    id: "overall_impact",
    question: `In your own words, how has this condition changed the veteran's quality of life? What is the one thing you most want the VA to understand?`,
    placeholder:
      'Example: "He is not the same person who left for deployment. The strong, confident man I married now barely leaves the house."',
  },
];

/**
 * Base interview questions by relationship and condition type
 * These are the "good" questions that elicit observable behaviors
 */
const getBaseQuestions = (relationship, conditionCategory) => {
  const questions = [buildRelationshipContextQuestion()];

  // Mental health specific questions
  if (conditionCategory === "mental") {
    questions.push(...buildMentalHealthQuestions(relationship));
  }

  // Physical / musculoskeletal questions
  if (conditionCategory === "physical") {
    questions.push(...buildPhysicalQuestions());
  }

  // Neurological questions
  if (conditionCategory === "neurological") {
    questions.push(...buildNeurologicalQuestions());
  }

  // Hearing / Tinnitus questions
  if (conditionCategory === "hearing") {
    questions.push(...buildHearingQuestions());
  }

  // Respiratory questions
  if (conditionCategory === "respiratory") {
    questions.push(...buildRespiratoryQuestions());
  }

  // Universal closing questions
  questions.push(...buildClosingQuestions());

  return questions;
};

/**
 * Generate interview questions using AI based on relationship and condition
 */
const generateAIQuestions = async (
  relationship,
  condition,
  conditionCategory,
  veteranContext = "",
) => {
  // Check if ANY AI is available
  if (!isAnyAIAvailable()) {
    throw new Error(
      "No AI available. Please configure an API key or enable Local AI.",
    );
  }

  const relationshipLabel =
    RELATIONSHIP_TYPES.find((r) => r.value === relationship)?.label ||
    relationship;

  const contextBlock = veteranContext
    ? `\nVETERAN CASE DATA (use for accurate service details and condition specifics):\n${veteranContext}\n`
    : "";

  const prompt = `You are a Gentle Interviewer helping a veteran's family member write a "Lay Statement" (VA Form 21-10210).

CONTEXT:
- Relationship to veteran: ${relationshipLabel}
- Condition being claimed: ${condition}
- Condition category: ${conditionCategory}
${contextBlock}

YOUR GOAL:
Generate 4 specific, probing interview questions to help this ${relationshipLabel.toLowerCase()} describe how the veteran's ${condition} affects daily life.

RULES:
1. Ask for STORIES and SPECIFIC EXAMPLES, not yes/no questions
2. Focus on OBSERVABLE behaviors and changes (what they can SEE, HEAR, WITNESS)
3. DO NOT ask for medical opinions or diagnoses
4. Ask about things that would be powerful evidence for the VA

BAD QUESTION: "Is the veteran depressed?"
GOOD QUESTION: "Does the veteran have hobbies they used to love but stopped doing? Tell me about that change."

BAD QUESTION: "Is their back pain severe?"
GOOD QUESTION: "Describe a time you saw the veteran struggle with a simple task like putting on shoes or picking something up from the floor."

Return EXACTLY 4 questions in this JSON format:
{
  "questions": [
    {"id": "q1", "question": "Question text here", "placeholder": "Example response here"},
    {"id": "q2", "question": "Question text here", "placeholder": "Example response here"},
    {"id": "q3", "question": "Question text here", "placeholder": "Example response here"},
    {"id": "q4", "question": "Question text here", "placeholder": "Example response here"}
  ]
}`;

  // Use unified AI service - ADR-009: "context" - condition/relationship
  // metadata only, no document text.
  const response = await generateAI(prompt, {
    dataClass: AI_DATA_CLASS.CONTEXT,
    temperature: 0.7,
    maxTokens: 1024,
    expectJSON: true,
  });

  // generateAI returns { text, mode } object - extract the text content
  const text = response?.text || response;
  const textStr = typeof text === "string" ? text : JSON.stringify(text);

  // Extract JSON from response (first "{" through the last "}")
  const jsonStart = textStr.indexOf("{");
  const jsonEnd = textStr.lastIndexOf("}");
  if (jsonStart === -1 || jsonEnd === -1 || jsonEnd < jsonStart) {
    throw new Error("Invalid response format");
  }

  const parsed = JSON.parse(textStr.slice(jsonStart, jsonEnd + 1));
  return parsed.questions;
};

/**
 * The witness statement and how it was built, in the shape the writing
 * tools share. It is the witness's own answers, as typed, in the Bench's
 * standard statement. No model is asked to reword them: a model rewording a
 * witness's note about the veteran ("Lights off at the desk") wrote it as
 * the witness's own act ("I turned off the lights"), and a witness signs
 * this under penalty of law. A fragment stays a fragment for the witness to
 * finish.
 */
// Exported (test-only, per this codebase's underscore-prefix convention) so
// tests and the golden-set evaluation call the function the Bench calls.
export const _compileWitnessStatement = (relationship, condition, answers) => ({
  statement: compileStatementWithoutAI(relationship, condition, answers),
  draftPath: DRAFT_PATH.TEMPLATE,
  draftNote: WITNESS_DRAFT_NOTE,
  draftRejectReasons: [],
  passages: { sent: 0, accepted: 0, unchanged: 0, rejected: 0 },
  passageOutcomes: [],
});

const ATTESTATION_WARNING =
  "Before signing, read every sentence and confirm it describes something YOU personally witnessed and know to be true. A buddy/lay statement is submitted to the VA under penalty of law (18 U.S.C. § 1001) - a knowingly false statement is a federal crime. Edit anything that is not accurate.";
const WITNESS_NAME_BLANK = "Witness printed name";

/**
 * Fill in, on the device and after any model call, the names the app and
 * the witness already hold: the veteran's for "[Veteran]", and the name the
 * witness typed for the printed-name line. Neither is ever offered to the
 * model.
 */
// Exported (test-only, per this codebase's underscore-prefix convention).
export const _finishWitnessStatement = (
  statement,
  { veteranName, witnessName } = {},
) => {
  const named = substituteVeteranNamePlaceholder(statement, veteranName);
  const printed = (witnessName ?? "").trim();
  if (!printed) return named;
  const at = named.lastIndexOf(WITNESS_NAME_BLANK);
  return at < 0
    ? named
    : named.slice(0, at) +
        printed +
        named.slice(at + WITNESS_NAME_BLANK.length);
};

/**
 * Generate statement without AI (template-based)
 */
const compileStatementWithoutAI = (relationship, condition, answers) => {
  const relationshipLabel = witnessRelationshipLabel(relationship);
  const currentDate = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  let statement = `STATEMENT IN SUPPORT OF CLAIM (VA FORM 21-10210)\n`;
  statement += `Witness Type: ${relationshipLabel}\n`;
  statement += `Regarding: ${condition}\n`;
  statement += `Date: ${currentDate}\n\n`;
  statement += `---\n\n`;

  statement += `${buildWitnessStatementBody(answers)}\n\n`;

  // AIS-03 / LEGAL-03: do not pre-assert "I certify ... true and correct" above a
  // blank signature line - that presents AI-drafted testimony as already attested.
  // Make the attestation contingent on the witness reading, verifying, and signing,
  // and warn about the federal false-statement statute the witness signs under.
  statement += `--- WITNESS ATTESTATION (read before you sign) ---\n`;
  statement += `${ATTESTATION_WARNING}\n\n`;
  statement += `By signing below, I attest that I have read the statement above, that it reflects my own personal knowledge, and that it is true and correct to the best of my knowledge and belief:\n\n`;
  statement += `Respectfully submitted,\n\n`;
  statement += `_______________________________\n`;
  statement += `Witness signature\n\n`;
  statement += `_______________________________\n`;
  statement += `${WITNESS_NAME_BLANK}\n\n`;
  statement += `_______________________________\n`;
  statement += `Date signed\n\n`;
  statement += `Contact Information:\n`;
  statement += `Phone: ___________________\n`;
  statement += `Email: ___________________\n`;

  return statement;
};

/**
 * Determine condition category from condition name
 */
const detectConditionCategory = (conditionName) => {
  const lowerCondition = conditionName.toLowerCase();

  for (const [category, data] of Object.entries(CONDITION_CATEGORIES)) {
    if (data.conditions.some((c) => lowerCondition.includes(c))) {
      return category;
    }
  }
  return "other";
};

// Helper to get translated relationship label
const getRelationshipLabel = (relationshipValue, t) => {
  const rel = RELATIONSHIP_TYPES.find((r) => r.value === relationshipValue);
  return rel ? t("witnessBench", rel.labelKey) : relationshipValue;
};

const SAVE_FAILED =
  "The statement could not be saved on this device. It is still here. Download it or copy the text so you do not lose it, then try saving again.";
const DOWNLOAD_FAILED =
  "The download did not work. The statement is still here. Try the other format, or copy the text.";

/**
 * Save the statement as it stands on screen to My Packet. Nothing is saved
 * until the witness asks, so My Packet never holds a copy without their
 * edits. Saving again updates the same claim and the same packet document
 * (`documentId`, from the first save); it never makes a second. Returns
 * null when it could not be saved, otherwise a promise of the document id.
 */
const saveWitnessStatementToPacket = (
  { condition, relationship, generatedStatement, witnessName, answers },
  t,
  documentId,
) => {
  const saved = saveClaim({
    conditionName: condition,
    parentCondition: null,
    status: "Evidence Gathered",
    evidence: [
      {
        type: "Buddy Statement",
        description: `Lay/Witness Statement (Form 21-10210) from ${getRelationshipLabel(relationship, t)}`,
        statement: generatedStatement,
        relationship: relationship,
        witness: witnessName,
        dateSaved: new Date().toISOString(),
      },
    ],
    notes: `Buddy statement from ${getRelationshipLabel(relationship, t)} regarding observable behaviors and functional impacts.`,
  });
  if (!saved) return null;
  const document = {
    rawText: generatedStatement,
    extractedData: {
      relationship,
      condition,
      answers,
      statementLength: generatedStatement.length,
    },
  };
  const filed = documentId
    ? updatePacketDocument(documentId, document).then(() => documentId)
    : saveAnalysisResults({
        toolName: "Witness Bench",
        classification: PACKET_DOC_TYPES.BUDDY_STATEMENT,
        ...document,
      }).then((result) => result?.documentId ?? null);
  return filed.catch((err) => {
    console.warn("Failed to save buddy statement:", err);
    return documentId ?? null;
  });
};

const SIGNING_NOTICE =
  "The witness must read every sentence, confirm it is their own personal knowledge, edit anything inaccurate, and sign. Filed with the VA under penalty of law (18 U.S.C. 1001 - knowingly false statements are a federal crime).";

// The line a downloaded statement opens with, so the warning travels with
// the file. ASCII only: the PDF's standard font has no section sign.
const WITNESS_FILE_BANNER = `DRAFT - not a sworn statement. ${SIGNING_NOTICE}`;

/**
 * Copy to clipboard. Returns the message to show when the copy was stopped
 * because a blank is still in the statement, otherwise null.
 */
const copyWitnessStatement = async (generatedStatement, t) => {
  try {
    await copyDraftText(generatedStatement);
    alert(t("witnessBench", "statementCopied"));
  } catch (err) {
    const message = exportFailureMessage(err, null);
    if (message) return message;
    console.error("Copy failed:", err);
  }
  return null;
};

const getQuestionNavButtonClass = (isCurrent, isAnswered) => {
  if (isCurrent) return "bg-purple-600 text-white";
  if (isAnswered) {
    return "bg-green-100 dark:bg-green-900/50 text-green-700 dark:text-green-300";
  }
  return "bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600";
};

function useWizardStepState() {
  const [step, setStep] = useState(1);
  const [relationship, setRelationship] = useState("");
  const [condition, setCondition] = useState("");
  const [, setConditionCategory] = useState("");
  const [witnessName, setWitnessName] = useState("");

  return {
    step,
    setStep,
    relationship,
    setRelationship,
    condition,
    setCondition,
    setConditionCategory,
    witnessName,
    setWitnessName,
  };
}

function useInterviewQAState() {
  const [questions, setQuestions] = useState([]);
  const [questionsNote, setQuestionsNote] = useState(null);
  const [answers, setAnswers] = useState({});
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);

  const updateAnswer = (questionId, value) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  };

  return {
    questions,
    setQuestions,
    questionsNote,
    setQuestionsNote,
    answers,
    setAnswers,
    updateAnswer,
    currentQuestionIndex,
    setCurrentQuestionIndex,
  };
}

function useAIFlowState() {
  // AI state - now checks actual availability
  const aiAvailable = isAnyAIAvailable();
  const aiStatus = getAIStatus();
  const [useAI, setUseAI] = useState(aiAvailable);
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(false);
  const [isGeneratingStatement, setIsGeneratingStatement] = useState(false);
  const [error, setError] = useState(null);

  return {
    aiAvailable,
    aiStatus,
    useAI,
    setUseAI,
    isLoadingQuestions,
    setIsLoadingQuestions,
    isGeneratingStatement,
    setIsGeneratingStatement,
    error,
    setError,
  };
}

function useOutputState() {
  const [generatedStatement, setGeneratedStatement] = useState("");
  // The statement as the app built it, to tell when the witness changed it.
  const [builtStatement, setBuiltStatement] = useState("");
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);
  const [savedItem, setSavedItem] = useState(null);
  const [draftNote, setDraftNote] = useState(null);
  const [outputError, setOutputError] = useState(null);

  return {
    generatedStatement,
    setGeneratedStatement,
    builtStatement,
    setBuiltStatement,
    draftNote,
    setDraftNote,
    outputError,
    setOutputError,
    showDownloadMenu,
    setShowDownloadMenu,
    savedItem,
    setSavedItem,
  };
}

/**
 * Move to interview step - load questions
 */
function useStartInterview({
  t,
  relationship,
  condition,
  useAI,
  aiAvailable,
  setError,
  setConditionCategory,
  setIsLoadingQuestions,
  setQuestions,
  setQuestionsNote,
  setStep,
}) {
  return useCallback(async () => {
    if (!relationship || !condition) {
      setError(t("witnessBench", "selectRelationshipAndCondition"));
      return;
    }

    setError(null);
    const category = detectConditionCategory(condition);
    setConditionCategory(category);

    // A small on-device model is not asked to write questions.
    const smallModel =
      useAI && aiAvailable && smallModelAnswering(getAIStatus());
    setQuestionsNote(
      smallModel ? t("witnessBench", "smallModelQuestionsNote") : null,
    );

    // Try AI questions first if available and enabled
    if (useAI && aiAvailable && !smallModel) {
      setIsLoadingQuestions(true);
      try {
        // Load veteran context for smarter questions
        const veteranContext = await getVeteranAIContext({
          maxPacketTokens: 500,
        });
        const aiQuestions = await generateAIQuestions(
          relationship,
          condition,
          category,
          veteranContext,
        );

        // Combine AI questions with base questions
        const baseQuestions = getBaseQuestions(relationship, category);
        const combinedQuestions = [
          baseQuestions[0], // Always start with relationship context
          ...aiQuestions,
          ...baseQuestions.slice(-2), // Always end with work impact and overall impact
        ];

        setQuestions(combinedQuestions);
        setStep(2);
      } catch (err) {
        console.error("AI question generation failed:", err);
        // Fall back to base questions
        setQuestions(getBaseQuestions(relationship, category));
        setStep(2);
      } finally {
        setIsLoadingQuestions(false);
      }
    } else {
      // Use base questions without AI
      setQuestions(getBaseQuestions(relationship, category));
      setStep(2);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relationship, condition, useAI, aiAvailable]);
}

/**
 * Generate the final statement: the witness's answers as typed, with the
 * names the app and the witness already hold filled in on the device.
 */
function useGenerateStatement({
  relationship,
  condition,
  witnessName,
  answers,
  setError,
  setIsGeneratingStatement,
  output,
  setStep,
}) {
  return useCallback(async () => {
    setError(null);
    output.setOutputError(null);
    setIsGeneratingStatement(true);

    const drafted = _compileWitnessStatement(relationship, condition, answers);
    const built = _finishWitnessStatement(drafted.statement, {
      veteranName: await resolveVeteranDisplayName(),
      witnessName,
    });
    output.setGeneratedStatement(built);
    output.setBuiltStatement(built);
    output.setDraftNote(drafted.draftNote);
    setStep(3);
    setIsGeneratingStatement(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relationship, condition, witnessName, answers]);
}

function useWitnessBench(t) {
  const wizard = useWizardStepState();
  const interview = useInterviewQAState();
  const ai = useAIFlowState();
  const output = useOutputState();

  const startInterview = useStartInterview({
    t,
    relationship: wizard.relationship,
    condition: wizard.condition,
    useAI: ai.useAI,
    aiAvailable: ai.aiAvailable,
    setError: ai.setError,
    setConditionCategory: wizard.setConditionCategory,
    setIsLoadingQuestions: ai.setIsLoadingQuestions,
    setQuestions: interview.setQuestions,
    setQuestionsNote: interview.setQuestionsNote,
    setStep: wizard.setStep,
  });

  const generateStatement = useGenerateStatement({
    relationship: wizard.relationship,
    condition: wizard.condition,
    witnessName: wizard.witnessName,
    answers: interview.answers,
    setError: ai.setError,
    setIsGeneratingStatement: ai.setIsGeneratingStatement,
    output,
    setStep: wizard.setStep,
  });

  const startOver = () => {
    wizard.setStep(1);
    wizard.setRelationship("");
    wizard.setCondition("");
    interview.setQuestions([]);
    interview.setQuestionsNote(null);
    interview.setAnswers({});
    interview.setCurrentQuestionIndex(0);
    output.setGeneratedStatement("");
    output.setBuiltStatement("");
    output.setDraftNote(null);
    output.setOutputError(null);
    output.setSavedItem(null);
  };

  return {
    wizard,
    interview,
    ai,
    output,
    startInterview,
    generateStatement,
    startOver,
  };
}

const WitnessBenchHeader = ({
  t,
  onClose,
  onOpenAISettings,
  onReportBug,
  contentRef,
}) => {
  const closeLabel = useCloseLabel();
  return (
    <div className="flex-shrink-0 bg-gradient-to-r from-violet-600 to-purple-600 p-4 shadow-lg rounded-t-xl">
      <HeaderCloseSlot
        close={
          <button
            type="button"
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
        <div className="flex min-w-0 items-center gap-3">
          <span className="text-3xl shrink-0">👥</span>
          <div className="min-w-0">
            <h2
              id="witness-bench-title"
              className="text-xl font-bold text-white flex flex-wrap items-center gap-2"
            >
              {t("witnessBench", "title")}
              <span className="px-1.5 py-0.5 bg-violet-500 text-white text-[10px] font-bold rounded">
                {t("witnessBench", "aiBadge")}
              </span>
              <span className="px-1.5 py-0.5 bg-amber-700 text-white text-[10px] font-bold rounded">
                {t("witnessBench", "betaBadge")}
              </span>
            </h2>
            <p className="text-sm text-violet-100">
              {t("witnessBench", "subtitle")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* AI status and model badges. Not shown while a small on-device
            model would answer: the interview then uses the built-in
            questions and no model is asked. */}
          {!smallModelAnswering(getAIStatus()) && (
            <>
              <LLMRecommendationBadge toolId="witness-bench" />
              <AIStatusBadge onClick={onOpenAISettings} />
            </>
          )}
          <ShareButton
            targetRef={contentRef}
            filename="witness-statement"
            variant="icon"
          />
          {onReportBug && (
            <ReportBugLink
              onClick={onReportBug}
              variant="light"
              moduleName="The Witness Bench"
            />
          )}
        </div>
      </HeaderCloseSlot>
    </div>
  );
};

const WitnessBenchIntro = ({ t }) => (
  <>
    {/* Info Banner */}
    <div className="bg-purple-50 dark:bg-purple-900/30 border-l-4 border-purple-500 p-4 mb-6 rounded-r-lg">
      <div className="flex items-start gap-3">
        <span className="text-2xl">💡</span>
        <div>
          <h3 className="font-bold text-purple-800 dark:text-purple-200">
            {t("witnessBench", "whyBuddyStatementsMatter")}
          </h3>
          <p className="text-purple-700 dark:text-purple-300 text-sm mt-1">
            {t("witnessBench", "buddyStatementExplanation")}
          </p>
        </div>
      </div>
    </div>

    {/* Smart AI Load Button */}
    {!isAnyAIAvailable() && (
      <div className="mb-6">
        <SmartAILoadButton
          toolId="witness-bench"
          onLoadComplete={(model) => {
            // eslint-disable-next-line no-console
            console.log("Smart AI loaded for Witness Bench:", model?.name);
          }}
        />
      </div>
    )}
  </>
);

const RelationshipPicker = ({ t, relationship, onSelect }) => (
  <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
    <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100 mb-4">
      {t("witnessBench", "step1Title")}
    </h3>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {RELATIONSHIP_TYPES.map((type) => (
        <button
          type="button"
          key={type.value}
          onClick={() => onSelect(type.value)}
          className={`p-4 rounded-xl border-2 transition-all text-center ${
            relationship === type.value
              ? "border-purple-500 bg-purple-50 dark:bg-purple-900/30"
              : "border-gray-200 dark:border-gray-600 hover:border-purple-300 dark:hover:border-purple-700"
          }`}
        >
          <span className="text-2xl block mb-1">{type.icon}</span>
          <span className="text-sm font-medium text-gray-700 dark:text-gray-200">
            {t("witnessBench", type.labelKey)}
          </span>
        </button>
      ))}
    </div>
  </div>
);

const ConditionInput = ({ t, condition, onChange }) => (
  <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
    <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100 mb-4">
      {t("witnessBench", "step2Title")}
    </h3>
    <input
      type="text"
      value={condition}
      onChange={(e) => onChange(e.target.value)}
      placeholder={t("witnessBench", "conditionPlaceholder")}
      className="w-full p-4 border-2 border-gray-200 dark:border-gray-600 rounded-xl bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100 focus:border-purple-500 focus:ring-2 focus:ring-purple-200 dark:focus:ring-purple-900 outline-none transition-all"
    />
    <p className="text-sm text-gray-500 dark:text-gray-400 mt-2">
      {t("witnessBench", "conditionHelpText")}
    </p>
  </div>
);

const WitnessNameInput = ({ t, witnessName, onChange }) => (
  <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
    <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100 mb-4">
      {t("witnessBench", "step3Title")}
    </h3>
    <input
      type="text"
      value={witnessName}
      onChange={(e) => onChange(e.target.value)}
      placeholder={t("witnessBench", "witnessNamePlaceholder")}
      className="w-full p-4 border-2 border-gray-200 dark:border-gray-600 rounded-xl bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100 focus:border-purple-500 focus:ring-2 focus:ring-purple-200 dark:focus:ring-purple-900 outline-none transition-all"
    />
    <p className="text-sm text-gray-500 dark:text-gray-400 mt-2">
      {t("witnessBench", "witnessNameHelpText")}
    </p>
  </div>
);

// Shown in place of the AI interview card while a small on-device model is
// the one that would answer: that model is not asked for questions, so the
// screen does not say an AI will run the interview.
const BuiltInQuestionsCard = ({ t }) => (
  <section
    aria-labelledby="witness-built-in-questions"
    className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6"
  >
    <h3
      id="witness-built-in-questions"
      className="text-lg font-bold text-gray-800 dark:text-gray-100"
    >
      {t("witnessBench", "builtInQuestionsTitle")}
    </h3>
    <p className="text-sm text-gray-700 dark:text-gray-300">
      {t("witnessBench", "builtInQuestionsDesc")}
    </p>
  </section>
);

const AIToggleCard = ({
  t,
  aiAvailable,
  aiStatus,
  useAI,
  onToggleAI,
  onOpenAISettings,
}) => (
  <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
    <div className="flex items-center justify-between">
      <div>
        <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100">
          🤖 {t("witnessBench", "aiPoweredInterview")}
        </h3>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {aiAvailable
            ? t("witnessBench", "aiAvailableDesc")
            : t("witnessBench", "aiNotConfigured")}
        </p>
        {aiAvailable && (
          <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
            {aiStatus.isPrivate
              ? t("witnessBench", "usingLocalAI")
              : t("witnessBench", "usingCloudAI")}
          </p>
        )}
      </div>
      {aiAvailable ? (
        <button
          type="button"
          onClick={onToggleAI}
          className={`relative inline-flex h-8 w-14 items-center rounded-full transition-colors ${
            useAI ? "bg-purple-600" : "bg-gray-300 dark:bg-gray-600"
          }`}
        >
          <span
            className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
              useAI ? "translate-x-7" : "translate-x-1"
            }`}
          />
        </button>
      ) : (
        <button
          type="button"
          onClick={onOpenAISettings}
          className="px-3 py-2 text-sm bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 rounded-lg hover:bg-amber-200 dark:hover:bg-amber-800/40 transition-colors"
        >
          ⚙️ {t("witnessBench", "configureAI")}
        </button>
      )}
    </div>
    {!aiAvailable && (
      <div className="mt-3 p-3 bg-amber-50 dark:bg-amber-900/20 rounded-lg">
        <p className="text-sm text-amber-700 dark:text-amber-300">
          💡 <strong>{t("witnessBench", "standardQuestionsWork")}</strong>{" "}
          {t("witnessBench", "aiOptionalNote")}
        </p>
      </div>
    )}
  </div>
);

const SetupStep = ({
  t,
  relationship,
  onSelectRelationship,
  condition,
  onConditionChange,
  witnessName,
  onWitnessNameChange,
  aiAvailable,
  aiStatus,
  useAI,
  onToggleAI,
  onOpenAISettings,
  error,
  isLoadingQuestions,
  onStartInterview,
}) => (
  <div className="max-w-2xl mx-auto space-y-6">
    <RelationshipPicker
      t={t}
      relationship={relationship}
      onSelect={onSelectRelationship}
    />

    <ConditionInput t={t} condition={condition} onChange={onConditionChange} />

    <WitnessNameInput
      t={t}
      witnessName={witnessName}
      onChange={onWitnessNameChange}
    />

    {aiAvailable && smallModelAnswering(aiStatus) ? (
      <BuiltInQuestionsCard t={t} />
    ) : (
      <AIToggleCard
        t={t}
        aiAvailable={aiAvailable}
        aiStatus={aiStatus}
        useAI={useAI}
        onToggleAI={onToggleAI}
        onOpenAISettings={onOpenAISettings}
      />
    )}

    {/* Error Display */}
    {error && (
      <div className="bg-red-50 dark:bg-red-900/30 border-l-4 border-red-500 p-4 rounded-r-lg">
        <p className="text-red-700 dark:text-red-300">{error}</p>
      </div>
    )}

    {/* Start Button */}
    <button
      type="button"
      onClick={onStartInterview}
      disabled={
        !relationship || !condition || !witnessName || isLoadingQuestions
      }
      className="w-full px-6 py-4 bg-gradient-to-r from-violet-600 to-purple-600 text-white rounded-xl font-bold text-lg hover:from-violet-700 hover:to-purple-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
    >
      {isLoadingQuestions ? (
        <>
          <div className="animate-spin rounded-full h-5 w-5 border-2 border-white border-t-transparent"></div>
          <span>{t("witnessBench", "preparingInterview")}</span>
        </>
      ) : (
        <>
          <span>📝</span>
          <span>{t("witnessBench", "startInterview")}</span>
        </>
      )}
    </button>
  </div>
);

const InterviewProgressBar = ({
  t,
  currentQuestionIndex,
  totalQuestions,
  answeredCount,
}) => {
  const progress = (currentQuestionIndex / totalQuestions) * 100;
  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-medium text-gray-600 dark:text-gray-300">
          {t("witnessBench", "questionOf")
            .replace("{current}", currentQuestionIndex + 1)
            .replace("{total}", totalQuestions)}
        </span>
        <span className="text-sm text-gray-500 dark:text-gray-400">
          {answeredCount} {t("witnessBench", "answered")}
        </span>
      </div>
      <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
        <div
          className="bg-gradient-to-r from-violet-600 to-purple-600 h-2 rounded-full transition-all duration-300"
          style={{ width: `${progress}%` }}
        ></div>
      </div>
    </div>
  );
};

const InterviewQuestionCard = ({
  t,
  currentQuestion,
  answer,
  onAnswerChange,
  onAdvanceOrGenerate,
}) => (
  <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
    <div className="flex items-start gap-3 mb-4">
      <span className="text-2xl">💬</span>
      <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100">
        {currentQuestion.question}
      </h3>
    </div>

    <div className="relative">
      <textarea
        data-crisis-check="own"
        value={answer}
        onChange={(e) => onAnswerChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.ctrlKey) {
            e.preventDefault();
            onAdvanceOrGenerate();
          }
        }}
        placeholder={`${currentQuestion.placeholder}\n\n💡 Tip: Press Ctrl+Enter to advance, or use the microphone to speak your answer`}
        rows={6}
        className="w-full p-4 pr-14 border-2 border-gray-200 dark:border-gray-600 rounded-xl bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100 focus:border-purple-500 focus:ring-2 focus:ring-purple-200 dark:focus:ring-purple-900 outline-none transition-all resize-none"
      />
      {/* Voice Input Button */}
      <div className="absolute right-3 top-3">
        <VoiceInputButton
          onTranscript={(text) =>
            onAnswerChange(answer ? `${answer} ${text}` : text)
          }
          size="md"
        />
      </div>
    </div>
    <CrisisWatch
      key={currentQuestion.id}
      text={answer}
      source="witness-bench"
    />

    <p className="text-sm text-gray-500 dark:text-gray-400 mt-2">
      🎤 <strong>{t("voice", "enableVoice").split(" ")[0]}:</strong>{" "}
      {t("witnessBench", "voiceInputTip")}
    </p>
  </div>
);

const InterviewNavButtons = ({
  t,
  currentQuestionIndex,
  totalQuestions,
  onPrevious,
  onNext,
  onGenerateStatement,
  answeredCount,
  isGeneratingStatement,
}) => (
  <div className="flex gap-3">
    <button
      type="button"
      onClick={onPrevious}
      disabled={currentQuestionIndex === 0}
      className="flex-1 px-4 py-3 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-xl font-medium hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {t("witnessBench", "previous")}
    </button>

    {currentQuestionIndex < totalQuestions - 1 ? (
      <button
        type="button"
        onClick={onNext}
        className="flex-1 px-4 py-3 bg-purple-600 text-white rounded-xl font-medium hover:bg-purple-700 transition-colors"
      >
        {t("witnessBench", "next")}
      </button>
    ) : (
      <button
        type="button"
        onClick={onGenerateStatement}
        disabled={answeredCount < 3 || isGeneratingStatement}
        className="flex-1 px-4 py-3 bg-gradient-to-r from-green-600 to-emerald-600 text-white rounded-xl font-bold hover:from-green-700 hover:to-emerald-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
      >
        {isGeneratingStatement ? (
          <>
            <div className="animate-spin rounded-full h-5 w-5 border-2 border-white border-t-transparent"></div>
            <span>{t("witnessBench", "generating")}</span>
          </>
        ) : (
          <>
            <span>📄</span>
            <span>{t("witnessBench", "generateStatement")}</span>
          </>
        )}
      </button>
    )}
  </div>
);

const QuestionJumpNav = ({
  t,
  questions,
  answers,
  currentQuestionIndex,
  onJump,
}) => (
  <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-4">
    <p className="text-sm font-medium text-gray-600 dark:text-gray-300 mb-3">
      {t("witnessBench", "jumpToQuestion")}
    </p>
    <div className="flex flex-wrap gap-2">
      {questions.map((q, index) => (
        <button
          type="button"
          key={q.id}
          onClick={() => onJump(index)}
          className={`w-8 h-8 rounded-full text-sm font-medium transition-all ${getQuestionNavButtonClass(index === currentQuestionIndex, answers[q.id])}`}
        >
          {index + 1}
        </button>
      ))}
    </div>
  </div>
);

const InterviewStep = ({
  t,
  questions,
  questionsNote,
  currentQuestionIndex,
  onSetCurrentQuestionIndex,
  answers,
  onUpdateAnswer,
  isGeneratingStatement,
  onGenerateStatement,
}) => {
  const currentQuestion = questions[currentQuestionIndex];
  const answeredCount = Object.values(answers).filter((a) => a?.trim()).length;

  const handleAnswerChange = (value) =>
    onUpdateAnswer(currentQuestion.id, value);

  const handleAdvanceOrGenerate = () => {
    if (currentQuestionIndex < questions.length - 1) {
      onSetCurrentQuestionIndex((prev) => prev + 1);
    } else if (answeredCount >= 3 && !isGeneratingStatement) {
      onGenerateStatement();
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {questionsNote && (
        <p
          role="note"
          aria-label="About these questions"
          className="text-sm text-gray-800 dark:text-gray-200"
        >
          {questionsNote}
        </p>
      )}
      <InterviewProgressBar
        t={t}
        currentQuestionIndex={currentQuestionIndex}
        totalQuestions={questions.length}
        answeredCount={answeredCount}
      />

      <InterviewQuestionCard
        t={t}
        currentQuestion={currentQuestion}
        answer={answers[currentQuestion.id] || ""}
        onAnswerChange={handleAnswerChange}
        onAdvanceOrGenerate={handleAdvanceOrGenerate}
      />

      <InterviewNavButtons
        t={t}
        currentQuestionIndex={currentQuestionIndex}
        totalQuestions={questions.length}
        onPrevious={() =>
          onSetCurrentQuestionIndex((prev) => Math.max(0, prev - 1))
        }
        onNext={() => onSetCurrentQuestionIndex((prev) => prev + 1)}
        onGenerateStatement={onGenerateStatement}
        answeredCount={answeredCount}
        isGeneratingStatement={isGeneratingStatement}
      />

      <QuestionJumpNav
        t={t}
        questions={questions}
        answers={answers}
        currentQuestionIndex={currentQuestionIndex}
        onJump={onSetCurrentQuestionIndex}
      />
    </div>
  );
};

const OutputSuccessBanner = ({ t }) => (
  <div className="bg-gradient-to-r from-green-500 to-emerald-600 rounded-xl p-6 text-white shadow-lg">
    <div className="flex items-center gap-4">
      <div className="bg-white/20 rounded-full p-3">
        <span className="text-4xl">✅</span>
      </div>
      <div>
        <h3 className="text-2xl font-bold">
          {t("witnessBench", "statementGenerated")}
        </h3>
        <p className="text-green-100">
          {t("witnessBench", "reviewEditDownload")}
        </p>
      </div>
    </div>
  </div>
);

const DownloadMenu = ({
  t,
  showDownloadMenu,
  onToggle,
  onDownloadPDF,
  onDownloadDOCX,
  onCloseMenu,
}) => (
  <div className="relative">
    <button
      type="button"
      onClick={onToggle}
      className="min-h-[44px] px-3 py-1.5 text-sm bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors flex items-center gap-1"
    >
      📥 {t("witnessBench", "download")}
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
          d="M19 9l-7 7-7-7"
        />
      </svg>
    </button>

    {showDownloadMenu && (
      <div className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-48 max-w-[calc(100vw-2rem)] bg-white dark:bg-gray-700 rounded-lg shadow-xl border border-gray-200 dark:border-gray-600 z-10">
        <button
          type="button"
          onClick={() => {
            onDownloadPDF();
            onCloseMenu();
          }}
          className="w-full px-4 py-2 text-left text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors"
        >
          📑 {t("witnessBench", "downloadAsPDF")}
        </button>
        <button
          type="button"
          onClick={() => {
            onDownloadDOCX();
            onCloseMenu();
          }}
          className="w-full px-4 py-2 text-left text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-600 rounded-b-lg transition-colors"
        >
          📝 {t("witnessBench", "downloadAsDOCX")}
        </button>
      </div>
    )}
  </div>
);

const savedTime = (date) =>
  date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

// Says what it will do: save, save changes to what is already saved, or
// nothing because this text was saved (and when).
const SaveToPacketButton = ({ t, onSave, savedItem, isSavedNow }) => {
  let label = `📁 ${t("witnessBench", "saveToMyPacket")}`;
  if (isSavedNow) label = `✅ Saved to My Packet at ${savedTime(savedItem.at)}`;
  else if (savedItem) label = "📁 Save changes to My Packet";
  return (
    <button
      type="button"
      onClick={onSave}
      disabled={isSavedNow}
      className="min-h-[44px] px-3 py-1.5 text-sm bg-gray-200 dark:bg-gray-600 text-gray-800 dark:text-gray-100 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-500 disabled:cursor-default transition-colors"
    >
      {label}
    </button>
  );
};

const StatementPreviewPanel = ({
  t,
  generatedStatement,
  onGeneratedStatementChange,
  onCopyToClipboard,
  showDownloadMenu,
  onToggleDownloadMenu,
  onCloseDownloadMenu,
  onSaveToMyPacket,
  savedItem,
  onDownloadPDF,
  onDownloadDOCX,
}) => (
  <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg overflow-hidden">
    <div className="p-4 bg-gray-50 dark:bg-gray-700/50 border-b border-gray-200 dark:border-gray-600 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <h3 className="min-w-0 break-words text-lg font-bold text-gray-800 dark:text-gray-100">
        📄 {t("witnessBench", "yourBuddyStatement")}
      </h3>
      {/* gap-x/gap-y, not gap-2: a global phone rule gives every button
          in a "flex gap-2" row a 120px minimum, which pushed Download off
          a 390px screen. */}
      <div className="flex flex-wrap gap-x-2 gap-y-2">
        <button
          type="button"
          onClick={onCopyToClipboard}
          className="min-h-[44px] px-3 py-1.5 text-sm bg-gray-200 dark:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-500 transition-colors"
        >
          📋 {t("witnessBench", "copy")}
        </button>
        <SaveToPacketButton
          t={t}
          onSave={onSaveToMyPacket}
          savedItem={savedItem}
          isSavedNow={savedItem?.text === generatedStatement}
        />
        <DownloadMenu
          t={t}
          showDownloadMenu={showDownloadMenu}
          onToggle={onToggleDownloadMenu}
          onDownloadPDF={onDownloadPDF}
          onDownloadDOCX={onDownloadDOCX}
          onCloseMenu={onCloseDownloadMenu}
        />
      </div>
    </div>

    <div className="p-6">
      <textarea
        id="witness-bench-statement"
        aria-label={t("witnessBench", "yourBuddyStatement")}
        value={generatedStatement}
        onChange={(e) => onGeneratedStatementChange(e.target.value)}
        rows={20}
        className="w-full p-4 border-2 border-gray-200 dark:border-gray-600 rounded-xl bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100 font-mono text-sm focus:border-purple-500 focus:ring-2 focus:ring-purple-200 dark:focus:ring-purple-900 outline-none transition-all resize-none"
      />
    </div>
  </div>
);

const NextStepsPanel = ({ t }) => (
  <div className="bg-amber-50 dark:bg-amber-900/30 border-l-4 border-amber-500 p-4 rounded-r-lg">
    <div className="flex items-start gap-3">
      <span className="text-2xl">📋</span>
      <div>
        <h3 className="font-bold text-amber-800 dark:text-amber-200">
          {t("witnessBench", "nextStepsTitle")}
        </h3>
        <ol className="text-amber-700 dark:text-amber-300 text-sm mt-2 list-decimal list-inside space-y-1">
          <li>{t("witnessBench", "nextStep1")}</li>
          <li>{t("witnessBench", "nextStep2")}</li>
          <li>{t("witnessBench", "nextStep3")}</li>
          <li>{t("witnessBench", "nextStep4")}</li>
        </ol>
      </div>
    </div>
  </div>
);

const OutputStep = ({
  t,
  draftNote,
  outputError,
  generatedStatement,
  onGeneratedStatementChange,
  onCopyToClipboard,
  showDownloadMenu,
  onToggleDownloadMenu,
  onCloseDownloadMenu,
  onSaveToMyPacket,
  savedItem,
  onDownloadPDF,
  onDownloadDOCX,
  onStartOver,
}) => (
  <div className="max-w-3xl mx-auto space-y-6">
    <OutputSuccessBanner t={t} />
    <StandardDraftNotice note={draftNote} />
    {outputError && (
      <p
        role="alert"
        className="p-3 rounded-lg border border-red-700 bg-red-50 dark:bg-red-900/30 text-sm text-red-900 dark:text-red-100"
      >
        {outputError}
      </p>
    )}

    <StatementPreviewPanel
      t={t}
      generatedStatement={generatedStatement}
      onGeneratedStatementChange={onGeneratedStatementChange}
      onCopyToClipboard={onCopyToClipboard}
      showDownloadMenu={showDownloadMenu}
      onToggleDownloadMenu={onToggleDownloadMenu}
      onCloseDownloadMenu={onCloseDownloadMenu}
      onSaveToMyPacket={onSaveToMyPacket}
      savedItem={savedItem}
      onDownloadPDF={onDownloadPDF}
      onDownloadDOCX={onDownloadDOCX}
    />

    <NextStepsPanel t={t} />

    {/* Start Over Button */}
    <button
      type="button"
      onClick={onStartOver}
      className="w-full px-4 py-3 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-xl font-medium hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
    >
      🔄 {t("witnessBench", "startNewStatement")}
    </button>
  </div>
);

// The output step's handlers. Copy, each download and Save to My Packet all
// take the statement as it stands in the text box.
const WitnessOutput = ({ t, wb }) => {
  const { output, wizard } = wb;
  const download = async (format) => {
    output.setOutputError(null);
    try {
      await downloadDraft(
        output.generatedStatement,
        `Buddy_Statement_${wizard.condition.replace(/\s+/g, "_")}`,
        format,
        { banner: WITNESS_FILE_BANNER },
      );
    } catch (error) {
      const message = exportFailureMessage(error, null);
      if (!message) console.error("Witness Bench download failed:", error);
      output.setOutputError(message ?? DOWNLOAD_FAILED);
    }
  };
  const save = () => {
    const text = output.generatedStatement;
    const filed = saveWitnessStatementToPacket(
      {
        condition: wizard.condition,
        relationship: wizard.relationship,
        generatedStatement: text,
        witnessName: wizard.witnessName,
        answers: wb.interview.answers,
      },
      t,
      output.savedItem?.documentId,
    );
    output.setOutputError(filed ? null : SAVE_FAILED);
    if (!filed) return;
    const at = new Date();
    output.setSavedItem((earlier) => ({ ...earlier, text, at }));
    filed.then((documentId) =>
      output.setSavedItem((item) => (item ? { ...item, documentId } : item)),
    );
  };

  return (
    <OutputStep
      t={t}
      draftNote={output.draftNote}
      outputError={output.outputError}
      generatedStatement={output.generatedStatement}
      onGeneratedStatementChange={output.setGeneratedStatement}
      onCopyToClipboard={async () => {
        output.setOutputError(null);
        const stopped = await copyWitnessStatement(
          output.generatedStatement,
          t,
        );
        if (stopped) output.setOutputError(stopped);
      }}
      showDownloadMenu={output.showDownloadMenu}
      onToggleDownloadMenu={() =>
        output.setShowDownloadMenu(!output.showDownloadMenu)
      }
      onCloseDownloadMenu={() => output.setShowDownloadMenu(false)}
      onSaveToMyPacket={save}
      savedItem={output.savedItem}
      onDownloadPDF={() => download("pdf")}
      onDownloadDOCX={() => download("docx")}
      onStartOver={wb.startOver}
    />
  );
};

const WitnessBenchStepContent = ({ t, wb, onOpenAISettings }) => {
  if (wb.wizard.step === 1) {
    return (
      <SetupStep
        t={t}
        relationship={wb.wizard.relationship}
        onSelectRelationship={wb.wizard.setRelationship}
        condition={wb.wizard.condition}
        onConditionChange={wb.wizard.setCondition}
        witnessName={wb.wizard.witnessName}
        onWitnessNameChange={wb.wizard.setWitnessName}
        aiAvailable={wb.ai.aiAvailable}
        aiStatus={wb.ai.aiStatus}
        useAI={wb.ai.useAI}
        onToggleAI={() => wb.ai.setUseAI(!wb.ai.useAI)}
        onOpenAISettings={onOpenAISettings}
        error={wb.ai.error}
        isLoadingQuestions={wb.ai.isLoadingQuestions}
        onStartInterview={wb.startInterview}
      />
    );
  }

  if (wb.wizard.step === 2) {
    return (
      <InterviewStep
        t={t}
        questions={wb.interview.questions}
        questionsNote={wb.interview.questionsNote}
        currentQuestionIndex={wb.interview.currentQuestionIndex}
        onSetCurrentQuestionIndex={wb.interview.setCurrentQuestionIndex}
        answers={wb.interview.answers}
        onUpdateAnswer={wb.interview.updateAnswer}
        isGeneratingStatement={wb.ai.isGeneratingStatement}
        onGenerateStatement={wb.generateStatement}
      />
    );
  }

  if (wb.wizard.step === 3) {
    return <WitnessOutput t={t} wb={wb} />;
  }

  return null;
};

export default function WitnessBench({
  onClose,
  onReportBug,
  onOpenAISettings,
}) {
  const { t } = useLanguage();
  const witnessContentRef = useRef(null);
  const wb = useWitnessBench(t);
  const { generatedStatement, builtStatement, savedItem } = wb.output;
  const closing = useAskBeforeClose(
    wb.wizard.step === 3 &&
      generatedStatement !== builtStatement &&
      generatedStatement !== savedItem?.text,
    onClose,
  );

  return (
    <ResponsiveModal
      isOpen
      onClose={closing.requestClose}
      size="2xl"
      labelledBy="witness-bench-title"
      header={
        <WitnessBenchHeader
          t={t}
          onClose={closing.requestClose}
          onOpenAISettings={onOpenAISettings}
          onReportBug={onReportBug}
          contentRef={witnessContentRef}
        />
      }
    >
      <div ref={witnessContentRef}>
        {/* Main Content */}
        <div className="max-w-4xl mx-auto">
          <WitnessBenchIntro t={t} />

          {/* Step Content */}
          <WitnessBenchStepContent
            t={t}
            wb={wb}
            onOpenAISettings={onOpenAISettings}
          />
        </div>
      </div>
      {closing.asking && (
        <UnsavedEditDialog
          onStay={closing.stay}
          onClose={closing.closeAnyway}
          returnFocusTo="witness-bench-statement"
        />
      )}
    </ResponsiveModal>
  );
}
