/**
 * A document read by Muster Call or the C-File Analyzer may add a tour or
 * leave a saved one alone. It changes a saved tour only when the veteran chose
 * "update" for that tour, and a document that is only being read writes no
 * tour at all. All people and dates are invented.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createFakeIndexedDB } from "../__tests__/helpers/fakeIndexedDB";

globalThis.DOMMatrix ??= class DOMMatrix {};
globalThis.Path2D ??= class Path2D {};
globalThis.ImageData ??= class ImageData {};

vi.stubGlobal("indexedDB", createFakeIndexedDB().indexedDB);

vi.mock("./documentAnalyzer", async (importOriginal) => ({
  ...(await importOriginal()),
  analyzeDocument: vi.fn(),
}));

const { analyzeDocument } = await import("./documentAnalyzer");
const {
  persistFormationDocument,
  processFormationDocument,
  retryFormationDocumentPersist,
} = await import("./musterCallProcessor");
const {
  addImportedServicePeriod,
  addServicePeriod,
  getServicePeriods,
  updateServicePeriod,
} = await import("./veteranProfile");

const FILE = { name: "army-dd214.pdf", size: 2048 };

const documentResult = (over = {}) => ({
  filename: FILE.name,
  size: FILE.size,
  text: "",
  pageCount: 1,
  classification: { type: "service_record", confidence: 90 },
  extractedData: {
    type: "service_record",
    formType: "DD214",
    branch: "Army",
    serviceStartDate: "2004-04-12",
    serviceEndDate: "2008-04-11",
    dischargeType: "Honorable",
    ...over,
  },
});

// A tour the veteran typed in and corrected by hand.
const saveHandEditedTour = () => {
  const id = addServicePeriod({
    serviceStartDate: "2004-04-12",
    serviceEndDate: "2007-01-01",
    branch: "Army",
    characterOfService: "Honorable",
  });
  updateServicePeriod(id, { serviceEndDate: "2007-01-02" });
  return id;
};

const saved = (id) => getServicePeriods().find((p) => p.id === id);

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("persistFormationDocument and a saved tour that starts the same day", () => {
  it("changes nothing, and adds nothing, until the veteran has chosen", async () => {
    const id = saveHandEditedTour();

    await persistFormationDocument(FILE, documentResult());

    expect(getServicePeriods()).toHaveLength(1);
    expect(saved(id)).toMatchObject({
      serviceStartDate: "2004-04-12",
      serviceEndDate: "2007-01-02",
      userEdited: true,
    });
  });

  it("updates the saved tour the veteran chose, and only that one", async () => {
    const id = saveHandEditedTour();
    const other = addImportedServicePeriod(
      {
        serviceStartDate: "2012-01-01",
        serviceEndDate: "2014-01-01",
        branch: "Navy",
      },
      { sourceDocument: "navy.pdf", confidence: 0.9 },
    );

    await persistFormationDocument(FILE, documentResult(), {
      tourChoices: { primary: { action: "update", periodId: id } },
    });

    expect(getServicePeriods()).toHaveLength(2);
    expect(saved(id)).toMatchObject({
      serviceStartDate: "2004-04-12",
      serviceEndDate: "2008-04-11",
    });
    expect(saved(other)).toMatchObject({
      serviceStartDate: "2012-01-01",
      serviceEndDate: "2014-01-01",
    });
  });

  it("adds a separate tour and leaves the saved one as it was when the veteran chose to add", async () => {
    const id = saveHandEditedTour();

    await persistFormationDocument(FILE, documentResult(), {
      tourChoices: { primary: { action: "add" } },
    });

    expect(getServicePeriods()).toHaveLength(2);
    expect(saved(id)).toMatchObject({
      serviceStartDate: "2004-04-12",
      serviceEndDate: "2007-01-02",
    });
    expect(
      getServicePeriods().some(
        (p) => p.id !== id && p.serviceEndDate === "2008-04-11",
      ),
    ).toBe(true);
  });

  it("adds nothing when the same tour is already saved", async () => {
    const id = addServicePeriod({
      serviceStartDate: "2004-04-12",
      serviceEndDate: "2008-04-11",
      branch: "Army",
    });

    await persistFormationDocument(FILE, documentResult());

    expect(getServicePeriods()).toHaveLength(1);
    expect(saved(id)).toMatchObject({ serviceEndDate: "2008-04-11" });
  });

  it("does not take a choice made for one tour as the choice for another", async () => {
    const id = saveHandEditedTour();

    await persistFormationDocument(FILE, documentResult(), {
      tourChoices: { "window:0": { action: "update", periodId: id } },
    });

    expect(getServicePeriods()).toHaveLength(1);
    expect(saved(id).serviceEndDate).toBe("2007-01-02");
  });
});

describe("retrying a save that did not finish", () => {
  it("writes no tour: the tour waits for the veteran's review", async () => {
    await retryFormationDocumentPersist({
      ...documentResult(),
      status: "error",
      persistIncomplete: true,
    });

    expect(getServicePeriods()).toHaveLength(0);
  });
});

describe("reading a document in Muster Call", () => {
  it("writes no tour while the veteran has not seen it, and does write the document's own record", async () => {
    const text = [
      "CERTIFICATE OF RELEASE OR DISCHARGE FROM ACTIVE DUTY",
      "1. NAME (LAST, FIRST, MIDDLE): TESTWRIGHT, MARLOW ARTHUR",
      "2. DEPARTMENT, COMPONENT AND BRANCH: ARMY/ACTIVE",
      "12a. DATE ENTERED ACTIVE DUTY THIS PERIOD: 20040412",
      "12b. SEPARATION DATE THIS PERIOD: 20080411",
      "24. CHARACTER OF SERVICE: HONORABLE",
    ].join("\n");
    analyzeDocument.mockResolvedValue({
      text,
      pageCount: 1,
      method: "text",
      ocrUsed: false,
      confidence: 90,
    });

    const result = await processFormationDocument(
      new File([text], "army-dd214.pdf", { type: "application/pdf" }),
      () => {},
      { returnIncompleteSave: true },
    );

    expect(result.extractedData?.type).toBe("service_record");
    expect(result.extractedData.serviceStartDate).toBeTruthy();
    expect(getServicePeriods()).toHaveLength(0);
  });
});
