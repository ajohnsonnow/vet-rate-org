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

const fakeDb = createFakeIndexedDB();
vi.stubGlobal("indexedDB", fakeDb.indexedDB);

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
  fakeDb.control.stallWrites = false;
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

describe("saving a tour the veteran chose to add, more than once", () => {
  const options = { tourChoices: { primary: { action: "add" } } };

  it("adds one tour when two saves with the same add choice overlap", async () => {
    saveHandEditedTour();
    await Promise.all([
      persistFormationDocument(FILE, documentResult(), options),
      persistFormationDocument(FILE, documentResult(), options),
    ]);
    expect(getServicePeriods()).toHaveLength(2);
  });

  it("adds one tour when the same save is replayed", async () => {
    saveHandEditedTour();
    await persistFormationDocument(FILE, documentResult(), options);
    await persistFormationDocument(FILE, documentResult(), options).catch(
      () => {},
    );
    expect(getServicePeriods()).toHaveLength(2);
  });
});

describe("a save that did not finish after a tour was written", () => {
  it("still tells which tours were added, on the error it throws", async () => {
    saveHandEditedTour();
    fakeDb.control.stallWrites = true;

    const failure = await persistFormationDocument(FILE, documentResult(), {
      stepTimeoutMs: 100,
      tourChoices: { primary: { action: "add" } },
    }).catch((err) => err);

    expect(failure.name).toBe("DocumentPersistIncompleteError");
    expect(getServicePeriods()).toHaveLength(2);
    expect(failure.tourNotices).toEqual([
      expect.stringMatching(/A new service period was added/),
    ]);
  }, 10_000);
});

const codeSheetResult = () => ({
  filename: "va-code-sheet.pdf",
  size: 2048,
  classification: { type: "rating_decision", confidence: 90 },
  extractedData: {
    type: "rating_decision",
    ratingSource: "code_sheet",
    servicePeriods: [
      {
        entryDate: "2004-04-14",
        separationDate: "2008-04-11",
        branch: "Army",
        characterOfDischarge: "Honorable",
      },
    ],
  },
});

describe("the VA code sheet and the dates of saved tours", () => {
  const CODE_SHEET_FILE = { name: "va-code-sheet.pdf", size: 2048 };

  const saveTourStartingTwoDaysEarlier = () =>
    addImportedServicePeriod(
      {
        serviceStartDate: "2004-04-12",
        serviceEndDate: "2008-04-11",
        branch: "Army",
      },
      { sourceDocument: "army-dd214.pdf", confidence: 0.9 },
    );

  it("moves no saved date while the document is only being read", async () => {
    const id = saveTourStartingTwoDaysEarlier();

    await persistFormationDocument(CODE_SHEET_FILE, codeSheetResult(), {
      writeServicePeriods: false,
    });

    expect(saved(id).serviceStartDate).toBe("2004-04-12");
  });

  it("settles the saved dates when the veteran saves, and says how many saved tours it changed", async () => {
    const id = saveTourStartingTwoDaysEarlier();

    const done = await persistFormationDocument(
      CODE_SHEET_FILE,
      codeSheetResult(),
    );

    expect(saved(id).serviceStartDate).toBe("2004-04-14");
    expect(done.notices).toEqual([
      "VA's code sheet updated 1 saved tour: it settled the dates VA has on record.",
    ]);
  });

  it("says it added a tour when no saved tour matches", async () => {
    const done = await persistFormationDocument(
      CODE_SHEET_FILE,
      codeSheetResult(),
    );

    expect(getServicePeriods()).toHaveLength(1);
    expect(done.notices).toEqual(["VA's code sheet added 1 tour."]);
  });

  it("says nothing when the code sheet leaves the saved tours as they are", async () => {
    await persistFormationDocument(CODE_SHEET_FILE, codeSheetResult());

    const done = await persistFormationDocument(
      CODE_SHEET_FILE,
      codeSheetResult(),
    );

    expect(getServicePeriods()).toHaveLength(1);
    expect(done.notices).toEqual([]);
  });
});

describe("the code sheet's counts when the stored tours are not clean", () => {
  const CODE_SHEET_FILE = { name: "va-code-sheet.pdf", size: 2048 };
  const rawRow = (start, end, over = {}) => ({
    serviceStartDate: start,
    serviceEndDate: end,
    formType: "DD214",
    sourceDocument: "army-dd214.pdf",
    confidence: 70,
    ...over,
  });
  const storeRows = (servicePeriods) =>
    localStorage.setItem(
      "vet_rate_service_history",
      JSON.stringify({
        deployments: [],
        awards: [],
        dd214Data: null,
        serviceInfo: null,
        servicePeriods,
        unmatchedServiceRecords: [],
        dutyStations: [],
        documentPeriodCounts: {},
        schemaVersion: 4,
      }),
    );

  it("counts one tour added when the saved tours were stored without ids", async () => {
    storeRows([
      rawRow("1990-01-01", "1994-01-01"),
      rawRow("1996-01-01", "2000-01-01"),
    ]);

    const done = await persistFormationDocument(
      CODE_SHEET_FILE,
      codeSheetResult(),
    );

    expect(getServicePeriods()).toHaveLength(3);
    expect(done.notices).toEqual(["VA's code sheet added 1 tour."]);
  });

  it("counts the saved tours that hold dates when the stored list also holds a row that is not a tour", async () => {
    storeRows([rawRow("2004-04-12", "2008-04-11", { id: "a" }), "junk"]);

    const done = await persistFormationDocument(
      CODE_SHEET_FILE,
      codeSheetResult(),
    );

    expect(done.notices).toEqual([
      "VA's code sheet updated 1 saved tour: it settled the dates VA has on record.",
    ]);
  });
});

describe("which callers write the code sheet's periods", () => {
  const CODE_SHEET_FILE = { name: "va-code-sheet.pdf", size: 2048 };

  it("writes them for a caller that was shown the tours and asks for them separately", async () => {
    await persistFormationDocument(CODE_SHEET_FILE, codeSheetResult(), {
      writeServicePeriods: false,
      writeCodeSheetPeriods: true,
    });
    expect(getServicePeriods()).toHaveLength(1);
  });

  it("does not write them for a caller that only reads the document", async () => {
    await persistFormationDocument(CODE_SHEET_FILE, codeSheetResult(), {
      writeServicePeriods: false,
    });
    expect(getServicePeriods()).toHaveLength(0);
  });
});
