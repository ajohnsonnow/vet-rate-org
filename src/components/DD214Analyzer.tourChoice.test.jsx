/**
 * The real analyzer when service periods (tours) are already saved. A saved
 * tour changes only when the veteran chooses "Update the saved tour" in the
 * review; an identical tour is skipped and the message says so; a failed
 * write is reported, never shown as a success. Extraction and the AI answer
 * are the only fakes. All people and dates are invented.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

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

vi.mock("../utils/musterCallProcessor", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    persistFormationDocument: vi.fn(actual.persistFormationDocument),
  };
});

const { analyzeDocument } = await import("../utils/documentAnalyzer");
const { persistFormationDocument } =
  await import("../utils/musterCallProcessor");
const { generateAI } = await import("../utils/unifiedAIService");
const { addImportedServicePeriod, getServiceHistory } =
  await import("../utils/veteranProfile");
const { LanguageProvider } = await import("../contexts/LanguageContext");
const { default: DD214Analyzer } = await import("./DD214Analyzer.jsx");

const SCAN_TEXT = `--- PAGE 1 ---
DD FORM 214 CERTIFICATE OF RELEASE OR DISCHARGE FROM ACTIVE DUTY
1. NAME (LAST, FIRST, MIDDLE):
FAKETON, JORDAN ALEX
2. DEPARTMENT, COMPONENT AND BRANCH: ARMY/ACTIVE
12A. DATE ENTERED ACTIVE DUTY THIS PERIOD: 20020305
12B. SEPARATION DATE THIS PERIOD: 20100615
24. CHARACTER OF SERVICE: HONORABLE
`;
const MODEL_ANSWER = JSON.stringify({
  branch: "Army",
  entryDate: "2002-03-05",
  separationDate: "2010-06-15",
  characterOfService: "Honorable",
});

const saveTour = (over = {}) =>
  addImportedServicePeriod(
    {
      serviceStartDate: "2002-03-05",
      serviceEndDate: "2010-06-01",
      branch: "Army",
      characterOfService: "Honorable",
      formType: "DD214",
      ...over,
    },
    { sourceDocument: "older-copy.pdf", confidence: 0.9 },
  );
const tours = () =>
  getServiceHistory().servicePeriods.map((p) => [
    p.branch,
    p.serviceStartDate,
    p.serviceEndDate,
  ]);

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
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function openReview() {
  Element.prototype.scrollIntoView = vi.fn();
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
  await screen.findAllByRole("checkbox");
  await waitFor(() => expect(importButton.disabled).toBe(false));
  return importButton;
}

describe("a saved tour that resembles the one on the DD-214", () => {
  it("shows both side by side, preselects nothing and writes nothing until a choice is made", async () => {
    saveTour();
    const importButton = await openReview();
    const panel = await screen.findByTestId("tour-choice-panel");
    expect(panel.textContent).toMatch(/Saved now/);
    expect(panel.textContent).toMatch(/New, from this review/);
    expect(panel.querySelectorAll("input[type=radio]:checked")).toHaveLength(0);

    fireEvent.click(importButton);
    const problem = await screen.findByTestId("tour-choice-problem");
    expect(problem.textContent).toMatch(/choose what to do/i);
    expect(document.activeElement).toBe(problem);
    expect(window.alert).not.toHaveBeenCalled();
    expect(tours()).toEqual([["Army", "2002-03-05", "2010-06-01"]]);
  });

  it("updates the saved tour only when the veteran chose to, and the message says so", async () => {
    saveTour();
    const importButton = await openReview();
    fireEvent.click(
      await screen.findByRole("radio", { name: /Update the saved tour/ }),
    );
    fireEvent.click(importButton);
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    expect(tours()).toEqual([["Army", "2002-03-05", "2010-06-15"]]);
    expect(window.alert.mock.calls[0][0]).toMatch(
      /saved service period was updated.*June 1, 2010.*June 15, 2010/,
    );
  });

  it("adds a separate tour and leaves the saved one as it was", async () => {
    saveTour();
    const importButton = await openReview();
    fireEvent.click(
      await screen.findByRole("radio", { name: /Add as a separate tour/ }),
    );
    fireEvent.click(importButton);
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    expect(tours()).toEqual([
      ["Army", "2002-03-05", "2010-06-01"],
      ["Army", "2002-03-05", "2010-06-15"],
    ]);
    expect(window.alert.mock.calls[0][0]).toMatch(
      /new service period was added/i,
    );
  });

  it("refuses an update that would leave the saved tour starting after it ends, beside the choice", async () => {
    saveTour({ serviceStartDate: "2012-01-01", serviceEndDate: "2015-01-01" });
    const importButton = await openReview();
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Service Start Date" }),
    );
    const panel = await screen.findByTestId("tour-choice-panel");
    fireEvent.click(
      await screen.findByRole("radio", { name: /Update the saved tour/ }),
    );
    expect(panel).toBeTruthy();
    fireEvent.click(importButton);
    const problem = await screen.findByTestId("tour-choice-problem");
    expect(problem.textContent).toMatch(/would start after it ends/i);
    expect(problem.textContent).toMatch(
      /add this as a separate tour, or untick a row\./i,
    );
    expect(document.activeElement).toBe(problem);
    expect(window.alert).not.toHaveBeenCalled();
    expect(tours()).toEqual([["Army", "2012-01-01", "2015-01-01"]]);
  });
});

describe("a review with only one service date ticked", () => {
  it("asks which saved tour it belongs to and never attaches itself to one", async () => {
    saveTour({
      serviceStartDate: "2004-06-01",
      serviceEndDate: "2008-05-28",
    });
    const importButton = await openReview();
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Service Start Date" }),
    );
    const panel = await screen.findByTestId("tour-choice-panel");
    expect(panel.textContent).toMatch(/Which saved service period/);
    expect(panel.querySelectorAll("input[type=radio]:checked")).toHaveLength(0);

    fireEvent.click(importButton);
    expect(await screen.findByTestId("tour-choice-problem")).toBeTruthy();
    expect(tours()).toEqual([["Army", "2004-06-01", "2008-05-28"]]);

    fireEvent.click(
      screen.getByRole("radio", { name: /Add as a separate tour/ }),
    );
    fireEvent.click(importButton);
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    expect(tours()).toContainEqual(["Army", "2004-06-01", "2008-05-28"]);
    expect(tours()).toHaveLength(2);
    expect(window.alert.mock.calls[0][0]).toMatch(/marked incomplete/i);
  });
});

describe("an identical tour that is already saved", () => {
  it("is skipped with a message, and no choice is asked", async () => {
    saveTour({ serviceEndDate: "2010-06-15" });
    const importButton = await openReview();
    expect(await screen.findByTestId("tour-already-saved")).toBeTruthy();
    expect(screen.queryByTestId("tour-choice-panel")).toBeNull();
    fireEvent.click(importButton);
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    expect(tours()).toEqual([["Army", "2002-03-05", "2010-06-15"]]);
    expect(window.alert.mock.calls[0][0]).toMatch(
      /already saved, so it was not added again/i,
    );
  });
});

describe("a tour that does not resemble a saved one", () => {
  it("is added with a message that says a new service period was added", async () => {
    saveTour({
      branch: "Navy",
      serviceStartDate: "2015-01-01",
      serviceEndDate: "2019-01-01",
    });
    const importButton = await openReview();
    expect(screen.queryByTestId("tour-choice-panel")).toBeNull();
    fireEvent.click(importButton);
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    expect(tours()).toHaveLength(2);
    expect(window.alert.mock.calls[0][0]).toMatch(
      /new service period was added/i,
    );
  });
});

describe("a write that does not take", () => {
  it("says it failed, keeps the review open and shows no success", async () => {
    const importButton = await openReview();
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    fireEvent.click(importButton);
    const message = await screen.findByTestId("import-footer-message");
    expect(message.textContent).toMatch(/could not be saved/i);
    expect(window.alert).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: /Import Selected Fields/ }),
    ).toBeTruthy();
  });
});

describe("a write that does not take after a code sheet changed saved tours", () => {
  it("still says what the code sheet changed, and does not claim nothing was", async () => {
    persistFormationDocument.mockResolvedValueOnce({
      notices: ["VA's code sheet updated 1 saved tour: it settled the dates."],
      unresolved: [],
    });
    const importButton = await openReview();
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    fireEvent.click(importButton);

    const message = await screen.findByTestId("import-footer-message");
    expect(message.textContent).toMatch(/could not be saved/i);
    expect(message.textContent).toMatch(/VA's code sheet updated 1 saved tour/);
    expect(message.textContent).not.toMatch(/Nothing about your saved tours/);
  });
});

describe("what a VA code sheet did to saved tours", () => {
  it("is part of the message shown when the import is confirmed", async () => {
    persistFormationDocument.mockResolvedValueOnce({
      notices: ["VA's code sheet updated 1 saved tour: it settled the dates."],
      unresolved: [],
    });
    const importButton = await openReview();
    fireEvent.click(importButton);
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    expect(window.alert.mock.calls[0][0]).toMatch(
      /VA's code sheet updated 1 saved tour/,
    );
  });
});
