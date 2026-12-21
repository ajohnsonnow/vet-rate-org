/**
 * What a document read by Muster Call or the C-File Analyzer may do with the
 * service periods (tours) already saved. All people and dates are invented.
 */
import { describe, it, expect, beforeEach } from "vitest";
import {
  documentTourItems,
  planFormationTour,
  saveFormationTours,
} from "./formationTours";
import {
  addImportedServicePeriod,
  getServicePeriods,
  setServiceEntryDate,
  recordServicePeriodSupport,
  upsertServicePeriod,
} from "./veteranProfile";

const record = (over = {}) => ({
  classification: { confidence: 90 },
  extractedData: {
    type: "service_record",
    formType: "DD214",
    branch: "Army",
    serviceStartDate: "2004-04-12",
    serviceEndDate: "2008-04-11",
    ...over,
  },
});

const saveTour = (over = {}, sourceDocument = "first.pdf") =>
  addImportedServicePeriod(
    {
      serviceStartDate: "2004-04-12",
      serviceEndDate: "2008-04-11",
      branch: "Army",
      formType: "DD214",
      ...over,
    },
    { sourceDocument, confidence: 0.9 },
  );

const saveOldTour = () =>
  saveTour(
    { serviceStartDate: "2010-01-01", serviceEndDate: "2012-06-01" },
    "old.pdf",
  );

const planOf = (result, fileName = "second.pdf") => {
  const [item] = documentTourItems(fileName, result).slice(-1);
  return planFormationTour(item, getServicePeriods());
};

beforeEach(() => {
  localStorage.clear();
});

describe("planFormationTour", () => {
  it("adds a tour nothing saved resembles", () => {
    saveTour({ serviceStartDate: "1990-01-01", serviceEndDate: "1992-01-01" });
    expect(planOf(record()).kind).toBe("add");
  });

  it("skips a tour that is already saved as it is", () => {
    saveTour();
    expect(planOf(record()).kind).toBe("skip");
  });

  it("asks about a saved tour that starts the same day but ends differently", () => {
    saveTour({ serviceEndDate: "2007-01-01" });
    const plan = planOf(record());
    expect(plan.kind).toBe("ask");
    expect(plan.candidates).toHaveLength(1);
  });

  it("asks about a saved tour the save would merge into even though the review's own comparison sees no resemblance", () => {
    saveTour({
      serviceStartDate: "2004-04-14",
      serviceEndDate: "2008-04-13",
      branch: "",
    });
    const plan = planFormationTour(
      documentTourItems("second.pdf", record({ branch: "" })).slice(-1)[0],
      getServicePeriods(),
    );
    expect(plan.kind).toBe("ask");
    expect(plan.candidates[0].serviceStartDate).toBe("2004-04-14");
  });

  it("does not ask again about a tour whose start the veteran already corrected", () => {
    const id = saveTour({}, "second.pdf");
    expect(
      setServiceEntryDate({
        date: "2004-04-15",
        via: "my_packet",
        periodId: id,
      }).ok,
    ).toBe(true);

    expect(planOf(record()).kind).toBe("skip");
  });

  it("offers the saved tour the save would merge into when the same file already filed other tours", () => {
    saveTour(
      { serviceStartDate: "1990-01-01", serviceEndDate: "1992-01-01" },
      "second.pdf",
    );
    saveTour({
      serviceStartDate: "2004-04-14",
      serviceEndDate: "2008-04-13",
      branch: "",
    });
    const plan = planFormationTour(
      documentTourItems("second.pdf", record({ branch: "" })).slice(-1)[0],
      getServicePeriods(),
    );
    expect(plan.kind).toBe("ask");
    expect(plan.candidates.map((p) => p.serviceStartDate)).toContain(
      "2004-04-14",
    );
  });
});

describe("saveFormationTours", () => {
  it("leaves a matching saved tour alone and reports it unresolved without a choice", () => {
    const id = saveTour({ serviceEndDate: "2007-01-01" });
    const done = saveFormationTours(documentTourItems("second.pdf", record()));

    expect(done.unresolved).toEqual(["primary"]);
    expect(getServicePeriods()).toHaveLength(1);
    expect(getServicePeriods()[0]).toMatchObject({
      id,
      serviceEndDate: "2007-01-01",
    });
  });

  it("reads nothing from a document that is not a service record", () => {
    expect(
      documentTourItems("letter.pdf", {
        extractedData: { type: "rating_decision" },
      }),
    ).toEqual([]);
  });
});

describe("saveFormationTours never moves a saved tour the veteran was not asked about", () => {
  const savedWindow = (over) =>
    addImportedServicePeriod(
      {
        serviceStartDate: "2003-05-25",
        serviceEndDate: "2003-08-01",
        branch: "Army",
        formType: "NGB22",
        periodScope: "window",
        ...over,
      },
      { sourceDocument: "ngb.pdf", confidence: 90 },
    );

  it("asks instead of moving a different saved tour when the save would land on one", () => {
    upsertServicePeriod(
      {
        serviceStartDate: "2003-06-01",
        serviceEndDate: "2003-08-01",
        branch: "Army",
        formType: "Code Sheet",
      },
      {
        sourceDocument: "codes.pdf",
        confidence: 100,
        authoritativeDates: true,
      },
    );
    const windowId = savedWindow();
    const [item] = documentTourItems("ngb.pdf", {
      classification: { confidence: 90 },
      extractedData: {
        type: "service_record",
        formType: "NGB22",
        branch: "Army",
        additionalPeriods: [
          {
            serviceStartDate: "2003-06-01",
            serviceEndDate: "2003-08-01",
            component: "Active Duty",
          },
        ],
      },
    });
    const before = getServicePeriods();
    const done = saveFormationTours([item]);
    const after = getServicePeriods();

    expect(
      planFormationTour(item, before)
        .candidates.map((p) => p.serviceStartDate)
        .sort(),
    ).toEqual(["2003-05-25", "2003-06-01"]);
    expect(done.unresolved).toEqual(["window:0"]);
    expect(after.find((p) => p.id === windowId).serviceStartDate).toBe(
      "2003-05-25",
    );
    expect(after).toHaveLength(before.length);
  });
});

describe("saveFormationTours and a saved tour that is read again", () => {
  it("adds no second tour when a document is read again after the veteran corrected its start", () => {
    const id = saveTour({}, "second.pdf");
    setServiceEntryDate({
      date: "2004-04-15",
      via: "my_packet",
      periodId: id,
    });

    saveFormationTours(documentTourItems("second.pdf", record()).slice(-1));

    expect(getServicePeriods()).toHaveLength(1);
    expect(getServicePeriods()[0].serviceStartDate).toBe("2004-04-15");
  });

  it("fills a detail the identical saved tour lacks, keeps the ones it has, and lists the document as support", () => {
    const id = upsertServicePeriod(
      {
        serviceStartDate: "2004-04-12",
        serviceEndDate: "2008-04-11",
        branch: "Army",
        formType: "DD214",
        mos: "11B",
      },
      { sourceDocument: "first.pdf", confidence: 90 },
    );
    const items = documentTourItems(
      "second.pdf",
      record({ mos: "13B", rank: "Sergeant" }),
    );
    const done = saveFormationTours(items.slice(-1));

    const tour = getServicePeriods().find((p) => p.id === id);
    expect(tour).toMatchObject({ mos: "11B", rank: "Sergeant" });
    expect(tour.sources.map((s) => s.sourceDocument)).toEqual([
      "first.pdf",
      "second.pdf",
    ]);
    expect(done.notices.join(" ")).toMatch(/13B/);
  });
  it("does not overwrite a saved detail of an identical tour read again", () => {
    const id = upsertServicePeriod(
      {
        serviceStartDate: "2004-04-12",
        serviceEndDate: "2008-04-11",
        branch: "Army",
        formType: "DD214",
        mos: "11B",
      },
      { sourceDocument: "dd214.pdf", confidence: 50 },
    );
    const items = documentTourItems("dd214.pdf", record({ mos: "13B" }));
    saveFormationTours(items.slice(-1));

    expect(getServicePeriods().find((p) => p.id === id).mos).toBe("11B");
  });

  it("does not change a saved tour when the document read carries no date", () => {
    const id = upsertServicePeriod(
      {
        serviceStartDate: "2004-04-12",
        serviceEndDate: "2008-04-11",
        branch: "Army",
        formType: "DD214",
        characterOfService: "Honorable",
      },
      { sourceDocument: "dd214.pdf", confidence: 50 },
    );
    const items = documentTourItems(
      "dd214.pdf",
      record({
        serviceStartDate: undefined,
        serviceEndDate: undefined,
        branch: "Navy",
        characterOfService: "General",
      }),
    );
    saveFormationTours(items.slice(-1));

    expect(getServicePeriods().find((p) => p.id === id)).toMatchObject({
      branch: "Army",
      characterOfService: "Honorable",
    });
  });
});

describe("an identical tour read again leaves how the saved tour was dated alone", () => {
  const savedCalculatedTour = () =>
    upsertServicePeriod(
      {
        serviceStartDate: "2004-04-12",
        serviceEndDate: "2008-04-11",
        serviceStartDateDerived: true,
        branch: "Army",
        formType: "DD214",
      },
      { sourceDocument: "first.pdf", confidence: 50 },
    );
  const readAgain = () =>
    saveFormationTours(
      documentTourItems(
        "second.pdf",
        record({ serviceStartDateDerived: true }),
      ).slice(-1),
    );
  const tourOf = (id) => getServicePeriods().find((p) => p.id === id);

  it("keeps a calculated start calculated", () => {
    const id = savedCalculatedTour();
    readAgain();
    expect(tourOf(id)).toMatchObject({
      serviceStartDateSource: "calculated",
      serviceStartDateDerived: true,
    });
  });

  it("records no conflict and changes no correction on a start the veteran corrected", () => {
    const id = savedCalculatedTour();
    setServiceEntryDate({
      date: "2004-04-15",
      via: "my_packet",
      periodId: id,
    });
    const before = tourOf(id);
    readAgain();
    const after = tourOf(id);
    expect(after.serviceStartDate).toBe("2004-04-15");
    expect(after.fieldConflicts ?? []).toEqual(before.fieldConflicts ?? []);
    expect(after.startDateCorrection).toEqual(before.startDateCorrection);
  });

  it("does not raise the confidence of a saved tour", () => {
    const id = savedCalculatedTour();
    readAgain();
    expect(tourOf(id).confidence).toBe(50);
  });
});

describe("a training stretch that takes over a saved tour says so", () => {
  const windowItem = () =>
    documentTourItems("ngb.pdf", {
      classification: { confidence: 90 },
      extractedData: {
        type: "service_record",
        formType: "NGB22",
        branch: "Army",
        additionalPeriods: [
          {
            serviceStartDate: "2003-06-01",
            serviceEndDate: "2003-08-01",
            component: "Active Duty",
          },
        ],
      },
    })[0];
  const savedCodeSheetRow = (end = "2003-08-01") =>
    addImportedServicePeriod(
      {
        serviceStartDate: "2003-06-01",
        serviceEndDate: end,
        branch: "Army",
        formType: "Code Sheet",
      },
      { sourceDocument: "codes.pdf", confidence: 1 },
    );

  it("when an identical saved tour becomes a window", () => {
    const id = savedCodeSheetRow();
    const done = saveFormationTours([windowItem()]);
    expect(getServicePeriods().find((p) => p.id === id).periodScope).toBe(
      "window",
    );
    expect(done.notices.join(" ")).toMatch(/training or activation/);
  });

  it("when the veteran updates a saved tour with a window", () => {
    const id = savedCodeSheetRow("2003-08-04");
    const done = saveFormationTours([windowItem()], {
      tourChoices: { "window:0": { action: "update", periodId: id } },
    });
    expect(getServicePeriods().find((p) => p.id === id).periodScope).toBe(
      "window",
    );
    expect(done.notices.join(" ")).toMatch(/training or activation/);
  });
});

describe("an NGB-22 whose training window has the dates of its own enlistment", () => {
  const ngbItems = () =>
    documentTourItems("ngb.pdf", {
      classification: { confidence: 90 },
      extractedData: {
        type: "service_record",
        formType: "NGB22",
        branch: "Army",
        serviceStartDate: "2010-01-01",
        serviceEndDate: "2016-01-01",
        additionalPeriods: [
          {
            serviceStartDate: "2010-01-01",
            serviceEndDate: "2016-01-01",
            component: "Active Duty",
          },
        ],
      },
    });

  it("adds a window row and an enlistment row when the veteran chooses to add both", () => {
    saveOldTour();

    const done = saveFormationTours(ngbItems(), {
      tourChoices: {
        "window:0": { action: "add" },
        primary: { action: "add" },
      },
    });

    expect(done.unresolved).toEqual([]);
    const saved = getServicePeriods();
    expect(saved).toHaveLength(3);
    expect(saved.filter((p) => p.periodScope === "window")).toHaveLength(1);
    expect(
      saved.filter(
        (p) => p.serviceEndDate === "2016-01-01" && p.periodScope !== "window",
      ),
    ).toHaveLength(1);
  });

  it("still updates the saved tour the veteran chose for the enlistment when the save is tried again after the window was written", () => {
    const oldId = saveOldTour();
    const tourChoices = {
      "window:0": { action: "add" },
      primary: { action: "update", periodId: oldId },
    };

    saveFormationTours(ngbItems().slice(0, 1), { tourChoices });
    const done = saveFormationTours(ngbItems(), { tourChoices });

    expect(done.unresolved).toEqual([]);
    const saved = getServicePeriods();
    expect(saved).toHaveLength(2);
    expect(saved.find((p) => p.id === oldId).serviceEndDate).toBe("2016-01-01");
  });
});

describe("a tour of a different document that has the same file name as a saved tour's source", () => {
  const supportedByTwo = (periodData, scan = "scan.pdf") => {
    const id = addImportedServicePeriod(periodData, {
      sourceDocument: scan,
      confidence: 50,
    });
    recordServicePeriodSupport(id, periodData, {
      sourceDocument: "codesheet.pdf",
      confidence: 50,
    });
    expect(getServicePeriods().find((p) => p.id === id).sources).toHaveLength(
      2,
    );
    return id;
  };

  it("asks before a training window of it takes over a saved enlistment", () => {
    const id = supportedByTwo({
      serviceStartDate: "2015-01-01",
      serviceEndDate: "2016-01-01",
      branch: "Army",
      formType: "DD214",
    });
    const items = documentTourItems("scan.pdf", {
      classification: { confidence: 90 },
      extractedData: {
        type: "service_record",
        formType: "NGB22",
        branch: "Army",
        serviceStartDate: "2010-01-01",
        serviceEndDate: "2020-01-01",
        additionalPeriods: [
          {
            serviceStartDate: "2015-01-01",
            serviceEndDate: "2016-01-01",
            component: "Active Duty",
          },
        ],
      },
    });

    const done = saveFormationTours(items);

    expect(done.unresolved).toContain("window:0");
    expect(
      getServicePeriods().find((p) => p.id === id).periodScope ?? null,
    ).toBeNull();
  });

  it("does not overwrite the rank and character of a saved window without a choice", () => {
    const id = supportedByTwo({
      serviceStartDate: "2015-01-01",
      serviceEndDate: "2016-01-01",
      branch: "Army",
      formType: "NGB22",
      periodScope: "window",
      rank: "SGT",
      characterOfService: "General",
    });
    const items = documentTourItems(
      "scan.pdf",
      record({
        serviceStartDate: "2015-01-01",
        serviceEndDate: "2016-01-01",
        rank: "SSG",
        dischargeType: "Honorable",
        confidence: 99,
      }),
    );

    const done = saveFormationTours(items.slice(-1));

    expect(done.unresolved).toEqual(["primary"]);
    expect(getServicePeriods().find((p) => p.id === id)).toMatchObject({
      rank: "SGT",
      characterOfService: "General",
    });
  });
});

describe("a tour that is already saved when the veteran had chosen something for it", () => {
  const ngb = (windows) =>
    documentTourItems("ngb.pdf", {
      classification: { confidence: 90 },
      extractedData: {
        type: "service_record",
        formType: "NGB22",
        branch: "Army",
        ...windows.primary,
        additionalPeriods: windows.list.map((w) => ({
          serviceStartDate: w[0],
          serviceEndDate: w[1],
          component: "Active Duty",
        })),
      },
    });

  it("saved twice with an update for the window and an add for the enlistment, leaves two tours", () => {
    const oldId = saveOldTour();
    const items = ngb({
      primary: { serviceStartDate: "2010-01-01", serviceEndDate: "2016-01-01" },
      list: [["2010-01-01", "2016-01-01"]],
    });
    const tourChoices = {
      "window:0": { action: "update", periodId: oldId },
      primary: { action: "add" },
    };

    saveFormationTours(items, { tourChoices });
    saveFormationTours(items, { tourChoices });

    const saved = getServicePeriods();
    expect(saved).toHaveLength(2);
    expect(saved.find((p) => p.id === oldId).serviceEndDate).toBe("2016-01-01");
  });

  it("tried again after a save that stopped, applies the update chosen for the second of two identical windows", () => {
    const oldId = saveOldTour();
    const items = ngb({
      primary: {},
      list: [
        ["2010-01-01", "2016-01-01"],
        ["2010-01-01", "2016-01-01"],
      ],
    });
    const tourChoices = {
      "window:0": { action: "add" },
      "window:1": { action: "update", periodId: oldId },
    };

    saveFormationTours(items.slice(0, 1), { tourChoices });
    saveFormationTours(items, { tourChoices });

    const saved = getServicePeriods();
    expect(saved).toHaveLength(2);
    expect(saved.find((p) => p.id === oldId).serviceEndDate).toBe("2016-01-01");
  });
});
