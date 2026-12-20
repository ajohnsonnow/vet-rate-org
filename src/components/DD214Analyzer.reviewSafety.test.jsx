/**
 * The real analyzer's review step: several DD-214s in one file, a double
 * click on Import, saved details a re-import could add, the dates the
 * message states, typed dates that cannot be true, and a failed write.
 * Extraction and the AI answer are the only fakes. All people and dates are
 * invented.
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

const { analyzeDocument } = await import("../utils/documentAnalyzer");
const { generateAI } = await import("../utils/unifiedAIService");
const { addImportedServicePeriod, getServiceHistory } =
  await import("../utils/veteranProfile");
const { LanguageProvider } = await import("../contexts/LanguageContext");
const { default: DD214Analyzer, _saveDd214ToProfile } =
  await import("./DD214Analyzer.jsx");

const SCAN_TEXT = `--- PAGE 1 ---
DD FORM 214 CERTIFICATE OF RELEASE OR DISCHARGE FROM ACTIVE DUTY
1. NAME (LAST, FIRST, MIDDLE):
FAKETON, JORDAN ALEX
2. DEPARTMENT, COMPONENT AND BRANCH: ARMY/ACTIVE
12A. DATE ENTERED ACTIVE DUTY THIS PERIOD: 20020305
12B. SEPARATION DATE THIS PERIOD: 20100615
24. CHARACTER OF SERVICE: HONORABLE
`;
const modelAnswer = (over = {}) =>
  JSON.stringify({
    branch: "Army",
    entryDate: "2002-03-05",
    separationDate: "2010-06-15",
    characterOfService: "Honorable",
    ...over,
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
  generateAI.mockResolvedValue({ text: modelAnswer() });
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

const row = (name) => screen.getByRole("textbox", { name: new RegExp(name) });
const type = (name, value) =>
  fireEvent.change(row(name), { target: { value } });
const alertText = () => window.alert.mock.calls[0][0];
const packetSaves = () => stores.saveDocumentToPacket.mock.calls.length;
const flush = () => new Promise((resolve) => setTimeout(resolve, 150));

describe("a file that holds more than one DD-214", () => {
  it("says no service period was added and does not claim the service history changed", async () => {
    generateAI.mockResolvedValue({ text: modelAnswer({ dd214Count: 2 }) });
    const importButton = await openReview();
    fireEvent.click(importButton);
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    expect(tours()).toEqual([]);
    expect(alertText()).toMatch(
      /no service period was added because this file holds more than one DD-214/i,
    );
    expect(alertText()).toMatch(/analyze each DD-214 by itself/i);
    expect(alertText()).toMatch(/add the periods by hand in My Packet/i);
    expect(alertText()).not.toMatch(/Service history updated/);
  });
});

describe("clicking Import Selected Fields more than once", () => {
  it("saves once for one click (the baseline)", async () => {
    const importButton = await openReview();
    fireEvent.click(importButton);
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    await flush();
    expect(tours()).toHaveLength(1);
    expect(packetSaves()).toBe(2);
  });

  it.each([2, 3])(
    "%i fast clicks add one tour, keep one document copy and show one message",
    async (clicks) => {
      const importButton = await openReview();
      fireEvent.click(
        screen.getByRole("checkbox", { name: "Service Start Date" }),
      );
      for (let i = 0; i < clicks; i += 1) fireEvent.click(importButton);
      await waitFor(() => expect(window.alert).toHaveBeenCalled());
      await flush();
      expect(tours()).toHaveLength(1);
      expect(window.alert).toHaveBeenCalledTimes(1);
      expect(packetSaves()).toBe(2);
    },
  );

  it("lets a retry through after a failed write", async () => {
    const importButton = await openReview();
    const write = vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    fireEvent.click(importButton);
    fireEvent.click(importButton);
    await screen.findByTestId("import-footer-message");
    expect(window.alert).not.toHaveBeenCalled();
    write.mockRestore();
    fireEvent.click(
      screen.getByRole("button", { name: /Import Selected Fields/ }),
    );
    await waitFor(() => expect(window.alert).toHaveBeenCalledTimes(1));
  });
});

describe("a failed tour write after the document was filed", () => {
  it("tells the veteran one copy of the document stays in My Packet if they cancel", async () => {
    const importButton = await openReview();
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    fireEvent.click(importButton);
    const message = await screen.findByTestId("import-footer-message");
    expect(message.textContent).toMatch(/could not be saved/i);
    expect(message.textContent).toMatch(/copy of this document/i);
    expect(message.textContent).toMatch(/My Packet/);
    expect(message.textContent).toMatch(/cancel/i);
  });
});

describe("dates typed into the review", () => {
  const typeAndImport = async (name, value) => {
    const importButton = await openReview();
    type(name, value);
    fireEvent.click(importButton);
    return waitFor(() => {
      const found = document.querySelector("[data-import-problem]");
      if (!found) throw new Error("no problem shown");
      return found;
    });
  };

  it.each([
    [
      "a separation before the start",
      "Separation Date",
      "2001-01-01",
      /(separation date is before the entry date|entry date is after the separation date)/i,
    ],
    [
      "an entry after the separation",
      "Service Start Date",
      "2011-01-01",
      /after the separation date/i,
    ],
    ["a date in the future", "Separation Date", "2099-01-01", /in the future/i],
    ["a two-digit year", "Service Start Date", "3/4/02", /four digits/i],
  ])("refuses %s", async (_what, name, value, pattern) => {
    const problem = await typeAndImport(name, value);
    expect(problem.textContent).toMatch(pattern);
    expect(problem.textContent).not.toMatch(/No service dates were ticked/);
    expect(window.alert).not.toHaveBeenCalled();
    expect(tours()).toEqual([]);
  });
});

describe("the message states the dates that were stored", () => {
  it("names the typed start date, not the printed one", () => {
    saveTour({
      branch: "Navy",
      serviceStartDate: "2015-01-01",
      serviceEndDate: "2019-01-01",
    });
    const result = _saveDd214ToProfile(
      {
        dd214Count: 1,
        entryDate: "2002-03-05",
        separationDate: "2010-06-15",
        branch: "Army",
      },
      "combined text",
      {
        serviceStartDate: "2002-03-10",
        serviceEndDate: "2010-06-15",
        branch: "Army",
      },
      { serviceStartDateEdited: true },
      [{ filename: "dd214-synthetic.pdf" }],
    );
    expect(result.ok).toBe(true);
    expect(result.notice).toMatch(/March 10, 2002/);
    expect(result.notice).not.toMatch(/March 5, 2002/);
  });
});

describe("a saved tour with the same dates that lacks a detail", () => {
  const savedWithoutCharacter = () =>
    saveTour({
      serviceEndDate: "2010-06-15",
      characterOfService: "",
    });

  it("says in the review and after saving that the missing detail is filled in", async () => {
    savedWithoutCharacter();
    const importButton = await openReview();
    const note = await screen.findByTestId("tour-already-saved");
    expect(note.textContent).toMatch(
      /missing character of service will be filled in/,
    );
    fireEvent.click(importButton);
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    const [period] = getServiceHistory().servicePeriods;
    expect(period.characterOfService).toMatch(/honorable/i);
    expect(alertText()).toMatch(
      /Details added from this document:.*character of service \(HONORABLE\)/,
    );
    expect(alertText()).toMatch(/Service history updated/);
    expect(getServiceHistory().servicePeriods).toHaveLength(1);
  });

  it("does not claim the service history changed when nothing was added", async () => {
    saveTour({ serviceEndDate: "2010-06-15", component: "RA" });
    const importButton = await openReview();
    fireEvent.click(importButton);
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    expect(alertText()).toMatch(/already saved, so it was not added again/);
    expect(alertText()).not.toMatch(/Service history updated/);
  });
});
