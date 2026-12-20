/**
 * Re-importing a tour that is already saved (same two dates). A saved tour
 * that is missing a detail the document has gets only that detail filled in,
 * and the message says which. A value the saved tour already has is never
 * changed. A tour the veteran edited by hand is not filled silently. All
 * people and dates are invented.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { saveReviewedTour } from "../../utils/servicePeriodImport";
import {
  addImportedServicePeriod,
  addServicePeriod,
  getServiceHistory,
} from "../../utils/veteranProfile";

beforeEach(() => localStorage.clear());

const tour = {
  start: "2002-03-05",
  end: "2010-06-15",
  branch: "Army",
  characterOfService: "Honorable",
  sourceDocument: "new-copy.pdf",
};
const incoming = (over = {}) => ({
  serviceStartDate: "2002-03-05",
  serviceEndDate: "2010-06-15",
  branch: "Army",
  characterOfService: "Honorable",
  rank: "SGT",
  payGrade: "E-5",
  formType: "DD214",
  ...over,
});
const OPTIONS = { sourceDocument: "new-copy.pdf", confidence: 0.5 };
const saved = () => getServiceHistory().servicePeriods;

const saveImported = (over) =>
  addImportedServicePeriod(
    {
      serviceStartDate: "2002-03-05",
      serviceEndDate: "2010-06-15",
      formType: "DD214",
      ...over,
    },
    { sourceDocument: "older-copy.pdf", confidence: 0.9 },
  );

describe("the same dates are already saved and the document has more detail", () => {
  it("fills only the empty details and says which", () => {
    saveImported({ branch: "Army" });
    const result = saveReviewedTour(tour, incoming(), null, OPTIONS);
    expect(result.ok).toBe(true);
    expect(saved()).toHaveLength(1);
    expect(saved()[0]).toMatchObject({
      branch: "Army",
      characterOfService: "Honorable",
      rank: "SGT",
      payGrade: "E-5",
    });
    expect(saved()[0].userEdited).toBe(false);
    expect(result.notice).toMatch(/already saved/i);
    expect(result.notice).toMatch(/added from this document/i);
    expect(result.notice).toMatch(/character of service/i);
    expect(result.notice).toMatch(/rank/i);
    expect(result.changed).toBe(true);
  });

  it("never changes a value the saved tour has, and says the document differs", () => {
    saveImported({ branch: "Army", rank: "CPL", mos: "11B" });
    const result = saveReviewedTour(
      tour,
      incoming({ rank: "SGT", mos: "11B" }),
      null,
      OPTIONS,
    );
    expect(saved()[0].rank).toBe("CPL");
    expect(saved()[0].characterOfService).toBe("Honorable");
    expect(result.notice).toMatch(/rank/i);
    expect(result.notice).toMatch(/CPL/);
    expect(result.notice).toMatch(/SGT/);
    expect(result.notice).toMatch(/kept/i);
  });

  it("changes nothing and says so when everything matches", () => {
    saveImported({
      branch: "Army",
      characterOfService: "Honorable",
      rank: "SGT",
      payGrade: "E-5",
    });
    const result = saveReviewedTour(tour, incoming(), null, OPTIONS);
    expect(result.notice).toMatch(/already saved, so it was not added again/i);
    expect(result.notice).not.toMatch(/added from this document/i);
    expect(result.changed).toBe(false);
  });

  it("does not fill a tour the veteran edited by hand, and says what it lacks", () => {
    const id = addServicePeriod({
      serviceStartDate: "2002-03-05",
      serviceEndDate: "2010-06-15",
      branch: "Army",
    });
    const before = JSON.stringify(saved().find((p) => p.id === id));
    const result = saveReviewedTour(tour, incoming(), null, OPTIONS);
    expect(JSON.stringify(saved().find((p) => p.id === id))).toBe(before);
    expect(saved()).toHaveLength(1);
    expect(result.ok).toBe(true);
    expect(result.changed).toBe(false);
    expect(result.notice).toMatch(/you edited/i);
    expect(result.notice).toMatch(/character of service/i);
    expect(result.notice).toMatch(/rank/i);
    expect(result.notice).toMatch(/nothing was changed/i);
  });
});
