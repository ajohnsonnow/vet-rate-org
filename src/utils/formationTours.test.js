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
