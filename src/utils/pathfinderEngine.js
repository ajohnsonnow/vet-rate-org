/**
 * Vet-Rate.org - Pathfinder (Strategy Engine)
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * AI-powered claims strategy engine that analyzes current ratings
 * and suggests high-probability secondary claims.
 *
 * Updated: Now uses Unified AI Service for seamless Cloud/Local AI switching
 */

import { generateAI, isAnyAIAvailable, getAIStatus } from "./unifiedAIService";
import { AI_DATA_CLASS } from "./aiDataClassPolicy";

// The specialized system prompt for strategy analysis
const PATHFINDER_SYSTEM_PROMPT = `You are a Senior VA Claims Strategist. Your goal is to analyze a veteran's current disability profile and suggest "High Probability" secondary claims based on established medical connections.

INPUTS:
1. Current Ratings: A list of disabilities the veteran is ALREADY service-connected for (e.g., "Tinnitus 10%", "Lumbar Strain 40%").
2. Evidence Context (Optional): Keywords from their medical file or symptoms they experience.

YOUR TASK:
Identify medically common "Secondary Conditions" that are frequently linked to the current ratings. Use established medical literature and VA rating statistics.

OUTPUT FORMAT:
Respond ONLY with a valid JSON object. No markdown, no code blocks, just pure JSON.

{
  "strategy_analysis": "A 2-3 sentence analysis of their current claim profile strength and potential for increases.",
  "current_estimated_combined": "Estimated combined rating based on VA math (e.g., '70%')",
  "potential_combined": "Potential combined rating if opportunities are successful (e.g., '90%')",
  "opportunities": [
    {
      "proposed_condition": "Name of the condition (e.g., Migraines)",
      "primary_source": "Which current rating causes this? (e.g., 'Secondary to Tinnitus')",
      "mechanism": "Brief medical link explanation (e.g., 'Tinnitus creates chronic stress and auditory processing strain, commonly triggering migraine headaches')",
      "connection_type": "DIRECT|MEDICATION|AGGRAVATION",
      "typical_rating": "Common rating range (e.g., '30-50%')",
      "win_probability": "HIGH|MEDIUM|LOW",
      "evidence_needed": "What evidence strengthens this claim (e.g., 'Headache diary, PCP documentation')",
      "next_step": "Specific actionable advice (e.g., 'Start a headache log documenting frequency and severity for 3 months')",
      "priority": 1-10
    }
  ],
  "missing_diagnoses": [
    {
      "condition": "Name of potentially undiagnosed condition",
      "linked_to": "Which current rating suggests this",
      "reasoning": "Why this might be present based on their profile",
      "action": "What to do (e.g., 'Discuss symptoms with your PCP')"
    }
  ],
  "increase_opportunities": [
    {
      "current_condition": "Name of rated condition",
      "current_rating": "Current rating percentage",
      "potential_rating": "Higher rating that may be warranted",
      "criteria": "What symptoms would justify the increase",
      "action": "How to document and pursue"
    }
  ],
  "strategic_notes": "Any additional strategic advice specific to their profile (e.g., 'Consider filing for TDIU if employment is affected')"
}

RULES:
1. DO NOT suggest fraud or exaggeration. Only suggest medically established links.
2. PRIORITIZE "High Value" claims (those that often lead to 30%+ ratings).
3. Consider the "bilateral factor" for paired extremity conditions.
4. Note if conditions might qualify for Special Monthly Compensation (SMC).
5. IF INPUT IS EMPTY or just says "none", return an error message asking for current ratings.
6. Sort opportunities by priority (highest first).
7. Be specific about the medical mechanism - vague connections are not helpful.

COMMON HIGH-VALUE SECONDARY CONNECTIONS TO CONSIDER:
- Mental Health → Sleep Apnea, Migraines, GERD, Hypertension, ED
- Back Conditions → Radiculopathy, Sciatica, Hip/Knee (altered gait)
- Knee/Ankle → Opposite limb, Hip, Back (compensation)
- Tinnitus → Migraines, Sleep disturbance, Mental Health aggravation
- Diabetes → Peripheral Neuropathy, Retinopathy, Hypertension, ED, Kidney
- PTSD → Depression, Anxiety, Sleep Apnea, Migraines, IBS, GERD
- Hearing Loss → Tinnitus, Migraines, Balance disorders`;

// Parses/validates the raw AI text into the {opportunities, ...} shape
// analyzeStrategy returns - split out purely to keep analyzeStrategy under
// the line-count limit; same parsing/validation, same error messages.
function _parseStrategyResponse(content) {
  const contentStr =
    typeof content === "string" ? content : JSON.stringify(content);

  let result;
  try {
    let cleanContent = contentStr.trim();
    // Remove markdown formatting if present
    if (cleanContent.startsWith("```json"))
      cleanContent = cleanContent.slice(7);
    if (cleanContent.startsWith("```")) cleanContent = cleanContent.slice(3);
    if (cleanContent.endsWith("```")) cleanContent = cleanContent.slice(0, -3);

    result = JSON.parse(cleanContent.trim());
  } catch (parseError) {
    console.error("Parse error:", parseError, contentStr.substring(0, 500));
    throw new Error("Failed to parse AI response. Please try again.");
  }

  if (!result.opportunities) {
    throw new Error("AI response missing opportunities. Please try again.");
  }

  result.opportunities.sort((a, b) => (a.priority || 5) - (b.priority || 5));
  return result;
}

/**
 * Generate strategic analysis using Unified AI Service
 * Seamlessly works with both Cloud (Gemini) and Local (WebLLM) AI
 * @param {string} apiKey - User's Gemini API key (optional if using Local AI)
 * @param {Array} currentRatings - Array of {condition, rating} objects
 * @param {string} additionalContext - Optional symptoms or evidence keywords
 * @returns {Promise<Object>} - Strategy analysis results
 */
export async function analyzeStrategy(
  apiKey,
  currentRatings,
  additionalContext = "",
  { additionalContextIsDocument = true } = {},
) {
  // Check if ANY AI is available (Cloud or Local)
  if (!isAnyAIAvailable()) {
    throw new Error(
      "No AI available. Please set up an API key or enable Local AI.",
    );
  }

  if (!currentRatings || currentRatings.length === 0) {
    throw new Error(
      "Please add at least one current service-connected condition",
    );
  }

  // Format current ratings for the prompt
  const ratingsText = currentRatings
    .map((r) => {
      const ratingSuffix = r.rating ? ` (${r.rating}%)` : "";
      return `- ${r.condition}${ratingSuffix}`;
    })
    .join("\n");

  const userPrompt = `${PATHFINDER_SYSTEM_PROMPT}

Analyze this veteran's disability profile and suggest strategic opportunities:

CURRENT SERVICE-CONNECTED RATINGS:
${ratingsText}

${
  additionalContext
    ? `ADDITIONAL CONTEXT (symptoms, medications, or evidence):
${additionalContext}`
    : ""
}

Provide a comprehensive strategy analysis with secondary claim opportunities.`;

  try {
    // Use unified AI service - automatically chooses Cloud or Local
    // ADR-009: the caller (Pathfinder.jsx) tracks whether additionalContext
    // came from an uploaded file's OCR'd text (document) or the veteran
    // typing directly (context) - see additionalContextIsDocument. This
    // call site can't tell on its own, so it fails closed to "document"
    // when the caller doesn't say (e.g. any other caller of this exported
    // function). Without this distinction, EVERY call - including the
    // common case of typed ratings with no document involved at all - was
    // blocked outright for a cloud-only veteran with no on-device fallback.
    const response = await generateAI(userPrompt, {
      dataClass: additionalContextIsDocument
        ? AI_DATA_CLASS.DOCUMENT
        : AI_DATA_CLASS.CONTEXT,
      toolId: "pathfinder",
      temperature: 0.4,
      maxTokens: 8192,
      expectJSON: true,
      skipHallucinationCheck: true, // Strategy analysis returns opportunities, not diagnostic codes
    });

    // generateAI returns { text, mode } object - extract the text content
    const content = response?.text || response;

    if (!content) {
      throw new Error("No content received from AI");
    }

    const result = _parseStrategyResponse(content);

    return {
      success: true,
      data: result,
      inputRatings: currentRatings,
      analyzedAt: new Date().toISOString(),
      aiMode: getAIStatus().effectiveMode, // Include which AI mode was used
    };
  } catch (error) {
    console.error("Pathfinder analysis error:", error);
    throw error;
  }
}

/**
 * Get probability badge colors
 */
export function getProbabilityColors(probability) {
  switch (probability?.toUpperCase()) {
    case "HIGH":
      return {
        bg: "bg-green-100 dark:bg-green-900/30",
        text: "text-green-700 dark:text-green-300",
        border: "border-green-500",
      };
    case "MEDIUM":
      return {
        bg: "bg-yellow-100 dark:bg-yellow-900/30",
        text: "text-yellow-700 dark:text-yellow-300",
        border: "border-yellow-500",
      };
    case "LOW":
      return {
        bg: "bg-red-100 dark:bg-red-900/30",
        text: "text-red-700 dark:text-red-300",
        border: "border-red-500",
      };
    default:
      return {
        bg: "bg-gray-100 dark:bg-gray-800",
        text: "text-gray-700 dark:text-gray-300",
        border: "border-gray-500",
      };
  }
}

/**
 * Get connection type badge colors
 */
export function getConnectionTypeColors(type) {
  switch (type?.toUpperCase()) {
    case "DIRECT":
      return "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300";
    case "MEDICATION":
      return "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300";
    case "AGGRAVATION":
      return "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300";
    default:
      return "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300";
  }
}

/**
 * Get the privacy disclosure for Pathfinder
 * Now AI-mode aware - shows different info for Cloud vs Local
 *
 * BUG (found in live QA): this used to check
 * `status.effectiveMode === AI_MODES.LOCAL` — but AI_MODES.LOCAL is a
 * legacy value getAIMode() actively migrates users away from to
 * AI_MODES.SWARM ("Warrant Council", the actual default local-AI
 * experience). That made this always fall through to the Cloud disclosure
 * for every Swarm/Wllama/local-server user, telling them their data was
 * going to Google when analyzeStrategy() below (via the shared
 * generateAI()) was actually keeping it local the whole time. isPrivate
 * already reflects the correct set of local-equivalent modes elsewhere in
 * the app (unifiedAIService.getAIStatus) — reuse it instead of
 * re-deriving a narrower, staler check here.
 */
export function getPathfinderPrivacyDisclosure() {
  const status = getAIStatus();

  if (status.isPrivate) {
    return `🔒 LOCAL AI MODE - PRIVATE ON YOUR DEVICE

When you analyze your strategy:

1. WHAT HAPPENS: Your condition names and ratings are processed ENTIRELY ON YOUR DEVICE by the Local AI model.

2. NOTHING SENT BY LOCAL AI: Local AI itself sends nothing over the internet. A request that fails can fall back to Gemini while a Gemini key is saved. Remove your Gemini key to guarantee no Gemini use.

3. NOT SENT TO US: Your information is not sent to Vet-Rate.org.

4. LOCAL RESULTS: Analysis results exist only on your device.

5. EDUCATIONAL ONLY: This tool provides strategic guidance, not medical or legal advice.

✅ This is the most private way to use AI-powered analysis.`;
  }

  return `☁️ CLOUD AI MODE (Google Gemini)

When you analyze your strategy:

1. WHAT IS SENT: The condition names and ratings you enter, and any text you type into this tool, are sent to Google's Gemini AI, together with the saved details the app adds to every request: your service history (branch, MOS or rating, entry and separation dates, years of service, character of service, verified combat service), your saved profile details (current and target rating, age, state), your saved conditions with their ratings, diagnostic codes and bilateral flag, your saved claims with their type and status, and how many statements you have drafted.

2. WHAT IS REMOVED: Before sending, the app removes the values saved in your profile (your saved name, date of birth, SSN, VA file and claim numbers, email, phone and address) and anything that looks like one. A name you type that is not saved in your profile is sent as you typed it.

3. YOUR API KEY: You use your own Gemini API key. It is kept in your browser on your device, and we do not receive it.

4. LOCAL RESULTS: Analysis results are displayed on your device and are not stored on our servers.

5. EDUCATIONAL ONLY: This tool provides strategic guidance, not medical or legal advice.

💡 TIP: For the most privacy, switch to Local AI in settings and remove your Gemini key (requires a WebGPU-compatible browser).

By proceeding, you acknowledge that all suggestions should be verified with medical professionals and VA-accredited representatives.`;
}
