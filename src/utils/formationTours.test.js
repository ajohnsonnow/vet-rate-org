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
  updateServicePeriod,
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

// Every shape that earlier review rounds found broken, run end to end. Each
// shape says the rows left, what was left unresolved at each save, and which
// saved enlistments the veteran's own choice turned into windows. No other
// saved enlistment may change scope.
const rowText = (p) => {
  const scope = p.periodScope === "window" ? "window" : "tour";
  const sources = (p.sources ?? []).map((x) => x.sourceDocument).sort();
  return `${p.serviceStartDate}..${p.serviceEndDate} ${scope} [${sources.join("+")}]`;
};
const rowsNow = () => getServicePeriods().map(rowText).sort();

const NGB_DATES = ["2010-01-01", "2016-01-01"];
const ngbItems = (fileName, { primary, windows }) =>
  documentTourItems(fileName, {
    classification: { confidence: 90 },
    extractedData: {
      type: "service_record",
      formType: "NGB22",
      branch: "Army",
      serviceStartDate: primary?.[0],
      serviceEndDate: primary?.[1],
      rank: "SSG",
      dischargeType: "Honorable",
      additionalPeriods: windows.map(([start, end]) => ({
        serviceStartDate: start,
        serviceEndDate: end,
        component: "Active Duty",
      })),
    },
  });
const sameDatesNgb = (fileName = "ngb.pdf") =>
  ngbItems(fileName, { primary: NGB_DATES, windows: [NGB_DATES] });

const seedRow = (over, sources = ["old.pdf"]) => {
  const [first, ...more] = sources;
  const data = {
    serviceStartDate: "2010-01-01",
    serviceEndDate: "2012-06-01",
    branch: "Army",
    formType: "DD214",
    ...over,
  };
  const id = addImportedServicePeriod(data, {
    sourceDocument: first,
    confidence: 50,
  });
  more.forEach((doc) =>
    recordServicePeriodSupport(id, data, {
      sourceDocument: doc,
      confidence: 50,
    }),
  );
  return id;
};

const savedTourSnapshotOf = () => getServicePeriods();
const run = (items, tourChoices = {}, savedPeriods = undefined) =>
  saveFormationTours(items, { tourChoices, savedPeriods }).unresolved;

const SEEDED_LEGACY_KEY = "vet_rate_service_history";
const seedLegacyRows = () => {
  const row = (id, start, end) => ({
    id,
    serviceStartDate: start,
    serviceEndDate: end,
    formType: "NGB22",
    sourceDocument: "ngb.pdf",
    confidence: 70,
  });
  localStorage.setItem(
    SEEDED_LEGACY_KEY,
    JSON.stringify({
      deployments: [],
      awards: [],
      dd214Data: null,
      serviceInfo: null,
      servicePeriods: [
        row("legacy-primary", "2000-03-01", "2008-03-01"),
        row("legacy-iadt", "2000-06-01", "2000-08-01"),
      ],
      unmatchedServiceRecords: [],
      dutyStations: [],
      documentPeriodCounts: {},
      schemaVersion: 4,
    }),
  );
};

const OLD_ROW = "2010-01-01..2012-06-01 tour [old.pdf]";
const NGB_WINDOW = "2010-01-01..2016-01-01 window [ngb.pdf]";
const NGB_TOUR = "2010-01-01..2016-01-01 tour [ngb.pdf]";
const ADD_ADD = { "window:0": { action: "add" }, primary: { action: "add" } };

// A different NGB-22 and an earlier tour whose source has the same file name.
function scanNameShapes() {
  const ngbScan = () =>
    ngbItems("scan.pdf", {
      primary: ["2010-01-01", "2020-01-01"],
      windows: [["2015-01-01", "2016-01-01"]],
    });
  const enlistment = {
    serviceStartDate: "2015-01-01",
    serviceEndDate: "2016-01-01",
  };
  const window = {
    ...enlistment,
    formType: "NGB22",
    periodScope: "window",
    rank: "SGT",
    characterOfService: "General",
  };
  const ddItems = () =>
    documentTourItems(
      "scan.pdf",
      record({
        formType: "DD214",
        serviceStartDate: "2015-01-01",
        serviceEndDate: "2016-01-01",
        rank: "SSG",
        dischargeType: "Honorable",
      }),
    ).slice(-1);
  return [
    {
      name: "C1: a window of a document with the same name as a one-source enlistment's",
      steps: ({ mark }) => {
        seedRow(enlistment, ["scan.pdf"]);
        mark();
        return [run(ngbScan())];
      },
      rows: [
        "2015-01-01..2016-01-01 tour [scan.pdf]",
        "2015-01-01..2016-01-01 window [scan.pdf]",
      ],
      unresolved: [["primary"]],
    },
    {
      name: "C1: the same with a two-source enlistment",
      steps: ({ mark }) => {
        seedRow(enlistment, ["scan.pdf", "codesheet.pdf"]);
        mark();
        return [run(ngbScan())];
      },
      rows: ["2015-01-01..2016-01-01 tour [codesheet.pdf+scan.pdf]"],
      unresolved: [["window:0", "primary"]],
    },
    {
      name: "C2: a DD-214 with the name of a one-source window's document",
      steps: ({ mark }) => {
        seedRow(window, ["scan.pdf"]);
        mark();
        return [run(ddItems())];
      },
      rows: [
        "2015-01-01..2016-01-01 window [scan.pdf]",
        "2015-01-01..2016-01-01 tour [scan.pdf]",
      ],
      unresolved: [[]],
      details: { rank: "SGT", characterOfService: "General" },
    },
    {
      name: "C2: the same with a two-source window",
      steps: ({ mark }) => {
        seedRow(window, ["scan.pdf", "codesheet.pdf"]);
        mark();
        return [run(ddItems())];
      },
      rows: ["2015-01-01..2016-01-01 window [codesheet.pdf+scan.pdf]"],
      unresolved: [["primary"]],
      details: { rank: "SGT", characterOfService: "General" },
    },
  ];
}

const codeSheet = (start, end, doc = "codes.pdf") =>
  upsertServicePeriod(
    {
      serviceStartDate: start,
      serviceEndDate: end,
      branch: "Army",
      formType: "Code Sheet",
    },
    { sourceDocument: doc, confidence: 100, authoritativeDates: true },
  );
const SHORT_WINDOW = ["2012-01-01", "2012-06-01"];
const ngbWithShortWindow = (primary = NGB_DATES) =>
  ngbItems("ngb.pdf", { primary, windows: [SHORT_WINDOW] });

function savedElsewhereShapes() {
  const ddNew = () => ({
    serviceStartDate: "2010-01-01",
    serviceEndDate: "2016-01-01",
    rank: "SGT",
  });
  const reupload = ["ngb.pdf", "ngb (1).pdf", "ngb.pdf"];
  const allSame = (names) => names.map((name) => run(sameDatesNgb(name)));
  return [
    {
      name: "F-21: a DD-214 saved elsewhere before Save, add and add",
      steps: ({ mark }) => {
        seedRow({});
        const items = sameDatesNgb();
        seedRow(ddNew(), ["dd.pdf"]);
        mark();
        return [run(items, ADD_ADD, savedTourSnapshotOf())];
      },
      rows: [
        OLD_ROW,
        "2010-01-01..2016-01-01 tour [dd.pdf+ngb.pdf]",
        NGB_WINDOW,
      ],
      unresolved: [[]],
    },
    {
      name: "F-21: the same, with the veteran's update aimed at the saved tour",
      steps: ({ mark }) => {
        seedRow({});
        const items = sameDatesNgb();
        const ddId = seedRow(ddNew(), ["dd.pdf"]);
        mark();
        const choices = {
          "window:0": { action: "update", periodId: ddId },
          primary: { action: "add" },
        };
        return [run(items, choices, savedTourSnapshotOf())];
      },
      rows: [OLD_ROW, "2010-01-01..2016-01-01 tour [dd.pdf+ngb.pdf]"],
      unresolved: [[]],
    },
    {
      name: "F-22: the same NGB-22 uploaded again under its own name",
      steps: () => allSame(reupload),
      rows: [
        "2010-01-01..2016-01-01 window [ngb (1).pdf+ngb.pdf]",
        "2010-01-01..2016-01-01 tour [ngb (1).pdf+ngb.pdf]",
      ],
      unresolved: [[], [], []],
    },
    {
      name: "F-22: the same NGB-22 uploaded again under a new name",
      steps: () => allSame(reupload.slice(0, 2)),
      rows: [
        "2010-01-01..2016-01-01 window [ngb (1).pdf+ngb.pdf]",
        "2010-01-01..2016-01-01 tour [ngb (1).pdf+ngb.pdf]",
      ],
      unresolved: [[], []],
    },
  ];
}

function laterShapes() {
  return [
    {
      name: "legacy rows saved before sources and scopes were kept, read again",
      steps: ({ mark }) => {
        seedLegacyRows();
        mark();
        return [
          run(
            ngbItems("ngb.pdf", {
              primary: ["2000-03-01", "2008-03-01"],
              windows: [["2000-06-01", "2000-08-01"]],
            }),
          ),
        ];
      },
      rows: [
        "2000-03-01..2008-03-01 tour [ngb.pdf]",
        "2000-06-01..2000-08-01 window [ngb.pdf]",
      ],
      unresolved: [[]],
      relabeled: ["2000-06-01..2000-08-01 tour [ngb.pdf]"],
    },
    {
      name: "a code sheet first, then the NGB-22, then the NGB-22 again",
      steps: ({ mark }) => {
        codeSheet("2010-01-01", "2016-01-01");
        codeSheet("2012-01-01", "2012-06-01");
        mark();
        return [run(ngbWithShortWindow()), run(ngbWithShortWindow())];
      },
      rows: [
        "2010-01-01..2016-01-01 tour [codes.pdf+ngb.pdf]",
        "2012-01-01..2012-06-01 window [codes.pdf+ngb.pdf]",
      ],
      unresolved: [[], []],
      relabeled: ["2012-01-01..2012-06-01 tour [codes.pdf]"],
    },
  ];
}

function reuploadShapes() {
  return [
    {
      name: "a re-upload of an NGB-22 whose window has the primary's dates",
      steps: () => [run(sameDatesNgb()), run(sameDatesNgb())],
      rows: [NGB_WINDOW, NGB_TOUR],
      unresolved: [[], []],
    },
    {
      name: "a re-upload after the code sheet alone had saved the enlistment",
      steps: ({ mark }) => {
        codeSheet("2010-01-01", "2016-01-01");
        mark();
        return [run(sameDatesNgb()), run(sameDatesNgb())];
      },
      rows: [
        "2010-01-01..2016-01-01 tour [codes.pdf+ngb.pdf]",
        "2010-01-01..2016-01-01 window [ngb.pdf]",
      ],
      unresolved: [[], []],
    },
    {
      name: "a re-upload of a code-sheet-first NGB-22 asks nothing about its window",
      steps: ({ mark }) => {
        seedRow(
          { serviceStartDate: "2012-01-01", serviceEndDate: "2012-06-01" },
          ["codes.pdf", "ngb.pdf"],
        );
        seedRow(
          {
            serviceStartDate: "2012-01-01",
            serviceEndDate: "2012-06-01",
            formType: "NGB22",
            periodScope: "window",
          },
          ["ngb.pdf"],
        );
        mark();
        return [
          run(
            ngbItems("ngb.pdf", {
              primary: null,
              windows: [["2012-01-01", "2012-06-01"]],
            }),
          ),
        ];
      },
      rows: [
        "2012-01-01..2012-06-01 tour [codes.pdf+ngb.pdf]",
        "2012-01-01..2012-06-01 window [ngb.pdf]",
      ],
      unresolved: [[]],
    },
    {
      name: "a plain re-upload after a complete save asks nothing",
      steps: () => {
        return [run(ngbWithShortWindow()), run(ngbWithShortWindow())];
      },
      rows: [
        "2010-01-01..2016-01-01 tour [ngb.pdf]",
        "2012-01-01..2012-06-01 window [ngb.pdf]",
      ],
      unresolved: [[], []],
    },
  ];
}

// F-2: the veteran's update landed on the old tour, and an unedited
// enlistment with the same dates was saved from another document before the
// retry. Whichever of the two comes first in the saved list, no third
// enlistment is added.
function otherSavedElsewhereShapes() {
  const shape = (name, otherFirst) => ({
    name,
    steps: ({ mark }) => {
      const other = () =>
        seedRow(
          { serviceStartDate: "2010-01-01", serviceEndDate: "2016-01-01" },
          ["other.pdf"],
        );
      if (otherFirst) other();
      const oldId = seedRow({});
      mark();
      const choices = {
        "window:0": { action: "update", periodId: oldId },
        primary: { action: "add" },
      };
      const first = run(sameDatesNgb().slice(0, 1), choices);
      if (!otherFirst) other();
      return [first, run(sameDatesNgb(), choices)];
    },
    rows: [
      "2010-01-01..2016-01-01 tour [old.pdf]",
      "2010-01-01..2016-01-01 tour [ngb.pdf+other.pdf]",
    ],
    unresolved: [[], []],
  });
  return [
    shape(
      "F-31 elsewhere: an unedited identical tour saved after the old one",
      false,
    ),
    shape("F-31 elsewhere: the same, saved before the old one", true),
  ];
}

const TWO_WINDOWS = () =>
  ngbItems("ngb.pdf", { primary: NGB_DATES, windows: [NGB_DATES, NGB_DATES] });

function twoWindowsShapes() {
  const choicesFor = (oldId) => ({
    "window:0": { action: "update", periodId: oldId },
    "window:1": { action: "add" },
    primary: { action: "add" },
  });
  const rows = ["2010-01-01..2016-01-01 tour [old.pdf]", NGB_TOUR, NGB_WINDOW];
  return [
    {
      name: "F-8: two identical windows and the primary, save stopped after the windows",
      steps: ({ mark }) => {
        const oldId = seedRow({});
        mark();
        const items = TWO_WINDOWS();
        return [
          run(items.slice(0, 2), choicesFor(oldId)),
          run(items, choicesFor(oldId)),
        ];
      },
      rows,
      unresolved: [[], []],
    },
    {
      name: "F-8 control: the same choices, saved once",
      steps: ({ mark }) => {
        const oldId = seedRow({});
        mark();
        return [run(TWO_WINDOWS(), choicesFor(oldId))];
      },
      rows,
      unresolved: [[]],
    },
  ];
}

function handEditedShapes() {
  const choices = (oldId) => ({
    "window:0": { action: "update", periodId: oldId },
    primary: { action: "add" },
  });
  return [
    {
      name: "F-9: a hand edit made the saved tour identical before the save was tried, the recorded add is not owed",
      steps: ({ mark }) => {
        const oldId = seedRow({});
        mark();
        const picked = choices(oldId);
        const first = run([], picked);
        updateServicePeriod(oldId, { serviceEndDate: "2016-01-01" });
        return [first, run(sameDatesNgb(), picked)];
      },
      rows: ["2010-01-01..2016-01-01 tour [old.pdf]"],
      unresolved: [[], []],
    },
    {
      name: "F-9: an update from another document landed on the identical tour, so this document's recorded add is not owed",
      steps: ({ mark }) => {
        const oldId = seedRow({});
        mark();
        const first = run(sameDatesNgb("other.pdf").slice(0, 1), {
          "window:0": { action: "update", periodId: oldId },
        });
        return [first, run(sameDatesNgb(), choices(oldId))];
      },
      rows: ["2010-01-01..2016-01-01 tour [old.pdf]"],
      unresolved: [[], []],
    },
    {
      name: "F-10: an unedited identical tour of the other scope takes no support from an edited one",
      steps: ({ mark }) => {
        seedRow(
          {
            serviceStartDate: "2010-01-01",
            serviceEndDate: "2016-01-01",
            periodScope: "window",
            formType: "NGB22",
          },
          ["win.pdf"],
        );
        const handId = seedRow({
          serviceStartDate: "2010-01-01",
          serviceEndDate: "2016-01-01",
        });
        updateServicePeriod(handId, { component: "Army Reserve" });
        mark();
        const items = ngbItems("ngb.pdf", { primary: NGB_DATES, windows: [] });
        return [run(items)];
      },
      rows: [
        "2010-01-01..2016-01-01 tour [old.pdf]",
        "2010-01-01..2016-01-01 window [win.pdf]",
      ],
      unresolved: [[]],
    },
    {
      name: "F-9: a tour that was identical and hand edited, with a choice left from another save, is not given an add",
      steps: ({ mark }) => {
        const oldId = seedRow({
          serviceStartDate: "2010-01-01",
          serviceEndDate: "2016-01-01",
        });
        updateServicePeriod(oldId, { component: "Army Reserve" });
        mark();
        const items = ngbItems("ngb.pdf", { primary: NGB_DATES, windows: [] });
        return [run(items, choices(oldId))];
      },
      rows: ["2010-01-01..2016-01-01 tour [old.pdf]"],
      unresolved: [[]],
    },
  ];
}

const SHAPES = [
  {
    name: "F-13: add both beside a saved tour",
    steps: ({ mark }) => {
      seedRow({});
      mark();
      return [run(sameDatesNgb(), ADD_ADD)];
    },
    rows: [OLD_ROW, NGB_WINDOW, NGB_TOUR],
    unresolved: [[]],
  },
  {
    name: "F-16: update for the enlistment, window added, save stopped after the window",
    steps: ({ mark }) => {
      const oldId = seedRow({});
      mark();
      const choices = {
        "window:0": { action: "add" },
        primary: { action: "update", periodId: oldId },
      };
      return [
        run(sameDatesNgb().slice(0, 1), choices),
        run(sameDatesNgb(), choices),
      ];
    },
    rows: ["2010-01-01..2016-01-01 tour [old.pdf]", NGB_WINDOW],
    unresolved: [[], []],
  },
  {
    name: "F-16 control: the same choices, saved once",
    steps: ({ mark }) => {
      const oldId = seedRow({});
      mark();
      return [
        run(sameDatesNgb(), {
          "window:0": { action: "add" },
          primary: { action: "update", periodId: oldId },
        }),
      ];
    },
    rows: ["2010-01-01..2016-01-01 tour [old.pdf]", NGB_WINDOW],
    unresolved: [[]],
  },
  {
    name: "F-20: update for the window, add for the enlistment, saved twice",
    steps: ({ mark }) => {
      const oldId = seedRow({});
      mark();
      const choices = {
        "window:0": { action: "update", periodId: oldId },
        primary: { action: "add" },
      };
      return [run(sameDatesNgb(), choices), run(sameDatesNgb(), choices)];
    },
    rows: ["2010-01-01..2016-01-01 tour [old.pdf]", NGB_TOUR],
    unresolved: [[], []],
  },
  {
    name: "F-31: update for the window, add for the enlistment, save stopped after the window",
    steps: ({ mark }) => {
      const oldId = seedRow({});
      mark();
      const choices = {
        "window:0": { action: "update", periodId: oldId },
        primary: { action: "add" },
      };
      return [
        run(sameDatesNgb().slice(0, 1), choices),
        run(sameDatesNgb(), choices),
      ];
    },
    rows: ["2010-01-01..2016-01-01 tour [old.pdf]", NGB_TOUR],
    unresolved: [[], []],
  },
  {
    name: "F-31: the same, tried a third time",
    steps: ({ mark }) => {
      const oldId = seedRow({});
      mark();
      const choices = {
        "window:0": { action: "update", periodId: oldId },
        primary: { action: "add" },
      };
      return [
        run(sameDatesNgb().slice(0, 1), choices),
        run(sameDatesNgb(), choices),
        run(sameDatesNgb(), choices),
      ];
    },
    rows: ["2010-01-01..2016-01-01 tour [old.pdf]", NGB_TOUR],
    unresolved: [[], [], []],
  },
  {
    name: "F-31 control: an identical tour with no update aimed at it never gets an add beside it",
    steps: ({ mark }) => {
      seedRow({});
      const items = sameDatesNgb();
      seedRow(
        { serviceStartDate: "2010-01-01", serviceEndDate: "2016-01-01" },
        ["hand.pdf"],
      );
      const handId = getServicePeriods().find(
        (p) => p.serviceEndDate === "2016-01-01",
      ).id;
      updateServicePeriod(handId, { component: "Army Reserve" });
      mark();
      return [
        run(items, { primary: { action: "add" } }, savedTourSnapshotOf()),
      ];
    },
    rows: [OLD_ROW, "2010-01-01..2016-01-01 tour [hand.pdf]", NGB_WINDOW],
    unresolved: [[]],
  },
  {
    name: "F-31 no choice: the retry adds nothing for an enlistment with no recorded choice",
    steps: ({ mark }) => {
      const oldId = seedRow({});
      mark();
      const choices = { "window:0": { action: "update", periodId: oldId } };
      return [
        run(sameDatesNgb().slice(0, 1), choices),
        run(sameDatesNgb(), choices),
      ];
    },
    rows: ["2010-01-01..2016-01-01 tour [old.pdf]"],
    unresolved: [[], []],
  },
  {
    name: "F-31 control: an update named for an identical tour that nothing landed on adds nothing",
    steps: ({ mark }) => {
      const ddId = seedRow(
        { serviceStartDate: "2010-01-01", serviceEndDate: "2016-01-01" },
        ["dd.pdf"],
      );
      mark();
      const items = ngbItems("ngb.pdf", { primary: NGB_DATES, windows: [] });
      const choices = {
        "window:0": { action: "update", periodId: ddId },
        primary: { action: "add" },
      };
      return [run(items, choices)];
    },
    rows: ["2010-01-01..2016-01-01 tour [dd.pdf+ngb.pdf]"],
    unresolved: [[]],
  },
  {
    name: "F-31 control: a tour the veteran corrected the start of, matched through its printed date, gets no add beside it",
    steps: ({ mark }) => {
      const id = seedRow({
        serviceStartDate: "2010-01-01",
        serviceEndDate: "2016-01-01",
      });
      setServiceEntryDate({
        date: "2010-03-01",
        via: "my_packet",
        periodId: id,
      });
      mark();
      const items = ngbItems("ngb.pdf", { primary: NGB_DATES, windows: [] });
      const choices = {
        "window:0": { action: "update", periodId: id },
        primary: { action: "add" },
      };
      return [run(items, choices)];
    },
    rows: ["2010-03-01..2016-01-01 tour [ngb.pdf+old.pdf]"],
    unresolved: [[]],
  },
  ...otherSavedElsewhereShapes(),
  ...twoWindowsShapes(),
  ...handEditedShapes(),
  {
    name: "two identical windows, save stopped after the first",
    steps: ({ mark }) => {
      const oldId = seedRow({});
      mark();
      const items = ngbItems("ngb.pdf", {
        primary: null,
        windows: [NGB_DATES, NGB_DATES],
      });
      const choices = {
        "window:0": { action: "add" },
        "window:1": { action: "update", periodId: oldId },
      };
      return [run(items.slice(0, 1), choices), run(items, choices)];
    },
    rows: ["2010-01-01..2016-01-01 window [old.pdf]", NGB_WINDOW],
    unresolved: [[], []],
    relabeled: [OLD_ROW],
  },
  {
    name: "F-26: saved again after the veteran edited the tour the update had landed on",
    steps: ({ mark }) => {
      const oldId = seedRow({});
      mark();
      const choices = {
        "window:0": { action: "update", periodId: oldId },
        primary: { action: "add" },
      };
      const first = run(sameDatesNgb().slice(0, 1), choices);
      updateServicePeriod(oldId, { component: "Army Reserve" });
      return [first, run(sameDatesNgb(), choices)];
    },
    rows: ["2010-01-01..2016-01-01 tour [old.pdf]", NGB_TOUR],
    unresolved: [[], []],
    details: { component: "Army Reserve" },
  },
  ...scanNameShapes(),
  ...savedElsewhereShapes(),
  ...laterShapes(),
  ...reuploadShapes(),
];

describe("matrix: every shape earlier review rounds found broken", () => {
  it.each(SHAPES)("$name", (shape) => {
    let before = new Map();
    const mark = () => {
      before = new Map(
        getServicePeriods()
          .filter((p) => p.periodScope !== "window")
          .map((p) => [p.id, rowText(p)]),
      );
    };

    const unresolved = shape.steps({ mark });

    expect(rowsNow()).toEqual([...shape.rows].sort());
    expect(unresolved).toEqual(shape.unresolved);
    Object.entries(shape.details ?? {}).forEach(([key, value]) =>
      expect(getServicePeriods().map((p) => p[key])).toContain(value),
    );
    const relabeled = getServicePeriods()
      .filter((p) => p.periodScope === "window" && before.has(p.id))
      .map((p) => before.get(p.id));
    expect(relabeled.sort()).toEqual([...(shape.relabeled ?? [])].sort());
  });
});

describe("saving again after an update has landed", () => {
  it("saving again keeps a detail the veteran edited after the update landed", () => {
    const oldId = seedRow({});
    const choices = {
      "window:0": { action: "update", periodId: oldId },
      primary: { action: "add" },
    };
    run(sameDatesNgb().slice(0, 1), choices);
    updateServicePeriod(oldId, { component: "Army Reserve" });

    run(sameDatesNgb(), choices);

    expect(getServicePeriods().find((p) => p.id === oldId).component).toBe(
      "Army Reserve",
    );
  });

  it("a recorded update aimed at an enlistment with the window's own dates leaves it an enlistment", () => {
    const ddId = seedRow(
      {
        serviceStartDate: "2012-01-01",
        serviceEndDate: "2012-06-01",
        rank: "SGT",
      },
      ["dd.pdf"],
    );
    const items = ngbWithShortWindow();

    saveFormationTours(items, {
      tourChoices: {
        "window:0": { action: "update", periodId: ddId },
        primary: { action: "add" },
      },
    });

    const dd = getServicePeriods().find((p) => p.id === ddId);
    expect(dd.periodScope).not.toBe("window");
    expect(dd.userEdited).toBeFalsy();
    expect(dd.rank).toBe("SGT");
    expect(dd.sources.map((x) => x.sourceDocument).sort()).toEqual([
      "dd.pdf",
      "ngb.pdf",
    ]);
  });

  it("a recorded update aimed at the tour a window matches only adds its source, and says what differs truthfully", () => {
    const ddId = seedRow({ serviceEndDate: "2016-01-01", rank: "SGT" }, [
      "dd.pdf",
    ]);
    const items = ngbItems("ngb.pdf", {
      primary: NGB_DATES,
      windows: [["2010-01-01", "2016-01-01"]],
    });

    const done = saveFormationTours(items, {
      tourChoices: {
        "window:0": { action: "update", periodId: ddId },
        primary: { action: "add" },
      },
    });

    const dd = getServicePeriods().find((p) => p.id === ddId);
    expect(dd.rank).toBe("SGT");
    expect(dd.userEdited).toBeFalsy();
    expect(dd.periodScope).not.toBe("window");
    expect(dd.sources.map((x) => x.sourceDocument).sort()).toEqual([
      "dd.pdf",
      "ngb.pdf",
    ]);
    expect(done.notices).toHaveLength(2);
    done.notices.forEach((notice) =>
      expect(notice).toMatch(
        /differs from the saved service period on rank \(saved: SGT, document: SSG\)\. The saved values were kept\./,
      ),
    );
  });
});
