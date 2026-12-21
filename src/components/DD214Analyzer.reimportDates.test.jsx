/**
 * Importing a DD-214 again: the same tour is skipped with a message, a tour
 * that resembles a saved one waits for the veteran's choice, and a saved tour
 * changes only when the veteran chose "update". Fixture values are invented.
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
const { getServiceHistory, addServicePeriod } =
  await import("../utils/veteranProfile");
const { importKeyFor } = await import("../utils/dd214ValueSources");

beforeEach(() => localStorage.clear());

const save = (entryDate, separationDate, extra = {}, meta = {}) =>
  _saveDd214ToProfile(
    { entryDate, separationDate, dd214Count: 1, ...extra },
    "",
    {
      [importKeyFor("entryDate")]: entryDate,
      [importKeyFor("separationDate")]: separationDate,
      ...(extra.branch ? { branch: extra.branch } : {}),
    },
    meta,
    [],
  );
const periods = () =>
  getServiceHistory().servicePeriods.map((p) => [
    p.serviceStartDate,
    p.serviceEndDate,
  ]);

describe("importing the same DD-214 again", () => {
  it("skips an identical tour and says so", () => {
    expect(save("2004-06-01", "2010-05-28")).toMatchObject({
      ok: true,
      notice: null,
    });
    const again = save("2004-06-01", "2010-05-28");
    expect(again.ok).toBe(true);
    expect(again.notice).toMatch(/already saved, so it was not added again/i);
    expect(periods()).toEqual([["2004-06-01", "2010-05-28"]]);
  });

  it("changes nothing when the end date differs and no choice was made", () => {
    save("2004-06-01", "2010-05-28");
    const result = save("2004-06-01", "2010-05-31");
    expect(result).toMatchObject({ ok: false, needsChoice: true });
    expect(result.notice).toMatch(/choose what to do/i);
    expect(periods()).toEqual([["2004-06-01", "2010-05-28"]]);
  });

  it("updates the saved tour only when the veteran chose to update it", () => {
    save("2004-06-01", "2010-05-28");
    const [saved] = getServiceHistory().servicePeriods;
    const result = save(
      "2004-06-01",
      "2010-05-31",
      {},
      {
        tourChoice: { action: "update", periodId: saved.id },
      },
    );
    expect(result.ok).toBe(true);
    expect(periods()).toEqual([["2004-06-01", "2010-05-31"]]);
    expect(result.notice).toMatch(
      /was updated.*May 28, 2010.*now.*May 31, 2010/,
    );
  });

  it("adds a separate tour when the veteran chose that", () => {
    save("2004-06-01", "2010-05-28");
    const result = save(
      "2004-06-01",
      "2010-05-31",
      {},
      {
        tourChoice: { action: "add" },
      },
    );
    expect(result.ok).toBe(true);
    expect(periods()).toHaveLength(2);
    expect(result.notice).toMatch(/new service period was added/i);
  });

  it("adds a new tour without asking when nothing saved resembles it", () => {
    save("2004-06-01", "2010-05-28");
    const result = save("2014-08-01", "2018-05-28");
    expect(result.ok).toBe(true);
    expect(periods()).toHaveLength(2);
    expect(result.notice).toMatch(/new service period was added/i);
  });

  it("never lets a lone end date for another branch change a saved tour", () => {
    save("2004-06-01", "2008-05-28", { branch: "Army" });
    const result = save("", "2015-09-30", { branch: "Navy" });
    expect(result).toMatchObject({ ok: false, needsChoice: true });
    const [army] = getServiceHistory().servicePeriods;
    expect([army.branch, army.serviceStartDate, army.serviceEndDate]).toEqual([
      "Army",
      "2004-06-01",
      "2008-05-28",
    ]);
  });
});

describe("a hand-edited tour that a re-import leaves alone", () => {
  const importOver = (printedStart, meta = {}) => {
    addServicePeriod({
      serviceStartDate: "2004-06-01",
      serviceEndDate: "2010-05-28",
      branch: "Army",
    });
    return _saveDd214ToProfile(
      {
        entryDate: printedStart,
        separationDate: "2010-05-28",
        rank: "SGT",
        dd214Count: 1,
      },
      "",
      {
        [importKeyFor("entryDate")]: "2004-06-01",
        [importKeyFor("separationDate")]: "2010-05-28",
        rank: "SGT",
        serviceStartDate: "2004-06-01",
      },
      meta,
      [],
    );
  };

  it("says nothing was changed when nothing was", () => {
    const result = importOver("2004-06-01");
    expect(result.notice).toMatch(/you edited this service period yourself/i);
    expect(result.notice).toMatch(/Nothing was changed\./);
    expect(getServiceHistory().servicePeriods[0].fieldConflicts).toEqual([]);
  });

  it("does not say nothing was changed when a note about a different printed start date was added", () => {
    const result = importOver("2004-06-03", { serviceStartDateEdited: true });
    const [period] = getServiceHistory().servicePeriods;
    expect(period.fieldConflicts).toHaveLength(1);
    expect(period.rank).toBeFalsy();
    expect(result.notice).not.toMatch(/Nothing was changed\./);
    expect(result.notice).toMatch(
      /A note about a start date that disagrees was added to it, and nothing else was changed\./,
    );
  });
});
