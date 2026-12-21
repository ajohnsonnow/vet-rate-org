/**
 * A slow import, end to end. While the import runs its button is disabled and
 * says it is working, and Cancel stops the import before its next step rather
 * than closing the dialog over a save that goes on, and then says which steps
 * were saved and which were not. Extraction, the AI answer and the Knowledge
 * Base and My Packet stores are the only fakes. Fixture values are synthetic.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

globalThis.DOMMatrix ??= class DOMMatrix {};
globalThis.Path2D ??= class Path2D {};
globalThis.ImageData ??= class ImageData {};

vi.mock("../utils/documentAnalyzer", async (importOriginal) => ({
  ...(await importOriginal()),
  analyzeDocument: vi.fn(),
}));
vi.mock("../utils/smolVLMService", () => ({
  smolVLMService: {},
  isSmolVLMSupported: () => false,
}));
vi.mock("../utils/unifiedAIService", async (importOriginal) => ({
  ...(await importOriginal()),
  getAIStatus: () => ({ anyAvailable: true }),
  getDocumentAIRouting: () => ({ onDeviceReady: true }),
  generateAI: vi.fn(),
}));
const stores = vi.hoisted(() => ({
  addDocumentToVKB: vi.fn(),
  saveDocumentToPacket: vi.fn(),
}));
vi.mock("../utils/veteranKnowledgeBase", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    addDocumentToVKB: stores.addDocumentToVKB,
    saveVKB: vi.fn().mockResolvedValue(undefined),
    loadVKB: vi.fn(async () => actual.initializeVKB()),
  };
});
vi.mock("../utils/myPacketManager", async (importOriginal) => ({
  ...(await importOriginal()),
  saveDocumentToPacket: stores.saveDocumentToPacket,
  getAllExtractedData: vi.fn(async () => ({ dd214s: [] })),
}));

const { analyzeDocument } = await import("../utils/documentAnalyzer");
const { generateAI } = await import("../utils/unifiedAIService");
const { addImportedServicePeriod, getVeteranProfile } =
  await import("../utils/veteranProfile");
const { LanguageProvider } = await import("../contexts/LanguageContext");
const { default: DD214Analyzer, _stoppedImportMessage } =
  await import("./DD214Analyzer.jsx");

const SCAN_TEXT = `--- PAGE 1 ---
DD FORM 214 CERTIFICATE OF RELEASE OR DISCHARGE FROM ACTIVE DUTY
1. NAME (LAST, FIRST, MIDDLE):
FAKETON, JORDAN ALEX
2. DEPARTMENT, COMPONENT AND BRANCH: ARMY/ACTIVE
4A. GRADE, RATE OR RANK: SGT
5. DATE OF BIRTH: 19840315
12A. DATE ENTERED ACTIVE DUTY THIS PERIOD: 20020305
12B. SEPARATION DATE THIS PERIOD: 20100615
24. CHARACTER OF SERVICE: HONORABLE
`;
const MODEL_ANSWER = JSON.stringify({
  branch: "Army",
  rank: "SGT",
  mos: "11B",
  entryDate: "2002-03-05",
  separationDate: "2010-06-15",
  characterOfService: "Honorable",
});

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  window.alert = vi.fn();
  analyzeDocument.mockResolvedValue({
    text: SCAN_TEXT,
    pageCount: 1,
    method: "text",
    ocrUsed: false,
  });
  generateAI.mockResolvedValue({ text: MODEL_ANSWER });
  stores.addDocumentToVKB.mockResolvedValue({
    success: true,
    documentId: "d1",
  });
  stores.saveDocumentToPacket.mockResolvedValue({ success: true });
});

async function dropScanAndOpenImportDialog() {
  render(
    <LanguageProvider>
      <DD214Analyzer
        onClose={vi.fn()}
        initialFile={
          new File(["x"], "sample-dd214.pdf", { type: "application/pdf" })
        }
      />
    </LanguageProvider>,
  );
  const analyze = await screen.findByRole("button", {
    name: /analyze with ai/i,
  });
  await waitFor(() => expect(analyzeDocument).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(analyze.disabled).toBe(false));
  fireEvent.click(analyze);
  const importButton = await screen.findByRole(
    "button",
    { name: /Import Selected Fields/ },
    { timeout: 5000 },
  );
  // The dialog commits its buttons first and its rows, with their ticks, in
  // a later effect. Every test here goes on to use the rows.
  await screen.findAllByRole("checkbox");
  return importButton;
}

// The nth Knowledge Base write after the dialog opened (1 is the scanned
// document's own filing, 2 the profile import's) waits until it is released.
let finishKnowledgeBase;
const slowKnowledgeBase = (slowCall = 1) => {
  stores.addDocumentToVKB.mockReset();
  let call = 0;
  stores.addDocumentToVKB.mockImplementation(() => {
    call += 1;
    if (call !== slowCall) {
      return Promise.resolve({ success: true, documentId: "d1" });
    }
    return new Promise((resolve) => {
      finishKnowledgeBase = () => resolve({ success: true, documentId: "d1" });
    });
  });
};
const packetCopiesOfTheAnalysis = () =>
  stores.saveDocumentToPacket.mock.calls.filter(([saved]) => saved.aiAnalysis);

describe("an import that is slow to save", () => {
  it("shows a working button that is disabled and named for screen readers, then closes when done", async () => {
    const importButton = await dropScanAndOpenImportDialog();
    await waitFor(() => expect(importButton.disabled).toBe(false));
    slowKnowledgeBase();
    const note = screen.getByTestId("import-working-note");
    expect(note.getAttribute("role")).toBe("status");
    expect(note.textContent).toBe("");

    fireEvent.click(importButton);

    const working = await screen.findByRole("button", {
      name: "Importing, please wait",
    });
    expect(working.disabled).toBe(true);
    expect(working.getAttribute("aria-busy")).toBe("true");
    expect(working.textContent).toMatch(/Importing/);
    expect(screen.getByTestId("import-working-note")).toBe(note);
    expect(note.textContent).toMatch(
      /Cancel stops the import before its next step/,
    );

    await waitFor(() => expect(stores.addDocumentToVKB).toHaveBeenCalled());
    finishKnowledgeBase();
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    expect(stores.saveDocumentToPacket).toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "Importing, please wait" }),
    ).toBeNull();
  });
});

describe("Cancel during a slow import", () => {
  it("stops before the profile is written when Cancel is pressed during the first step, and says nothing but the scan was saved", async () => {
    const importButton = await dropScanAndOpenImportDialog();
    await waitFor(() => expect(importButton.disabled).toBe(false));
    slowKnowledgeBase(1);
    fireEvent.click(importButton);
    await waitFor(() => expect(stores.addDocumentToVKB).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /Cancel/ }));

    expect(screen.getByTestId("import-working-note").textContent).toMatch(
      /Stopping after the step in progress/,
    );
    expect(
      screen.getByRole("button", { name: "Importing, please wait" }).disabled,
    ).toBe(true);

    finishKnowledgeBase();
    const message = await screen.findByTestId("import-footer-message");
    expect(message.textContent).toMatch(/stopped before it finished/);
    expect(message.textContent).toMatch(
      /Already saved: the scanned document, filed in your Knowledge Base and My Packet\./,
    );
    expect(message.textContent).toMatch(
      /Not saved: your service period, awards and profile fields; the entry in your Knowledge Base; the extracted DD-214 data in My Packet\./,
    );
    expect(stores.addDocumentToVKB).toHaveBeenCalledTimes(1);
    expect(packetCopiesOfTheAnalysis()).toHaveLength(0);
    expect(window.alert).not.toHaveBeenCalled();
    expect(getVeteranProfile().branch).toBeFalsy();
    expect(screen.getByTestId("import-working-note").textContent).toBe("");
    expect(
      screen.getByRole("button", { name: /Import Selected Fields/ }).disabled,
    ).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /Cancel/ }));
    expect(screen.queryByTestId("import-footer-message")).toBeNull();
  });

  it("stops before My Packet when Cancel is pressed during the Knowledge Base step, and says the profile was saved", async () => {
    const importButton = await dropScanAndOpenImportDialog();
    await waitFor(() => expect(importButton.disabled).toBe(false));
    slowKnowledgeBase(2);
    fireEvent.click(importButton);
    await waitFor(() =>
      expect(stores.addDocumentToVKB).toHaveBeenCalledTimes(2),
    );

    fireEvent.click(screen.getByRole("button", { name: /Cancel/ }));
    finishKnowledgeBase();

    const message = await screen.findByTestId("import-footer-message");
    expect(message.textContent).toMatch(
      /Already saved: the scanned document, filed in your Knowledge Base and My Packet; your service period, awards and profile fields; the entry in your Knowledge Base\./,
    );
    expect(message.textContent).toMatch(
      /Not saved: the extracted DD-214 data in My Packet\./,
    );
    expect(packetCopiesOfTheAnalysis()).toHaveLength(0);
    expect(window.alert).not.toHaveBeenCalled();
    expect(getVeteranProfile().branch).toBeTruthy();
  });
});

describe("Cancel when there is nothing left to stop", () => {
  it("says the last step cannot be stopped, disables Cancel, and finishes", async () => {
    const importButton = await dropScanAndOpenImportDialog();
    await waitFor(() => expect(importButton.disabled).toBe(false));
    let finishPacket;
    stores.saveDocumentToPacket.mockImplementation(
      (saved) =>
        new Promise((resolve) => {
          if (!saved.aiAnalysis) return resolve({ success: true });
          finishPacket = () => resolve({ success: true });
        }),
    );
    fireEvent.click(importButton);
    await waitFor(() => expect(finishPacket).toBeTypeOf("function"));

    expect(screen.getByTestId("import-working-note").textContent).toMatch(
      /last step\. It cannot be stopped now/,
    );
    const cancel = screen.getByRole("button", { name: /Cancel/ });
    expect(cancel.disabled).toBe(true);
    fireEvent.click(cancel);
    expect(screen.queryByTestId("import-footer-message")).toBeNull();

    finishPacket();
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    expect(window.alert.mock.calls[0][0]).toMatch(/saved/i);
  });

  it("still closes at once when Cancel is pressed and nothing is running", async () => {
    const importButton = await dropScanAndOpenImportDialog();
    expect(importButton).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Cancel/ }));
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: /Import Selected Fields/ }),
      ).toBeNull(),
    );
    expect(stores.addDocumentToVKB).not.toHaveBeenCalled();
  });
});

describe("Cancel after the profile step changed a saved tour", () => {
  it("keeps what the profile step did to a saved tour when Cancel stops the import", async () => {
    addImportedServicePeriod(
      {
        serviceStartDate: "2002-03-05",
        serviceEndDate: "2010-06-15",
        branch: "Army",
        formType: "DD214",
      },
      { sourceDocument: "older.pdf", confidence: 50 },
    );
    const importButton = await dropScanAndOpenImportDialog();
    await waitFor(() => expect(importButton.disabled).toBe(false));
    slowKnowledgeBase(2);
    fireEvent.click(importButton);
    await waitFor(() =>
      expect(stores.addDocumentToVKB).toHaveBeenCalledTimes(2),
    );

    fireEvent.click(screen.getByRole("button", { name: /Cancel/ }));
    finishKnowledgeBase();

    const message = await screen.findByTestId("import-footer-message");
    expect(message.textContent).toMatch(/stopped before it finished/);
    expect(message.textContent).toMatch(
      /Details added from this document: .*rank \(SGT\)/,
    );
  });
});

describe("the message for a stopped import", () => {
  const stopped = (done, notices = []) =>
    _stoppedImportMessage({ steps: 0, ...done }, notices);

  it("keeps the notice about a saved tour after the profile step, and puts it last", () => {
    const text = _stoppedImportMessage(
      { filed: 0, deferred: 0, steps: 1 },
      ["VA's code sheet updated 1 saved tour."],
      "The saved service period was updated. It was A; it is now B.",
    );
    expect(text).toMatch(/Already saved: your service period/);
    expect(text).toMatch(
      /Choose Import again to finish\. The saved service period was updated\. It was A; it is now B\. VA's code sheet updated 1 saved tour\.$/,
    );
  });

  it("says no scanned document was filed when none was", () => {
    const text = stopped({ filed: 0, deferred: 2 });
    expect(text).toMatch(/Nothing was saved\./);
    expect(text).toMatch(/Not saved: the 2 scanned documents \(/);
    expect(text).not.toMatch(/0 of 2/);
  });

  it("lists the scanned documents not yet filed when only some were", () => {
    const text = stopped({ filed: 1, deferred: 3 });
    expect(text).toMatch(/Already saved: 1 of 3 scanned documents, filed in/);
    expect(text).toMatch(/Not saved: the other 2 scanned documents \(/);
  });

  it("says a single scanned document is still to be filed, not already filed", () => {
    const text = stopped({ filed: 0, deferred: 1 });
    expect(text).toMatch(/Nothing was saved\./);
    expect(text).toMatch(
      /Not saved: the scanned document \(to be filed in your Knowledge Base and My Packet\);/,
    );
    expect(text).not.toMatch(/Already saved: the scanned document/);
  });

  it("says 'the other scanned document' when one of several is left", () => {
    const text = stopped({ filed: 1, deferred: 2 });
    expect(text).toMatch(/Already saved: 1 of 2 scanned documents, filed in/);
    expect(text).toMatch(/Not saved: the other scanned document \(to be/);
    expect(text).not.toMatch(/the other 1/);
  });

  it("lists nothing about scans when every one was filed", () => {
    const text = stopped({ filed: 2, deferred: 2 });
    expect(text).toMatch(/Already saved: 2 of 2 scanned documents, filed in/);
    expect(text).not.toMatch(/the other/);
  });
});
