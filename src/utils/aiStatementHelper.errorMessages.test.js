/**
 * A failed AI request says what happened: a blocked document keeps its own
 * message, a real connection failure says so, and nothing else is blamed on
 * the network.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

vi.mock("./unifiedAIService", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    generateAI: vi.fn(),
    isAnyAIAvailable: vi.fn(() => true),
  };
});

const unifiedAIService = await import("./unifiedAIService.js");
const {
  generateFieldSuggestion,
  searchVSOs,
  stressTestStatement,
  decodeDecision,
} = await import("./aiStatementHelper.js");
const { DocumentOffDeviceBlockedError } =
  await import("./aiDataClassPolicy.js");

const TEXT =
  "My back has hurt every day since basic training and I never got it checked out until now.";

const calls = {
  fieldSuggestion: () => generateFieldSuggestion("workImpact", "tinnitus"),
  vsoSearch: () => searchVSOs("78701"),
  stressTest: () => stressTestStatement(TEXT, { isDocument: true }),
  decisionDecoder: () => decodeDecision(TEXT),
};

const fail = (error) => unifiedAIService.generateAI.mockRejectedValue(error);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe.each(Object.entries(calls))("%s failures", (_name, call) => {
  it("keeps the blocked-document message", async () => {
    const blocked = new DocumentOffDeviceBlockedError("Gemini");
    fail(blocked);

    const result = await call();

    expect(result.success).toBe(false);
    expect(result.error).toBe(blocked.message);
  });

  it("says a lost connection is a connection problem", async () => {
    fail(new TypeError("Failed to fetch"));

    const result = await call();

    expect(result.error).toBe(
      "Network error. Please check your connection and try again.",
    );
  });

  it("does not blame the network for an unexplained failure", async () => {
    fail(new Error(""));

    const result = await call();

    expect(result.success).toBe(false);
    expect(result.error).not.toMatch(/network|connection/i);
    expect(result.error).toMatch(/could not finish this request/i);
  });
});

it("decodeDecision marks a blocked document so the screen can fall back", async () => {
  fail(new DocumentOffDeviceBlockedError("Gemini"));

  const result = await decodeDecision(TEXT);

  expect(result.isOffDeviceBlocked).toBe(true);
  expect(result.providerLabel).toBe("Gemini");
});
