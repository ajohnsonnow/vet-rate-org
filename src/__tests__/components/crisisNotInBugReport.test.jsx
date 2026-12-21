/**
 * A bug report a veteran sends carries the console lines the app captured.
 * Nothing in it may show that the crisis page or the 988 notice was opened.
 */
import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import CrisisListener from "../../features/crisis/CrisisListener";
import { VoiceOrchestrator } from "../../services/VoiceOrchestrator";
import { enhancePTSDStatement } from "../../utils/aiStatementHelper";
import {
  initializeErrorCapture,
  getConsoleErrors,
} from "../../utils/bugReportUtils";

const CRISIS_TRACE = /crisis|severity|source|988|text-box/i;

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
});
