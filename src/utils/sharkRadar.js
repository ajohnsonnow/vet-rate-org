/**
 * Vet-Rate.org - Shark Radar (Contract Scanner)
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * AI-powered contract scanner that detects predatory practices
 * targeting veterans based on 38 U.S.C. § 5901 and 38 CFR § 14.636.
 *
 * Updated: Now uses Unified AI Service for seamless Cloud/Local AI switching
 */

import {
  generateAI,
  isAnyAIAvailable,
  getAIStatus,
  getDocumentAIRouting,
} from "./unifiedAIService";
import {
  AI_DATA_CLASS,
  buildDocumentOffDeviceNotice,
} from "./aiDataClassPolicy";
import { scanDocumentForCrisis } from "./crisisInterceptor";

// The specialized system prompt for contract analysis
const SHARK_RADAR_SYSTEM_PROMPT = `You are a VA Compliance Auditor and Legal Contract Analyst. Your job is to scan text (contracts, emails, or marketing copy) for predatory practices targeting veterans.

INPUT: User-provided text from a "VA Claim Consulting" firm.

YOUR GOAL: Detect specific "Red Flags" based on 38 U.S.C. § 5901 and 38 CFR § 14.636.

CRITERIA FOR RED FLAGS:
1. UNACCREDITED FEES: Charging fees for initial claims (illegal). Only VA-accredited attorneys or claims agents may charge fees, and only AFTER an initial claim decision.
2. FUTURE BENEFITS: Demanding a percentage of future monthly checks (illegal assignment of benefits). Veterans cannot legally assign future VA benefits.
3. EXORBITANT FEES: Fees exceeding 20-33% of backpay, or lump sums like "5x the increase" or flat fees of $5,000+.
4. LOGIN ACCESS: Asking for the veteran's VA.gov, eBenefits, or ID.me passwords (major security violation and identity theft risk).
5. GUARANTEES: Promising specific ratings or results like "guaranteed 100%" or "we never lose" (unethical and deceptive).
6. PRESSURE TACTICS: Limited time offers, fear of missing out, or "act now" language.
7. MEDICAL CLAIMS: Claiming to diagnose or provide medical opinions without being licensed physicians.
8. UPFRONT PAYMENTS: Requiring large upfront payments before any work is done.

OUTPUT FORMAT:
Respond ONLY with a valid JSON object. No markdown, no code blocks, just pure JSON.

{
  "risk_level": "SAFE|CAUTION|PREDATORY",
  "score": 0-100,
  "flags": [
    {
      "trigger_text": "The specific phrase found in the text",
      "violation": "Short explanation (e.g., 'Illegal Fee Structure', 'Security Risk')",
      "severity": "HIGH|MEDIUM|LOW",
      "legal_reference": "Relevant law or regulation if applicable",
      "advice": "One sentence on why this is dangerous."
    }
  ],
  "positive_signs": [
    "List any legitimate practices found (e.g., 'Mentions VA accreditation', 'No upfront fees')"
  ],
  "verdict_summary": "A 2-3 sentence summary of whether the user should sign this or run away.",
  "recommendation": "PROCEED_WITH_CAUTION|SEEK_SECOND_OPINION|DO_NOT_SIGN|RUN"
}

SCORING GUIDE:
- 0-25: SAFE - Standard legitimate practices
- 26-50: CAUTION - Some concerning language, needs review
- 51-75: CAUTION - Multiple red flags, high risk
- 76-100: PREDATORY - Clear violations, do not sign

TONE: Urgent, protective, and factual. You are protecting veterans from financial predators.

CRITICAL: If the text appears to be from a VA-accredited attorney or claims agent with proper disclosures, note this as a positive sign but still flag any concerning terms.`;

// --- Offline pattern-match fallback (A1-035) ---
// Covers the 8 red-flag categories from the system prompt; used when no AI is loaded.

const SHARK_PATTERNS = [
  {
    patterns: [
      /we charge.*initial claim/i,
      /upfront fee/i,
      /pay.*before.*decision/i,
      /\$\d{3,}.{0,200}before/i,
      /non-refundable.*fee/i,
      /consultation fee/i,
    ],
    violation: "Illegal Upfront Fee",
    severity: "HIGH",
    legal_reference: "38 U.S.C. § 5901; 38 CFR § 14.636",
    advice:
      "Accredited representatives cannot charge fees before an initial claim decision is issued.",
  },
  {
    patterns: [
      /\d{1,2}%.*monthly.*benefit/i,
      /percentage.*future.*check/i,
      /portion.*monthly payment/i,
      /cut.*your.*benefits/i,
      /assign.*future.*benefit/i,
    ],
    violation: "Illegal Assignment of Future Benefits",
    severity: "HIGH",
    legal_reference: "38 U.S.C. § 5301",
    advice:
      "Veterans cannot legally assign future VA benefit payments to any third party.",
  },
  {
    patterns: [
      /guaranteed 100%/i,
      /guarantee.*rating/i,
      /we never lose/i,
      /100% success rate/i,
      /guarantee.*approval/i,
      /guaranteed results/i,
    ],
    violation: "Fraudulent Guarantee",
    severity: "HIGH",
    legal_reference: "38 CFR § 14.636(g)",
    advice:
      "No representative can guarantee a specific rating or outcome - such claims are deceptive.",
  },
  {
    patterns: [
      /send.*password/i,
      /login.*credentials/i,
      /va\.gov.*password/i,
      /ebenefits.*login/i,
      /id\.me.*password/i,
      /access.*your.*account/i,
      /share.*your.*credentials/i,
    ],
    violation: "Credential/Password Request (Identity Theft Risk)",
    severity: "HIGH",
    legal_reference: "VA Security Policy",
    advice:
      "Never share VA.gov, eBenefits, or ID.me passwords. This is a major identity theft risk.",
  },
  {
    patterns: [
      /5x.*increase/i,
      /five times.*increase/i,
      /\$5,000.*flat/i,
      /\$10,000.*fee/i,
      /33%.*backpay/i,
      /40%.*backpay/i,
      /50%.*backpay/i,
    ],
    violation: "Exorbitant Fee Structure",
    severity: "HIGH",
    legal_reference: "38 CFR § 14.636(h)",
    advice:
      "Fees exceeding 20-33% of back-pay or large flat fees are typically unreasonable.",
  },
  {
    patterns: [
      /act now/i,
      /limited time offer/i,
      /offer expires/i,
      /don.t miss out/i,
      /only \d+ spots/i,
      /deadline.*today/i,
    ],
    violation: "High-Pressure Sales Tactics",
    severity: "MEDIUM",
    legal_reference: "38 CFR § 14.636(g)",
    advice:
      "Artificial urgency is a pressure tactic to prevent veterans from seeking independent advice.",
  },
  {
    patterns: [
      /diagnose.*your/i,
      /medical opinion.*we/i,
      /our doctor.*will/i,
      /nexus letter.*included/i,
      /we.*write.*nexus/i,
    ],
    violation: "Unlicensed Medical Claims",
    severity: "MEDIUM",
    legal_reference: "State Medical Practice Acts",
    advice:
      "Only licensed physicians can provide medical opinions or nexus letters.",
  },
  {
    patterns: [
      /not accredited/i,
      /no va accreditation/i,
      /we are not.*accredited/i,
    ],
    violation: "Unaccredited Representative",
    severity: "HIGH",
    legal_reference: "38 U.S.C. § 5901",
    advice:
      "Only VA-accredited attorneys or claims agents may charge fees for claims assistance.",
  },
];

const POSITIVE_PATTERNS = [
  { pattern: /va-accredited/i, sign: "Mentions VA accreditation" },
  {
    pattern: /accredited.*attorney/i,
    sign: "Identifies as VA-accredited attorney",
  },
  { pattern: /no upfront fee/i, sign: "Explicitly states no upfront fees" },
  { pattern: /free.*consultation/i, sign: "Offers free consultation" },
  {
    pattern: /only charge.*after.*decision/i,
    sign: "Correctly notes fees apply only after initial decision",
  },
];

function _matchContractFlags(text) {
  const flags = [];
  for (const category of SHARK_PATTERNS) {
    for (const pattern of category.patterns) {
      const match = text.match(pattern);
      if (match) {
        flags.push({
          trigger_text: match[0],
          violation: category.violation,
          severity: category.severity,
          legal_reference: category.legal_reference,
          advice: category.advice,
        });
        break; // one flag per category
      }
    }
  }
  return flags;
}

function _matchPositiveSigns(lower) {
  const positives = [];
  for (const { pattern, sign } of POSITIVE_PATTERNS) {
    if (pattern.test(lower)) positives.push(sign);
  }
  return positives;
}

function _riskLevelForScore(score) {
  if (score >= 50) return "PREDATORY";
  if (score >= 25) return "CAUTION";
  return "SAFE";
}

function _recommendationForScore(score) {
  if (score >= 75) return "RUN";
  if (score >= 50) return "DO_NOT_SIGN";
  if (score >= 25) return "SEEK_SECOND_OPINION";
  return "PROCEED_WITH_CAUTION";
}

function _verdictSummary(flags, highCount) {
  if (flags.length === 0) {
    return "No obvious red-flag phrases detected. This does not guarantee the agreement is legitimate - load the Warrant Council AI for a thorough analysis.";
  }
  const flagWord = flags.length > 1 ? "s" : "";
  const highWord = highCount > 1 ? "s" : "";
  const highNote =
    highCount > 0 ? `${highCount} HIGH-severity issue${highWord} found.` : "";
  return `Detected ${flags.length} red flag${flagWord} using keyword analysis. ${highNote} Load the Warrant Council AI for a complete, clause-level review.`;
}

function patternMatchContract(text) {
  const flags = _matchContractFlags(text);
  const positives = _matchPositiveSigns(text.toLowerCase());

  const highCount = flags.filter((f) => f.severity === "HIGH").length;
  const score = Math.min(
    100,
    highCount * 25 + flags.filter((f) => f.severity === "MEDIUM").length * 10,
  );

  return {
    risk_level: _riskLevelForScore(score),
    score,
    flags,
    positive_signs: positives,
    verdict_summary: _verdictSummary(flags, highCount),
    recommendation: _recommendationForScore(score),
    _usedFallback: true,
    _fallbackNote:
      "AI is not loaded. This analysis uses keyword pattern matching - results may miss subtle violations. Load the Warrant Council AI for a full review.",
  };
}

// --- End offline fallback ---

/**
 * Analyze text for predatory practices using Unified AI Service
 * Seamlessly works with both Cloud (Gemini) and Local (WebLLM) AI
 * @param {string} apiKey - User's Gemini API key (optional if using Local AI)
 * @param {string} textToAnalyze - Contract, email, or marketing text
 * @returns {Promise<Object>} - Analysis results
 */
export async function analyzeContract(apiKey, textToAnalyze) {
  scanDocumentForCrisis(textToAnalyze);

  if (!textToAnalyze || textToAnalyze.trim().length < 50) {
    throw new Error(
      "Please provide more text to analyze (at least 50 characters)",
    );
  }

  // Check if ANY AI is available (Cloud or Local); fall back to pattern matching
  if (!isAnyAIAvailable()) {
    return {
      success: true,
      data: patternMatchContract(textToAnalyze),
      analyzedAt: new Date().toISOString(),
      aiMode: "offline_pattern_match",
    };
  }

  // ADR-009: the pasted contract/email text is a document the veteran
  // received, so it stays on-device only. If only an off-device AI is
  // configured, reuse the same pattern-match fallback used when no AI is
  // configured at all, with a notice explaining why.
  const routing = getDocumentAIRouting();
  if (!routing.onDeviceReady) {
    return {
      success: true,
      data: {
        ...patternMatchContract(textToAnalyze),
        _fallbackNote: buildDocumentOffDeviceNotice(
          routing.blockedProviderLabel,
        ),
      },
      analyzedAt: new Date().toISOString(),
      aiMode: "offline_pattern_match",
      offDeviceBlocked: true,
    };
  }

  const userPrompt = `${SHARK_RADAR_SYSTEM_PROMPT}

Analyze the following text from a VA claim consulting company for predatory practices:

---BEGIN TEXT---
${textToAnalyze}
---END TEXT---

Identify all red flags and provide your analysis.`;

  try {
    // Use unified AI service - automatically chooses Cloud or Local
    const rawResult = await generateAI(userPrompt, {
      dataClass: AI_DATA_CLASS.DOCUMENT,
      temperature: 0.2,
      maxTokens: 4096,
      expectJSON: true,
      skipHallucinationCheck: true, // Contract analysis returns risk flags, not diagnostic codes
    });

    // generateAI returns { text, mode } for local/swarm modes and a plain
    // string for cloud mode - normalize to a string before parsing.
    const aiText = rawResult?.text ?? rawResult;
    const content =
      typeof aiText === "string" ? aiText : JSON.stringify(aiText);

    if (!content) {
      throw new Error("No content received from AI");
    }

    // Parse JSON response
    let result;
    try {
      let cleanContent = content.trim();
      // Remove markdown formatting if present
      if (cleanContent.startsWith("```json"))
        cleanContent = cleanContent.slice(7);
      if (cleanContent.startsWith("```")) cleanContent = cleanContent.slice(3);
      if (cleanContent.endsWith("```"))
        cleanContent = cleanContent.slice(0, -3);

      result = JSON.parse(cleanContent.trim());
    } catch (parseError) {
      console.error("Parse error:", parseError, content.substring(0, 500));
      throw new Error("Failed to parse AI response. Please try again.");
    }

    // Validate required fields
    if (!result.risk_level || result.score === undefined) {
      throw new Error("AI response missing required fields. Please try again.");
    }

    return {
      success: true,
      data: result,
      analyzedAt: new Date().toISOString(),
      aiMode: getAIStatus().effectiveMode,
    };
  } catch (error) {
    console.error("Shark Radar analysis error:", error);
    throw error;
  }
}

/**
 * Get risk level color classes
 */
export function getRiskLevelColors(riskLevel) {
  switch (riskLevel?.toUpperCase()) {
    case "SAFE":
      return {
        bg: "bg-green-500",
        bgLight: "bg-green-100 dark:bg-green-900/30",
        text: "text-green-700 dark:text-green-300",
        border: "border-green-500",
        gradient: "from-green-500 to-emerald-500",
      };
    case "CAUTION":
      return {
        bg: "bg-yellow-500",
        bgLight: "bg-yellow-100 dark:bg-yellow-900/30",
        text: "text-yellow-700 dark:text-yellow-300",
        border: "border-yellow-500",
        gradient: "from-yellow-500 to-orange-500",
      };
    case "PREDATORY":
      return {
        bg: "bg-red-500",
        bgLight: "bg-red-100 dark:bg-red-900/30",
        text: "text-red-700 dark:text-red-300",
        border: "border-red-500",
        gradient: "from-red-500 to-rose-600",
      };
    default:
      return {
        bg: "bg-gray-500",
        bgLight: "bg-gray-100 dark:bg-gray-800",
        text: "text-gray-700 dark:text-gray-300",
        border: "border-gray-500",
        gradient: "from-gray-500 to-gray-600",
      };
  }
}

/**
 * Get severity color for individual flags
 */
export function getSeverityColor(severity) {
  switch (severity?.toUpperCase()) {
    case "HIGH":
      return "bg-red-100 text-red-800 border-red-300 dark:bg-red-900/30 dark:text-red-300 dark:border-red-700";
    case "MEDIUM":
      return "bg-yellow-100 text-yellow-800 border-yellow-300 dark:bg-yellow-900/30 dark:text-yellow-300 dark:border-yellow-700";
    case "LOW":
      return "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-700";
    default:
      return "bg-gray-100 text-gray-800 border-gray-300 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600";
  }
}

/**
 * Get the privacy disclosure for Shark Radar
 * Now AI-mode aware - shows different info for Cloud vs Local
 *
 * Was checking only AI_MODES.LOCAL - a legacy value getAIMode() actively
 * migrates users away from to AI_MODES.SWARM ("Warrant Council", the
 * default local-AI experience) - so every Swarm/Wllama/local-server user
 * saw the Cloud disclosure. isPrivate reflects the correct set of on-device
 * modes (see unifiedAIService.getAIStatus).
 */
export function getSharkRadarPrivacyDisclosure() {
  const status = getAIStatus();

  if (status.isPrivate) {
    return `🔒 LOCAL AI MODE - RUNS ON YOUR DEVICE

When you scan a contract or email:

1. WHAT HAPPENS: The text is processed ENTIRELY ON YOUR DEVICE by the Local AI model.

2. FULL TEXT NOT SENT TO GEMINI: Contract text is never sent to Google Gemini, even if you have saved a Gemini key. The analysis runs on your device.

3. NOT SENT TO US: Your contract text is not sent to Vet-Rate.org.

4. LOCAL RESULTS: Analysis results exist only on your device.

5. NOT LEGAL ADVICE: This tool provides educational analysis, not legal advice.

✅ This is the most private way to scan contracts for red flags.`;
  }

  return `☁️ CLOUD AI MODE (Google Gemini)

When you scan a contract or email:

1. FULL TEXT NOT SENT TO GEMINI: The contract or email text you paste into this tool is only read by an AI that runs on your device. The app refuses to send it to Google Gemini. If no on-device AI is ready, the app shows what its built-in pattern matcher found instead.

2. NO PERSONAL INFO: We recommend removing your name, SSN, or other identifying information before pasting.

3. YOUR API KEY: Your Gemini key is for other tools. It is kept in your browser on your device, and we do not receive it.

4. LOCAL RESULTS: Results are displayed on your device and are not stored on our servers.

5. NOT LEGAL ADVICE: This tool provides educational analysis, not legal advice.

💡 TIP: To scan with AI, turn on Local AI in settings (requires a WebGPU-compatible browser).

By proceeding, you acknowledge this is an educational tool to help identify potentially predatory practices.`;
}
