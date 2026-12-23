import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AI_DATA_CLASS } from "./aiDataClassPolicy.js";
import { APP_TRANSLATIONS } from "../i18n/translations.js";

/**
 * S6-1: the disclosures are tied to what the code sends.
 *
 * The privacy text says two things that are easy to get wrong, and that were
 * wrong before:
 *
 * 1. The FULL TEXT of a document is never sent to Gemini, but what the app
 *    read from documents and saved (rationale, evidence VA asked for, ...) is
 *    part of the context a "context" call sends.
 * 2. The Doctor's Packet and Pathfinder requests carry the saved service
 *    history and profile, not only condition names.
 *
 * These tests send real requests through generateAI to a stubbed Gemini and
 * read the body. If the code stops sending a field, the first group fails and
 * the text has to be weakened with it. If the text is rewritten to claim less
 * than the code sends, the second group fails.
 */

const KEY = "AIzaSyValidKey12345678901234567890123";

vi.mock("./localServerClient", () => ({
  checkServerHealth: vi.fn().mockResolvedValue({ available: false }),
  chatCompletion: vi.fn(),
  getServerConfig: vi.fn(() => ({ host: "localhost", port: 8080 })),
}));

function makeRequest(run) {
  const request = {};
  queueMicrotask(() => {
    request.result = run();
    request.onsuccess?.();
  });
  return request;
}

function makeTransaction(storesByName) {
  const tx = { pending: 0, oncomplete: null };
  const track = (fn) => {
    tx.pending += 1;
    return makeRequest(() => {
      const result = fn();
      tx.pending -= 1;
      if (tx.pending === 0) queueMicrotask(() => tx.oncomplete?.());
      return result;
    });
  };
  tx.objectStore = (name) => {
    if (!storesByName.has(name)) storesByName.set(name, new Map());
    const rows = storesByName.get(name);
    return {
      get: (k) => track(() => rows.get(k)),
      put: (v) => track(() => rows.set(v.id, v)),
      delete: (k) => track(() => rows.delete(k)),
      getAll: () => track(() => Array.from(rows.values())),
      clear: () => track(() => rows.clear()),
      index: () => ({ getAll: () => track(() => Array.from(rows.values())) }),
    };
  };
  return tx;
}

const fakeDatabases = new Map();
window.indexedDB = {
  open: (dbName) => {
    if (!fakeDatabases.has(dbName)) fakeDatabases.set(dbName, new Map());
    const stores = fakeDatabases.get(dbName);
    return makeRequest(() => ({
      objectStoreNames: { contains: () => true },
      createObjectStore: (name) => {
        if (!stores.has(name)) stores.set(name, new Map());
        return { createIndex: () => {} };
      },
      transaction: () => makeTransaction(stores),
    }));
  },
};

const svc = await import("./unifiedAIService.js");
const { saveDocumentToPacket, PACKET_CONTEXT_SAFE_FIELDS } =
  await import("./myPacketManager.js");
const { getVeteranAIContext } = await import("./veteranContextProvider.js");
const { generateDoctorsPacket, getNexusLogicPrivacyDisclosure } =
  await import("./nexusLogicGenerator.js");
const { getPathfinderPrivacyDisclosure } =
  await import("./pathfinderEngine.js");

function geminiBody() {
  return fetch.mock.calls
    .filter(([url]) => String(url).includes("generativelanguage"))
    .map(([, init]) => init.body)
    .join("\n");
}

function geminiCallCount() {
  return fetch.mock.calls.filter(([url]) =>
    String(url).includes("generativelanguage"),
  ).length;
}

beforeEach(() => {
  localStorage.clear();
  svc.resetAICircuitBreaker();
  svc.registerSwarmEngine(null, false, false, null);
  svc.registerLocalAIEngine(null, false, false, null, false);
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
      }),
    }),
  );
  svc.setAIMode(svc.AI_MODES.CLOUD);
  localStorage.setItem("vetrate_gemini_key", KEY);
});

afterEach(() => vi.unstubAllGlobals());

const read = (path) => readFileSync(join(process.cwd(), path), "utf8");

const policyEnglish = () =>
  [
    ...Object.values(APP_TRANSLATIONS.privacyPolicy)
      .map((leaf) => leaf.en)
      .filter((value) => typeof value === "string"),
    read("src/components/PrivacyPolicyPage.jsx"),
    read("docs/legal/privacy-policy.md"),
    read("public/privacy-policy.html"),
  ].join("\n");

// The surfaces that each list what a context call carries. PrivacyPolicyPage.jsx
// holds only the fixed warning box (the lists live in the translations it
// renders), so the generated page and the AI-tool privacy doc stand in as the
// other two. Each is checked on its own: a phrase missing from one fails.
const policySurfaces = () => ({
  "translations.js (English)": Object.values(APP_TRANSLATIONS.privacyPolicy)
    .map((leaf) => leaf.en)
    .filter((value) => typeof value === "string")
    .join("\n"),
  "docs/legal/privacy-policy.md": read("docs/legal/privacy-policy.md"),
  "public/privacy-policy.html": read("public/privacy-policy.html"),
  "docs/privacy/ai-assistant.md": read("docs/privacy/ai-assistant.md"),
});

const squash = (text) => text.replace(/\s+/g, " ").toLowerCase();

describe("a context call sends what the app saved from documents, not their full text", () => {
  const savedDocument = {
    fileName: "rd.pdf",
    fileSize: 10,
    classification: "RATING_DECISION",
    rawText: "RAWTEXTPROBE the whole page of the letter",
    extractedData: {
      rationale: "PROBERATIONALE the examiner found the knee began in service",
      evidenceNeeded: "PROBEEVIDENCE page text captured from the letter",
      examiner: "PROBEEXAMINER",
      diagnosis: "PROBEDIAGNOSIS",
    },
  };

  async function sendContextCall() {
    await saveDocumentToPacket(savedDocument);
    const context = await getVeteranAIContext({ maxPacketTokens: 1000 });
    await svc.generateAI("what should I do next?", {
      dataClass: AI_DATA_CLASS.CONTEXT,
      systemPrompt: `SYS\n${context}`,
      skipCrisisCheck: true,
      skipFeatureCheck: true,
      skipHallucinationCheck: true,
      skipValidation: true,
      useDKB: false,
    });
  }

  it("the Gemini request body carries the saved fields and not the raw text", async () => {
    await sendContextCall();
    const body = geminiBody();
    expect(geminiCallCount()).toBeGreaterThan(0);
    expect(body).toContain("PROBERATIONALE");
    expect(body).toContain("PROBEEVIDENCE");
    expect(body).toContain("PROBEEXAMINER");
    expect(body).toContain("PROBEDIAGNOSIS");
    expect(body).not.toContain("RAWTEXTPROBE");
  });

  it("the policy names those saved fields and says pasted chat text is typed text", () => {
    for (const phrase of [
      "what the app read from your documents and saved",
      "rating decisions",
      "diagnoses",
      "examiner opinions",
      "the evidence va asked for",
      "c-file findings",
      "service details from a dd-214",
      "paste into a chat or question box",
    ]) {
      for (const [name, text] of Object.entries(policySurfaces())) {
        expect(squash(text), `${name} no longer says: ${phrase}`).toContain(
          phrase,
        );
      }
    }
  });

  it("the policy still says the full text of a document is read only on your device", () => {
    expect(policyEnglish()).toMatch(
      /full text of a document you upload to, or paste into, a document tool/,
    );
  });
});

describe("the Doctor's Packet and Pathfinder requests carry the saved service history", () => {
  async function sendDoctorsPacket() {
    localStorage.setItem(
      "vet_rate_service_history",
      JSON.stringify({
        dd214Data: {
          branch: "PROBEBRANCH",
          mos: "PROBEMOS11B",
          characterOfService: "PROBECHAR",
        },
      }),
    );
    try {
      await generateDoctorsPacket(null, "PTSD", "Sleep Apnea");
    } catch {
      // the stubbed reply is not a packet; only the request matters here
    }
  }

  it("the request body has the branch, MOS and character of service", async () => {
    await sendDoctorsPacket();
    const body = geminiBody();
    expect(geminiCallCount()).toBeGreaterThan(0);
    expect(body).toContain("PROBEBRANCH");
    expect(body).toContain("PROBEMOS11B");
    expect(body).toContain("PROBECHAR");
  });

  it.each([
    ["Doctor's Packet", getNexusLogicPrivacyDisclosure],
    ["Pathfinder", getPathfinderPrivacyDisclosure],
  ])("the %s cloud disclosure lists what it sends", (_name, disclosure) => {
    const text = disclosure().toLowerCase();
    expect(text).toMatch(/cloud ai mode/);
    for (const phrase of [
      "service history",
      "branch",
      "mos",
      "entry and separation dates",
      "character of service",
      "combat service",
      "age, state",
      "saved conditions",
      "saved claims",
    ]) {
      expect(text, `${_name} no longer says: ${phrase}`).toContain(phrase);
    }
    expect(text).not.toContain("only the condition names");
  });
});

const FIELD_PHRASES = {
  combinedRating: "rating decisions",
  combinedRatingHistory: "rating decisions",
  effectiveDate: "rating decisions and dates",
  decisionDate: "rating decisions and dates",
  claimDate: "rating decisions and dates",
  letterDate: "rating decisions and dates",
  decisions: "rating decisions",
  status: "rating decisions",
  responseDeadlineDays: "the evidence va asked for",
  conditions: "conditions",
  condition: "conditions",
  evidenceNeeded: "the evidence va asked for",
  diagnosis: "diagnoses",
  diagnoses: "diagnoses",
  treatments: "treatments and medications",
  medications: "treatments and medications",
  nexusOpinion: "examiner opinions and the reasons given",
  opinion: "examiner opinions and the reasons given",
  rationale: "examiner opinions and the reasons given",
  examiner: "the names of examiners and doctors on those documents",
  provider: "the names of examiners and doctors on those documents",
  examDate: "exam and service dates",
  dateOfService: "exam and service dates",
};

describe("every field a saved document can add to a context call is named by the policy", () => {
  it("each allowlisted field has a phrase, and the policy contains it", () => {
    for (const field of PACKET_CONTEXT_SAFE_FIELDS) {
      const phrase = FIELD_PHRASES[field];
      expect(
        phrase,
        `"${field}" is now sent to Gemini: map it to a phrase and name it in the policy`,
      ).toBeTruthy();
      for (const [name, text] of Object.entries(policySurfaces())) {
        expect(
          squash(text),
          `${name} does not say: ${phrase} (${field})`,
        ).toContain(phrase);
      }
    }
  });

  it("the phrase map has no field the code no longer sends", () => {
    const sent = new Set(PACKET_CONTEXT_SAFE_FIELDS);
    for (const field of Object.keys(FIELD_PHRASES)) {
      expect(sent.has(field), `"${field}" is no longer sent`).toBe(true);
    }
  });

  it("each allowlisted field reaches the Gemini request body", async () => {
    const extractedData = Object.fromEntries(
      PACKET_CONTEXT_SAFE_FIELDS.map((field) => [field, `PROBE${field}VALUE`]),
    );
    await saveDocumentToPacket({
      fileName: "all.pdf",
      fileSize: 10,
      classification: "RATING_DECISION",
      rawText: "RAWTEXTPROBE",
      extractedData,
    });
    const context = await getVeteranAIContext({ maxPacketTokens: 8000 });
    await svc.generateAI("what next?", {
      dataClass: AI_DATA_CLASS.CONTEXT,
      systemPrompt: `SYS\n${context}`,
      skipCrisisCheck: true,
      skipFeatureCheck: true,
      skipHallucinationCheck: true,
      skipValidation: true,
      useDKB: false,
    });
    const body = geminiBody();
    for (const field of PACKET_CONTEXT_SAFE_FIELDS) {
      expect(body, `${field} did not reach the request`).toContain(
        `PROBE${field}VALUE`,
      );
    }
  });
});

describe("DD-214 and C-File details a saved document adds to a context call", () => {
  async function sendWith(documents) {
    for (const doc of documents) await saveDocumentToPacket(doc);
    const context = await getVeteranAIContext({ maxPacketTokens: 8000 });
    await svc.generateAI("what next?", {
      dataClass: AI_DATA_CLASS.CONTEXT,
      systemPrompt: `SYS\n${context}`,
      skipCrisisCheck: true,
      skipFeatureCheck: true,
      skipHallucinationCheck: true,
      skipValidation: true,
      useDKB: false,
    });
    return geminiBody();
  }

  it("a saved DD-214 sends its service details but not the name", async () => {
    const body = await sendWith([
      {
        fileName: "dd.pdf",
        fileSize: 10,
        classification: "DD214",
        rawText: "RAWTEXTPROBE",
        extractedData: {
          fullName: "PROBEFULLNAME",
          branch: "PROBEBRANCH",
          component: "PROBECOMPONENT",
          rank: "PROBERANK",
          mos: "PROBEMOS",
          entryDate: "2001-02-03",
          separationDate: "2005-06-07",
          characterOfService: "PROBECHARACTER",
          awards: ["PROBEAWARD"],
          deployments: [{ location: "PROBEDEPLOY" }],
          specialQualifications: ["PROBEQUAL"],
        },
      },
    ]);
    for (const probe of [
      "PROBEBRANCH",
      "PROBECOMPONENT",
      "PROBERANK",
      "PROBEMOS",
      "PROBECHARACTER",
      "PROBEAWARD",
      "PROBEQUAL",
    ]) {
      expect(body, `${probe} did not reach the request`).toContain(probe);
    }
    expect(body).not.toContain("PROBEFULLNAME");
    expect(body).not.toContain("RAWTEXTPROBE");
  });

  it("a saved C-File sends its findings but not its text", async () => {
    const body = await sendWith([
      {
        fileName: "cf.pdf",
        fileSize: 10,
        classification: "C_FILE",
        rawText: "RAWTEXTPROBE",
        extractedData: {
          summary: "PROBESUMMARY",
          potential_claims: [
            { condition: "PROBECONDITION", missing_element: "PROBEMISSING" },
          ],
          exposures: ["PROBEEXPOSURE"],
        },
      },
    ]);
    for (const probe of [
      "PROBESUMMARY",
      "PROBECONDITION",
      "PROBEMISSING",
      "PROBEEXPOSURE",
    ]) {
      expect(body, `${probe} did not reach the request`).toContain(probe);
    }
    expect(body).not.toContain("RAWTEXTPROBE");
  });
});
