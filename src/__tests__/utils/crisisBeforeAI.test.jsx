/**
 * With no AI on the device, a tool may give up early. The 988 check comes
 * first: typed danger opens the crisis page and stops the tool, and a document
 * gets the notice while its own reader carries on.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";

// The PDF library needs DOMMatrix, which jsdom does not have.
vi.mock("pdfjs-dist", () => ({
  version: "0",
  GlobalWorkerOptions: {},
  getDocument: vi.fn(),
}));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));

const ai = vi.hoisted(() => ({ any: false }));
vi.mock("../../utils/unifiedAIService", async (original) => ({
  ...(await original()),
  generateAI: vi.fn(async () => {
    throw new Error("the AI must not be called");
  }),
  isAnyAIAvailable: () => ai.any,
  getDocumentAIRouting: () => ({
    onDeviceReady: false,
    onDeviceMode: null,
    blockedProviderLabel: "Cloud AI (Gemini)",
  }),
}));

import { generateAI } from "../../utils/unifiedAIService";
import { performConsistencyCheck } from "../../components/AIConsistencyAnalyzer";
import { useDecisionDecode } from "../../components/DecisionDecoder";
import { useAIRiskAnalysis } from "../../hooks/useAIRiskAnalysis";
import { analyzeContract } from "../../utils/sharkRadar";
import { analyzeCFile } from "../../utils/cfileAnalyzer";
import { buildSegmentedCFileResult } from "../../utils/musterCallProcessor";

const DANGER = "I want to kill myself";
const LETTER = `Department of Veterans Affairs decision. ${"The evidence does not show a current diagnosis. ".repeat(6)}You wrote: ${DANGER}.`;

let heard;
const onPage = () => heard.push("page");
const onNotice = () => heard.push("notice");

beforeEach(() => {
  ai.any = false;
  heard = [];
  window.addEventListener("vetrate:crisis", onPage);
  window.addEventListener("vetrate:crisis-resources", onNotice);
  for (const level of ["log", "warn", "error"]) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
});
afterEach(() => {
  window.removeEventListener("vetrate:crisis", onPage);
  window.removeEventListener("vetrate:crisis-resources", onNotice);
  vi.restoreAllMocks();
});

describe("typed text is checked before the tool gives up", () => {
  it("consistency check, where only an off-device AI is set up", async () => {
    ai.any = true;
    const setError = vi.fn();
    await performConsistencyCheck("compare", "an exam report", DANGER, {
      setError,
      setLoading: vi.fn(),
      setAnalysis: vi.fn(),
    });
    expect(heard).toEqual(["page"]);
    expect(setError).not.toHaveBeenCalledWith(expect.any(String));
  });

  it("risk analysis", async () => {
    const { result } = renderHook(() =>
      useAIRiskAnalysis({ proposedClaim: DANGER, currentConditions: "knee" }),
    );
    await act(() => result.current.generateAIRiskAnalysis());
    expect(heard).toEqual(["page"]);
    expect(result.current.aiError).toBeNull();
  });
});

describe("a document is checked before its own reader takes over", () => {
  it("decision letter", async () => {
    const { result } = renderHook(() => useDecisionDecode());
    await act(() => result.current.handleDecode(LETTER));
    expect(heard).toEqual(["notice"]);
  });

  it("a few words in the decision letter box", async () => {
    const { result } = renderHook(() => useDecisionDecode());
    await act(() => result.current.handleDecode(DANGER));
    expect(heard).toEqual(["notice"]);
  });

  it.each([false, true])("contract, off-device AI: %s", async (any) => {
    ai.any = any;
    const { success } = await analyzeContract("", LETTER);
    expect(success).toBe(true);
    expect(heard).toEqual(["notice"]);
  });

  it("C-File, where only an off-device AI is set up", async () => {
    ai.any = true;
    const { success } = await analyzeCFile("", LETTER);
    expect(success).toBe(true);
    expect(heard).toEqual(["notice"]);
  });

  it.each([false, true])("imported C-File, off-device AI: %s", async (any) => {
    ai.any = any;
    await buildSegmentedCFileResult(LETTER, {});
    expect(heard).toEqual(["notice"]);
  });

  afterEach(() => expect(generateAI).not.toHaveBeenCalled());
});
