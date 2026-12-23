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
const { saveDocumentToPacket } = await import("./myPacketManager.js");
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
    const text = policyEnglish().toLowerCase();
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
      expect(text, `the policy no longer says: ${phrase}`).toContain(phrase);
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
