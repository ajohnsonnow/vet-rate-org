/**
 * The privacy policy says the full text of a document is never sent to
 * Gemini. Pathfinder's Drop In File fills "Additional Context" with text the
 * app read from the file. Editing that box used to mark the text "typed", so
 * the document text could go to Gemini as a context call. The document flag
 * now changes only through Clear All; typing, deleting and pasting never
 * clear it.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import Pathfinder from "../../components/Pathfinder.jsx";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";

const DOC_TEXT =
  "DOCTEXTPROBE PTSD - 70% the examiner wrote that the veteran sleeps badly.";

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

const engine = await import("../../utils/pathfinderEngine.js");

function renderPathfinder() {
  return render(
    <LanguageProvider>
      <Pathfinder />
    </LanguageProvider>,
  );
}

async function loadFile() {
  vi.spyOn(window, "alert").mockImplementation(() => {});
  fireEvent.click(await screen.findByRole("button", { name: /drop in file/i }));
  const input = document.querySelector('input[type="file"]');
  fireEvent.change(input, {
    target: {
      files: [new File(["x"], "letter.pdf", { type: "application/pdf" })],
    },
  });
  fireEvent.click(await screen.findByRole("button", { name: /extract/i }));
  const box = await waitFor(() => {
    const el = document.querySelector("textarea");
    expect(el.value).toContain("DOCTEXTPROBE");
    return el;
  });
  return box;
}

async function analyzeAndRead() {
  fireEvent.click(
    await screen.findByRole("button", { name: /analyze my strategy/i }),
  );
  await waitFor(() => expect(engine.analyzeStrategy).toHaveBeenCalled());
  const calls = engine.analyzeStrategy.mock.calls;
  const [, , context, options] = calls[calls.length - 1];
  return { context, options };
}

describe("Pathfinder: text the app read from a file stays a document", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem("vetrate_ai_consent", "true");
  });

  it("is still analysed as a document after the veteran edits the box", async () => {
    renderPathfinder();
    const box = await loadFile();
    fireEvent.change(box, { target: { value: `${box.value} (edited)` } });
    const { context, options } = await analyzeAndRead();
    expect(context).toContain("DOCTEXTPROBE");
    expect(options.additionalContextIsDocument).toBe(true);
  });

  it("is still a document when the box is emptied and the file text is put back", async () => {
    renderPathfinder();
    const box = await loadFile();
    const original = box.value;
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.change(box, { target: { value: original } });
    const { context, options } = await analyzeAndRead();
    expect(context).toContain("DOCTEXTPROBE");
    expect(options.additionalContextIsDocument).toBe(true);
  });

  it("is still a document when the box is emptied and new text is typed", async () => {
    renderPathfinder();
    const box = await loadFile();
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.change(box, {
      target: { value: "My own note about how badly I sleep." },
    });
    const { context, options } = await analyzeAndRead();
    expect(context).toBe("My own note about how badly I sleep.");
    expect(options.additionalContextIsDocument).toBe(true);
  });

  it("analyses new typed text as context after Clear All", async () => {
    renderPathfinder();
    await loadFile();
    fireEvent.click(screen.getByRole("button", { name: /clear all/i }));
    fireEvent.change(document.querySelector("textarea"), {
      target: { value: "My own note after clearing everything." },
    });
    fireEvent.change(screen.getAllByRole("combobox")[0], {
      target: { value: "PTSD" },
    });
    const { options } = await analyzeAndRead();
    expect(options.additionalContextIsDocument).toBe(false);
  });
});
