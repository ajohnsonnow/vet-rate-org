/**
 * Importing a DD-214 again with a corrected date: a corrected end date
 * updates the saved period, and a different start date is reported as a new
 * period instead of passing as a silent success. Fixture values are invented.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../utils/documentAnalyzer", () => ({
  OCR_STATES: {},
  getProgressStyling: () => ({}),
  formatFileSize: (bytes) => `${bytes} bytes`,
  isFileSupported: () => true,
  getAcceptString: () => "",
}));
vi.mock("../utils/musterCallProcessor", () => ({
  processFormationDocument: vi.fn(),
  PROCESSING_STATES: { EXTRACTING: "EXTRACTING", COMPLETE: "COMPLETE" },
}));
vi.mock("../utils/smolVLMService", () => ({
  smolVLMService: {},
  isSmolVLMSupported: () => false,
}));

const { _saveDd214ToProfile } = await import("./DD214Analyzer.jsx");
const { getServiceHistory } = await import("../utils/veteranProfile");
const { importKeyFor } = await import("../utils/dd214ValueSources");

beforeEach(() => localStorage.clear());

const save = (entryDate, separationDate) =>
  _saveDd214ToProfile(
    { entryDate, separationDate, dd214Count: 1 },
    "",
    {
      [importKeyFor("entryDate")]: entryDate,
      [importKeyFor("separationDate")]: separationDate,
    },
    {},
    [],
  );
const periods = () =>
  getServiceHistory().servicePeriods.map((p) => [
    p.serviceStartDate,
    p.serviceEndDate,
  ]);

describe("importing the same DD-214 again", () => {
  it("says nothing when the dates did not change", () => {
    expect(save("2004-06-01", "2010-05-28")).toBeNull();
    expect(save("2004-06-01", "2010-05-28")).toBeNull();
    expect(periods()).toEqual([["2004-06-01", "2010-05-28"]]);
  });

  it("updates the saved end date and says so", () => {
    save("2004-06-01", "2010-05-28");
    const notice = save("2004-06-01", "2010-05-31");
    expect(periods()).toEqual([["2004-06-01", "2010-05-31"]]);
    expect(notice).toMatch(
      /end date was changed from May 28, 2010 to May 31, 2010/,
    );
  });

  it("says a new period was added when the start date differs", () => {
    save("2004-06-01", "2010-05-28");
    const notice = save("2004-08-01", "2010-05-28");
    expect(periods()).toHaveLength(2);
    expect(notice).toMatch(/new service period was added/i);
  });
});
