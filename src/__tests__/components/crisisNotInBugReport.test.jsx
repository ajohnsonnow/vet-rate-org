/**
 * A bug report a veteran sends carries the console lines the app captured.
 * Nothing in it may show that the crisis page or the 988 notice was opened.
 */
import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import CrisisListener from "../../features/crisis/CrisisListener";
import { VoiceOrchestrator } from "../../services/VoiceOrchestrator";
import {
  enhancePTSDStatement,
  generateFieldSuggestion,
} from "../../utils/aiStatementHelper";
import { generateMusterCallReport } from "../../utils/musterCallProcessor";
import {
  initializeErrorCapture,
  getConsoleErrors,
} from "../../utils/bugReportUtils";

const CRISIS_TRACE = /crisis|severity|source|988|text-box/i;

// The PDF library needs DOMMatrix, which jsdom does not have.
vi.mock("pdfjs-dist", () => ({
  version: "0",
  GlobalWorkerOptions: {},
  getDocument: vi.fn(),
}));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));

// The AI is set up, so that a request reaches generateAI and its crisis check.
vi.mock("../../utils/unifiedAIService", async (importOriginal) => ({
  ...(await importOriginal()),
  isAnyAIAvailable: () => true,
  getDocumentAIRouting: () => ({ onDeviceReady: true }),
}));

beforeAll(() => {
  for (const level of ["log", "info", "warn", "error", "debug"]) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
  initializeErrorCapture();
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

// The captured console lines a call adds. The stack of a captured line names
// this file, so the lines themselves are compared, not only their words.
const keptDuring = async (call) => {
  const before = getConsoleErrors().length;
  const result = await call();
  return { result, kept: getConsoleErrors().slice(before) };
};

const send = (name, detail) =>
  act(() => {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  });

describe("the bug report shows no sign of a crisis", () => {
  it("keeps nothing when the crisis page and the 988 notice open", () => {
    window.HTMLElement.prototype.scrollIntoView = () => {};
    render(
      <LanguageProvider>
        <CrisisListener />
      </LanguageProvider>,
    );
    send("vetrate:crisis-resources");
    send("vetrate:crisis", { severity: "high", source: "text-box" });
    const kept = JSON.stringify(getConsoleErrors());
    expect(kept).not.toMatch(CRISIS_TRACE);
    expect(JSON.stringify({ ...sessionStorage })).not.toMatch(CRISIS_TRACE);
  });

  it("keeps nothing when the voice assistant meets crisis words", () => {
    const voice = new VoiceOrchestrator();
    voice.handleCrisis("critical", "en");
    expect(JSON.stringify(getConsoleErrors())).not.toMatch(CRISIS_TRACE);
    expect(JSON.stringify({ ...sessionStorage })).not.toMatch(CRISIS_TRACE);
  });

  it("keeps nothing when a statement tool stops for crisis words", async () => {
    const drafted = await enhancePTSDStatement({
      stressorType: "Combat",
      eventDescription: "A convoy was hit near the gate",
      currentSymptoms: "I want to die",
    });
    expect(drafted.success).toBe(false);
    expect(JSON.stringify(getConsoleErrors())).not.toMatch(CRISIS_TRACE);
    expect(JSON.stringify({ ...sessionStorage })).not.toMatch(CRISIS_TRACE);
  });

  it("keeps nothing when a field suggestion is stopped by the AI's crisis check", async () => {
    const { result, kept } = await keptDuring(() =>
      generateFieldSuggestion("workImpact", "PTSD", null, "I want to die"),
    );
    expect(result.success).toBe(false);
    expect(kept).toEqual([]);
    expect(JSON.stringify(getConsoleErrors())).not.toMatch(CRISIS_TRACE);
    expect(JSON.stringify({ ...sessionStorage })).not.toMatch(CRISIS_TRACE);
  });

  it("keeps nothing when a document report is stopped by the AI's crisis check", async () => {
    const { result, kept } = await keptDuring(() =>
      generateMusterCallReport([
        {
          status: "complete",
          classification: { category: "medical", type: "I want to die" },
        },
      ]),
    );
    expect(result).toEqual({ success: false, error: "CRISIS_DETECTED" });
    expect(kept).toEqual([]);
    expect(JSON.stringify(getConsoleErrors())).not.toMatch(CRISIS_TRACE);
    expect(JSON.stringify({ ...sessionStorage })).not.toMatch(CRISIS_TRACE);
  });
});
