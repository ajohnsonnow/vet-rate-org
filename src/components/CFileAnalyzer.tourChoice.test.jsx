/**
 * Saving a C-File to the records when a service period (tour) in it matches
 * one already saved. The save asks the veteran, changes a saved tour only if
 * they chose to update it, and says what it did. All people and dates are
 * invented.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { createFakeIndexedDB } from "../__tests__/helpers/fakeIndexedDB";

globalThis.DOMMatrix ??= class DOMMatrix {};
globalThis.Path2D ??= class Path2D {};
globalThis.ImageData ??= class ImageData {};

vi.stubGlobal("indexedDB", createFakeIndexedDB().indexedDB);

vi.mock("../utils/veteranContextProvider", async (importOriginal) => ({
  ...(await importOriginal()),
  mergeAnalysisIntoVkb: vi.fn().mockResolvedValue(undefined),
}));

const { mergeAnalysisIntoVkb } =
  await import("../utils/veteranContextProvider");
const { CFileSaveToRecords } = await import("./CFileAnalyzer.jsx");
const { addServicePeriod, getServicePeriods, updateServicePeriod } =
  await import("../utils/veteranProfile");

const FILE = { name: "army-dd214.pdf", size: 10 };
const EXTRACTED = {
  totalPages: 1,
  text: "Generic claims file text. ".repeat(20),
  deferredResult: {
    filename: FILE.name,
    size: FILE.size,
    text: "",
    classification: { type: "service_record", confidence: 90 },
    extractedData: {
      type: "service_record",
      formType: "DD214",
      branch: "Army",
      serviceStartDate: "2004-04-12",
      serviceEndDate: "2008-04-11",
      veteranName: "Not Saved",
    },
  },
};
const ANALYSIS = {
  potential_claims: [{ condition: "Tinnitus", evidence: "noted" }],
  timeline: [],
};

const renderPanel = (extractedText = EXTRACTED) =>
  render(
    <CFileSaveToRecords
      file={FILE}
      extractedText={extractedText}
      analysisResult={ANALYSIS}
    />,
  );

const ONE_DATE = {
  ...EXTRACTED,
  deferredResult: {
    ...EXTRACTED.deferredResult,
    extractedData: {
      ...EXTRACTED.deferredResult.extractedData,
      serviceEndDate: undefined,
    },
  },
};

const save = () =>
  fireEvent.click(screen.getByRole("button", { name: "Save to my records" }));

const saveHandEditedTour = () => {
  const id = addServicePeriod({
    serviceStartDate: "2004-04-12",
    serviceEndDate: "2007-01-01",
    branch: "Army",
  });
  updateServicePeriod(id, { serviceEndDate: "2007-01-02" });
  return id;
};

const saved = (id) => getServicePeriods().find((p) => p.id === id);

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("saving a C-File with a tour that matches a saved one", () => {
  it("shows the choice and saves nothing until the veteran has made it", async () => {
    const id = saveHandEditedTour();
    renderPanel();
    expect(screen.getByTestId("tour-choice-panel")).toBeTruthy();

    save();

    expect(await screen.findByTestId("tour-choice-problem")).toHaveTextContent(
      /Choose what to do with this service period/,
    );
    expect(mergeAnalysisIntoVkb).not.toHaveBeenCalled();
    expect(getServicePeriods()).toHaveLength(1);
    expect(saved(id).serviceEndDate).toBe("2007-01-02");
  });

  it("updates the saved tour the veteran chose and says so", async () => {
    const id = saveHandEditedTour();
    renderPanel();

    fireEvent.click(screen.getByLabelText(/^Update the saved tour/));
    save();

    const notices = await screen.findByTestId("cfile-save-tour-notices");
    expect(notices).toHaveTextContent(/The saved service period was updated/);
    expect(mergeAnalysisIntoVkb).toHaveBeenCalledTimes(1);
    expect(getServicePeriods()).toHaveLength(1);
    expect(saved(id).serviceEndDate).toBe("2008-04-11");
  });

  it("adds a separate tour and leaves the saved one as it was when the veteran chose to add", async () => {
    const id = saveHandEditedTour();
    renderPanel();

    fireEvent.click(screen.getByLabelText(/^Add as a separate tour/));
    save();

    await waitFor(() => expect(mergeAnalysisIntoVkb).toHaveBeenCalledTimes(1));
    expect(getServicePeriods()).toHaveLength(2);
    expect(saved(id).serviceEndDate).toBe("2007-01-02");
  });

  it("saves without asking when the same tour is already saved", async () => {
    addServicePeriod({
      serviceStartDate: "2004-04-12",
      serviceEndDate: "2008-04-11",
      branch: "Army",
    });
    renderPanel();
    expect(screen.queryByTestId("tour-choice-panel")).toBeNull();
    expect(screen.getByTestId("tour-already-saved")).toBeTruthy();

    save();

    await waitFor(() => expect(mergeAnalysisIntoVkb).toHaveBeenCalledTimes(1));
    expect(getServicePeriods()).toHaveLength(1);
  });

  it("saves a tour that nothing resembles without asking", async () => {
    renderPanel();
    expect(screen.queryByTestId("tour-choice-panel")).toBeNull();

    save();

    await waitFor(() => expect(mergeAnalysisIntoVkb).toHaveBeenCalledTimes(1));
    expect(getServicePeriods()).toHaveLength(1);
  });
});

describe("saving again after a save that stopped part way", () => {
  it("does not add a one-date tour a second time, and says what the first try added", async () => {
    saveHandEditedTour();
    mergeAnalysisIntoVkb.mockRejectedValueOnce(new Error("storage stalled"));
    renderPanel(ONE_DATE);

    fireEvent.click(screen.getByLabelText(/^Add as a separate tour/));
    save();

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(getServicePeriods()).toHaveLength(2);
    expect(screen.getByTestId("cfile-save-tour-notices")).toHaveTextContent(
      /A new service period was added/,
    );

    save();

    await waitFor(() =>
      expect(screen.getByTestId("tour-choice-panel")).toBeTruthy(),
    );
    expect(getServicePeriods()).toHaveLength(2);
  });
});

describe("a C-File whose lone start date cannot update the saved tour", () => {
  it("refuses the update beside the choice, and does not offer unticking a row, which changes nothing here", async () => {
    saveHandEditedTour();
    const lateStart = {
      ...ONE_DATE,
      deferredResult: {
        ...ONE_DATE.deferredResult,
        extractedData: {
          ...ONE_DATE.deferredResult.extractedData,
          serviceStartDate: "2012-01-01",
        },
      },
    };
    renderPanel(lateStart);

    fireEvent.click(screen.getByLabelText(/^Update the saved tour/));
    save();

    const problem = await screen.findByTestId("tour-choice-problem");
    expect(problem).toHaveTextContent(/start after it ends/);
    expect(problem).toHaveTextContent(/add this as a separate tour/);
    expect(problem.textContent).not.toMatch(/untick/i);
    expect(mergeAnalysisIntoVkb).not.toHaveBeenCalled();
  });
});
