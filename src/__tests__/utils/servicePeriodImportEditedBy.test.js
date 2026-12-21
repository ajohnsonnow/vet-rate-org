/**
 * Who changed a saved tour. A tour the veteran chose to update from a document
 * is protected like a hand edit, but a later re-import never calls it the
 * veteran's own hand edit; a tour the veteran really edited still is. All
 * people and dates are invented.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { saveReviewedTour } from "../../utils/servicePeriodImport";
import {
  addImportedServicePeriod,
  addServicePeriod,
  getServiceHistory,
  updateServicePeriod,
} from "../../utils/veteranProfile";

beforeEach(() => localStorage.clear());

const saved = () => getServiceHistory().servicePeriods;
const OPTIONS = { sourceDocument: "new-copy.pdf", confidence: 0.5 };
const tour = {
  start: "2002-03-05",
  end: "2010-06-15",
  branch: "Army",
  sourceDocument: "new-copy.pdf",
};
const incoming = (over = {}) => ({
  serviceStartDate: "2002-03-05",
  serviceEndDate: "2010-06-15",
  branch: "Army",
  rank: "SGT",
  formType: "DD214",
  ...over,
});

const savedFromDocument = () =>
  addImportedServicePeriod(
    {
      serviceStartDate: "2002-03-05",
      serviceEndDate: "2010-06-01",
      formType: "DD214",
      branch: "Army",
    },
    { sourceDocument: "older-copy.pdf", confidence: 0.9 },
  );

const updateFromDocument = (id) =>
  saveReviewedTour(
    { ...tour, end: "2010-06-15" },
    incoming({ rank: "" }),
    { action: "update", periodId: id },
    OPTIONS,
  );

describe("a tour changed through 'Update the saved tour'", () => {
  it("stays protected but is recorded as changed by a document", () => {
    const id = savedFromDocument();
    expect(updateFromDocument(id).ok).toBe(true);
    const [period] = saved();
    expect(period.userEdited).toBe(true);
    expect(period.editedByDocument).toBe(true);
  });

  it("is not described as the veteran's own edit when the document is read again", () => {
    const id = savedFromDocument();
    updateFromDocument(id);
    const again = saveReviewedTour(tour, incoming(), null, OPTIONS);
    expect(again.notice).not.toMatch(
      /you edited this service period yourself/i,
    );
    expect(again.notice).toMatch(
      /updated this service period from a document/i,
    );
    expect(again.notice).toMatch(/nothing was filled in/i);
    expect(saved()[0].rank).toBeFalsy();
    expect(again.changed).toBe(false);
  });
});

describe("a tour the veteran edited by hand", () => {
  it("is still described as the veteran's own edit", () => {
    addServicePeriod({
      serviceStartDate: "2002-03-05",
      serviceEndDate: "2010-06-15",
      branch: "Army",
    });
    const again = saveReviewedTour(tour, incoming(), null, OPTIONS);
    expect(again.notice).toMatch(/you edited this service period yourself/i);
    expect(saved()[0].editedByDocument).toBeUndefined();
  });

  it("stays a hand edit when a document updates it afterwards", () => {
    const id = savedFromDocument();
    updateServicePeriod(id, { component: "Army Reserve" });
    updateFromDocument(id);
    expect(saved()[0].editedByDocument).toBeUndefined();
    const again = saveReviewedTour(tour, incoming(), null, OPTIONS);
    expect(again.notice).toMatch(/you edited this service period yourself/i);
  });

  it("becomes a hand edit when the veteran edits a tour a document had updated", () => {
    const id = savedFromDocument();
    updateFromDocument(id);
    updateServicePeriod(id, { component: "Army Reserve" });
    expect(saved()[0].editedByDocument).toBeUndefined();
    const again = saveReviewedTour(tour, incoming(), null, OPTIONS);
    expect(again.notice).toMatch(/you edited this service period yourself/i);
  });
});
