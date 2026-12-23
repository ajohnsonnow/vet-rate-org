/**
 * Which crisis check runs is decided by whether the box still holds exactly
 * what the app read from the file, not by the privacy flag. The privacy flag
 * stays set once a file has been loaded (so the text stays on the device), but
 * anything the veteran types is their own words and must get the typed-text
 * check, as it did before the flag became sticky.
 * Both helpers are spied on; no wording is typed or asserted here.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import Pathfinder from "../../components/Pathfinder.jsx";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";

const DOC_TEXT =
  "DOCTEXTPROBE PTSD - 70% the examiner wrote that the veteran sleeps badly.";
const TYPED = "TYPEDPROBE My own note about how badly I sleep.";

vi.mock("../../utils/documentAnalyzer.js", () => ({
  analyzeDocument: vi.fn(async () => ({ text: DOC_TEXT })),
  isFileSupported: () => true,
  getFileTypeLabel: () => "file",
  getAcceptString: () => "",
}));

vi.mock("../../utils/pathfinderEngine.js", async (importOriginal) => ({
  ...(await importOriginal()),
  analyzeStrategy: vi.fn(async () => ({ opportunities: [] })),
}));

vi.mock("../../utils/unifiedAIService.js", async (importOriginal) => ({
  ...(await importOriginal()),
  isAnyAIAvailable: () => true,
}));

vi.mock("../../utils/crisisWatch.js", async (importOriginal) => ({
  ...(await importOriginal()),
  stopForDanger: vi.fn(() => false),
}));

vi.mock("../../utils/crisisInterceptor.js", async (importOriginal) => ({
  ...(await importOriginal()),
  scanDocumentForCrisis: vi.fn(() => false),
}));

const crisisWatch = await import("../../utils/crisisWatch.js");
const crisisInterceptor = await import("../../utils/crisisInterceptor.js");
const engine = await import("../../utils/pathfinderEngine.js");

async function loadFile() {
  vi.spyOn(window, "alert").mockImplementation(() => {});
  render(
    <LanguageProvider>
      <Pathfinder />
    </LanguageProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: /drop in file/i }));
  fireEvent.change(document.querySelector('input[type="file"]'), {
    target: {
      files: [new File(["x"], "letter.pdf", { type: "application/pdf" })],
    },
  });
  fireEvent.click(await screen.findByRole("button", { name: /extract/i }));
  return waitFor(() => {
    const el = document.querySelector("textarea");
    expect(el.value).toContain("DOCTEXTPROBE");
    return el;
  });
}

async function analyze() {
  fireEvent.click(
    await screen.findByRole("button", { name: /analyze my strategy/i }),
  );
  await waitFor(() => expect(engine.analyzeStrategy).toHaveBeenCalled());
}

const typedCheckCalls = () => crisisWatch.stopForDanger.mock.calls;
const documentScanCalls = () =>
  crisisInterceptor.scanDocumentForCrisis.mock.calls;

describe("Pathfinder: the crisis check follows what is in the box", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem("vetrate_ai_consent", "true");
  });

  it("runs the document scan, not the typed check, when the file text is untouched", async () => {
    await loadFile();
    await analyze();
    expect(documentScanCalls()).toHaveLength(1);
    expect(typedCheckCalls()).toHaveLength(0);
  });

  it("runs the typed check after the veteran edits the file text", async () => {
    const box = await loadFile();
    fireEvent.change(box, { target: { value: `${box.value} (edited)` } });
    await analyze();
    expect(typedCheckCalls()).toHaveLength(1);
    expect(documentScanCalls()).toHaveLength(0);
  });

  it("runs the typed check after the box is emptied and new text typed", async () => {
    const box = await loadFile();
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.change(box, { target: { value: TYPED } });
    await analyze();
    expect(typedCheckCalls().at(-1)[0]).toBe(TYPED);
    expect(documentScanCalls()).toHaveLength(0);
  });

  it("runs the typed check after Clear All and new text", async () => {
    await loadFile();
    fireEvent.click(screen.getByRole("button", { name: /clear all/i }));
    fireEvent.change(document.querySelector("textarea"), {
      target: { value: TYPED },
    });
    fireEvent.change(screen.getAllByRole("combobox")[0], {
      target: { value: "PTSD" },
    });
    await analyze();
    expect(typedCheckCalls().at(-1)[0]).toBe(TYPED);
    expect(documentScanCalls()).toHaveLength(0);
  });
});
