/**
 * Pasting a DD-214 in My Packet: the AI is never asked for an identifier,
 * anything it returns for one is dropped, nothing is saved until the veteran
 * confirms, and a saved value is never blanked by an empty one (ADR-009).
 * All people, numbers and dates are invented.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  buildAiPasteReview,
  buildDD214PastePrompt,
  buildParserPasteReview,
  readDD214PasteReply,
  savePastedDD214Selection,
} from "../../utils/dd214PasteReview";
import { VALUE_SOURCE } from "../../utils/dd214ValueSources";
import {
  getServiceHistory,
  saveDD214Data,
  updateServicePeriod,
} from "../../utils/veteranProfile";

const PASTED = "pasted text that is only used as a source line";
const saved = () => getServiceHistory().dd214Data;

beforeEach(() => localStorage.clear());

describe("the AI prompt", () => {
  const prompt = buildDD214PastePrompt(PASTED);
  const schema = prompt.slice(
    prompt.indexOf("{"),
    prompt.indexOf("DD214 TEXT:"),
  );
  const keys = [...schema.matchAll(/"(\w+)":/g)].map((m) => m[1]);

  it("asks for no name, SSN, service number or birth date", () => {
    expect(keys.length).toBeGreaterThan(5);
    for (const key of keys) {
      expect(key).not.toMatch(
        /name$|^name|ssn|social|serviceNumber|birth|dob|address|phone/i,
      );
    }
    expect(keys).not.toContain("fullName");
  });

  it("tells the model to leave identifiers out", () => {
    expect(prompt).toMatch(
      /do not include.*name.*social security.*service number.*birth/i,
    );
  });

  it("still carries the pasted text", () => {
    expect(prompt).toContain(PASTED);
  });
});

describe("readDD214PasteReply", () => {
  it("keeps the fields the prompt asks for", () => {
    const out = readDD214PasteReply(
      JSON.stringify({
        branch: "Army",
        mos: "11B",
        entryDate: "2004-06-01",
        separationDate: "2010-05-31",
        characterOfService: "Honorable",
        reenlisted: true,
      }),
    );
    expect(out).toMatchObject({
      branch: "Army",
      mos: "11B",
      entryDate: "2004-06-01",
      separationDate: "2010-05-31",
      characterOfService: "Honorable",
      reenlisted: true,
    });
  });

  it("drops an identifier the model returns anyway, under any key", () => {
    const out = readDD214PasteReply(
      JSON.stringify({
        branch: "Army",
        fullName: "Marlow Testwright",
        veteranName: "Marlow Testwright",
        dateOfBirth: "1985-03-14",
        ssnFull: "900-12-3456",
        ssn: "900-12-3456",
        serviceNumber: "RA12345678",
        personal: { name: "Marlow Testwright" },
      }),
    );
    expect(out).toEqual({ branch: "Army" });
  });

  it("drops an SSN-shaped string the model hides in an allowed field", () => {
    const out = readDD214PasteReply(
      JSON.stringify({ branch: "Army", mosTitle: "900-12-3456" }),
    );
    expect(out.mosTitle).toBeUndefined();
    expect(out.branch).toBe("Army");
  });

  it("drops a wrong-typed or bad-date value", () => {
    const out = readDD214PasteReply(
      JSON.stringify({
        entryDate: "last spring",
        yearsService: "many",
        reenlisted: "maybe",
      }),
    );
    expect(out).toEqual({});
  });

  it("reads a reply wrapped in a code fence", () => {
    expect(readDD214PasteReply('```json\n{"branch":"Navy"}\n```').branch).toBe(
      "Navy",
    );
  });

  it("throws on text that is not JSON", () => {
    expect(() => readDD214PasteReply("sorry, I cannot")).toThrow(
      /Could not parse DD214 data/,
    );
  });
});

describe("the review the veteran sees", () => {
  it("marks AI values as read by the model", () => {
    const review = buildAiPasteReview({ branch: "Army", mos: "11B" });
    expect(review.fieldSources).toEqual({
      branch: VALUE_SOURCE.MODEL,
      mos: VALUE_SOURCE.MODEL,
    });
    expect(review.extractedData).toEqual({ branch: "Army", mos: "11B" });
  });

  it("offers no empty value, so none can blank a saved one", () => {
    const review = buildAiPasteReview({
      branch: "Army",
      mos: "",
      entryDate: null,
    });
    expect(Object.keys(review.extractedData)).toEqual(["branch"]);
  });

  it("marks local parser values for checking, never pre-ticked, and includes identifiers it found", () => {
    const review = buildParserPasteReview({
      veteranName: "Marlow Testwright",
      lastName: "Testwright",
      firstName: "Marlow",
      middleName: null,
      dateOfBirth: "1985-03-14",
      branch: "Army",
      serviceStartDate: "2004-06-01",
      serviceEndDate: "2010-05-31",
      dischargeType: "Honorable",
      spdCode: "KBK",
      awards: [
        { award: { name: "Army Commendation Medal" } },
        { matchedText: "Good Conduct Medal" },
      ],
    });
    expect(review.extractedData).toMatchObject({
      fullName: "Marlow Testwright",
      dateOfBirth: "1985-03-14",
      branch: "Army",
      entryDate: "2004-06-01",
      separationDate: "2010-05-31",
      characterOfService: "Honorable",
      separationCode: "KBK",
      awards: ["Army Commendation Medal", "Good Conduct Medal"],
    });
    expect(review.extractedData.middleName).toBeUndefined();
    for (const source of Object.values(review.fieldSources)) {
      expect(source).toBe(VALUE_SOURCE.PARSER_CHECK);
    }
  });
});

describe("dates", () => {
  it("accepts an AI date written YYYYMMDD and rejects an impossible one", () => {
    const read = (entryDate) =>
      readDD214PasteReply(JSON.stringify({ entryDate, branch: "Army" }));
    expect(read("20040601").entryDate).toBe("2004-06-01");
    expect(read("20041301").entryDate).toBeUndefined();
    expect(read("20040231").entryDate).toBeUndefined();
  });

  it("turns the text parser's MM/DD/YYYY dates into YYYY-MM-DD", () => {
    const review = buildParserPasteReview({
      serviceStartDate: "06/01/2004",
      serviceEndDate: "5/31/2010",
      dateOfBirth: "03/14/1985",
    });
    expect(review.extractedData.entryDate).toBe("2004-06-01");
    expect(review.extractedData.separationDate).toBe("2010-05-31");
    expect(review.extractedData.dateOfBirth).toBe("1985-03-14");
  });

  it("leaves a parser date it cannot place as the parser wrote it", () => {
    const review = buildParserPasteReview({ serviceStartDate: "June 2004" });
    expect(review.extractedData.entryDate).toBe("June 2004");
  });
});

describe("saving what the veteran ticked", () => {
  const review = () =>
    buildParserPasteReview({
      veteranName: "Marlow Testwright",
      lastName: "Testwright",
      firstName: "Marlow",
      dateOfBirth: "1985-03-14",
      branch: "Army",
      mos: "11B",
      serviceStartDate: "2004-06-01",
      serviceEndDate: "2010-05-31",
      awards: [{ matchedText: "Good Conduct Medal" }],
    });

  it("saves nothing when nothing was ticked", () => {
    expect(savePastedDD214Selection({}, review()).ok).toBe(false);
    expect(saved()).toBeNull();
    expect(getServiceHistory().awards).toHaveLength(0);
    expect(getServiceHistory().servicePeriods).toHaveLength(0);
  });

  it("saves only the ticked rows and leaves the name and birth date unsaved", () => {
    const r = review();
    const ticked = { branch: "Army", mos: "11B" };
    expect(savePastedDD214Selection(ticked, r).ok).toBe(true);
    expect(saved().branch).toBe("Army");
    expect(saved().mos).toBe("11B");
    expect(saved().fullName).toBe("");
    expect(saved().dateOfBirth).toBeNull();
  });

  it("saves a ticked name with its source form, and a ticked birth date", () => {
    savePastedDD214Selection(
      { fullName: "Marlow Testwright", dateOfBirth: "1985-03-14" },
      review(),
    );
    expect(saved().fullName).toBe("Marlow Testwright");
    expect(saved().fullNameSourceForm).toBe("DD214");
    expect(saved().dateOfBirth).toBe("1985-03-14");
  });

  it("a saved birth date and name survive a paste in which they were not ticked", () => {
    saveDD214Data({
      fullName: "Marlow Testwright",
      fullNameSourceForm: "DD214",
      dateOfBirth: "1985-03-14",
      branch: "Army",
    });
    savePastedDD214Selection({ branch: "Navy" }, review());
    expect(saved().branch).toBe("Navy");
    expect(saved().fullName).toBe("Marlow Testwright");
    expect(saved().dateOfBirth).toBe("1985-03-14");
  });

  it("adds ticked awards and a service period built only from ticked dates", () => {
    savePastedDD214Selection(
      {
        awards: ["Good Conduct Medal"],
        entryDate: "2004-06-01",
        separationDate: "2010-05-31",
      },
      review(),
    );
    expect(getServiceHistory().awards.map((a) => a.name)).toEqual([
      "Good Conduct Medal",
    ]);
    const [period] = getServiceHistory().servicePeriods;
    expect(period.serviceStartDate).toBe("2004-06-01");
    expect(period.serviceEndDate).toBe("2010-05-31");
    expect(period.branch).toBe("");
  });

  it("does not write a period when no service field was ticked", () => {
    savePastedDD214Selection({ fullName: "Marlow Testwright" }, review());
    expect(getServiceHistory().servicePeriods).toHaveLength(0);
  });

  it("never stores the pasted text", () => {
    savePastedDD214Selection({ branch: "Army" }, review());
    expect(saved().extractedText).toBe("");
  });
});

describe("dates the veteran retyped in the review", () => {
  const review = () => buildParserPasteReview({ branch: "Army" });

  it("saves a retyped compact date as the calendar date it means", () => {
    const result = savePastedDD214Selection(
      { entryDate: "20040601", separationDate: "5/31/2010" },
      review(),
    );
    expect(result.ok).toBe(true);
    const [period] = getServiceHistory().servicePeriods;
    expect(period.serviceStartDate).toBe("2004-06-01");
    expect(period.serviceEndDate).toBe("2010-05-31");
    expect(saved().entryDate).toBe("2004-06-01");
    expect(saved().separationDate).toBe("2010-05-31");
  });

  it("does not make a second tour when the retyped date is the same day", () => {
    savePastedDD214Selection(
      { entryDate: "2004-06-01", separationDate: "2010-05-31" },
      review(),
    );
    savePastedDD214Selection(
      { entryDate: "20040601", separationDate: "20100531" },
      review(),
    );
    expect(getServiceHistory().servicePeriods).toHaveLength(1);
  });

  it("refuses a date it cannot read, says which row, and saves nothing", () => {
    const result = savePastedDD214Selection(
      { entryDate: "garbage", separationDate: "2010-05-31", branch: "Army" },
      review(),
    );
    expect(result.ok).toBe(false);
    expect(Object.keys(result.problems)).toEqual(["entryDate"]);
    expect(result.problems.entryDate).toMatch(/not a date/i);
    expect(result.problems.entryDate).toMatch(/untick/i);
    expect(saved()).toBeNull();
    expect(getServiceHistory().servicePeriods).toHaveLength(0);
  });

  it("refuses a day that is not on the calendar", () => {
    const result = savePastedDD214Selection(
      { separationDate: "2010-02-30" },
      review(),
    );
    expect(result.ok).toBe(false);
    expect(result.problems.separationDate).toBeDefined();
    expect(saved()).toBeNull();
  });

  it("saves once the unreadable row is not ticked", () => {
    const result = savePastedDD214Selection({ branch: "Army" }, review());
    expect(result.ok).toBe(true);
    expect(result.problems).toEqual({});
  });

  it("normalizes a retyped birth date too", () => {
    savePastedDD214Selection({ dateOfBirth: "3/14/1985" }, review());
    expect(saved().dateOfBirth).toBe("1985-03-14");
  });
});

describe("pasting again with a corrected date", () => {
  const review = () => buildParserPasteReview({ branch: "Army" });
  const periods = () =>
    getServiceHistory().servicePeriods.map((p) => [
      p.serviceStartDate,
      p.serviceEndDate,
    ]);
  const first = () =>
    savePastedDD214Selection(
      { entryDate: "2004-06-01", separationDate: "2010-05-28" },
      review(),
    );
  const again = (end, choice) =>
    savePastedDD214Selection(
      { entryDate: "2004-06-01", separationDate: end },
      review(),
      choice,
    );

  it("says nothing the first time", () => {
    const result = first();
    expect(result.ok).toBe(true);
    expect(result.notice).toBeNull();
  });

  it("skips an identical tour and says it was not added again", () => {
    first();
    const result = again("2010-05-28");
    expect(result.ok).toBe(true);
    expect(result.notice).toMatch(/already saved, so it was not added again/i);
    expect(periods()).toEqual([["2004-06-01", "2010-05-28"]]);
  });

  it("changes nothing and asks when the end date differs and no choice was made", () => {
    first();
    const result = again("2010-05-31");
    expect(result.ok).toBe(false);
    expect(result.tourProblem).toMatch(/choose what to do/i);
    expect(periods()).toEqual([["2004-06-01", "2010-05-28"]]);
  });

  it("updates the saved tour only when the veteran chose to, and says so", () => {
    first();
    const [period] = getServiceHistory().servicePeriods;
    const result = again("2010-05-31", {
      action: "update",
      periodId: period.id,
    });
    expect(result.ok).toBe(true);
    expect(periods()).toEqual([["2004-06-01", "2010-05-31"]]);
    expect(saved().separationDate).toBe("2010-05-31");
    expect(result.notice).toMatch(/was updated.*May 28, 2010.*May 31, 2010/);
  });

  it("asks before touching a tour the veteran edited by hand", () => {
    first();
    const [period] = getServiceHistory().servicePeriods;
    updateServicePeriod(period.id, { notes: "edited by me" });
    expect(again("2010-05-31").tourProblem).toMatch(/choose what to do/i);
    expect(periods()).toEqual([["2004-06-01", "2010-05-28"]]);
  });

  it("adds a second tour, and says so, when the veteran chose to add one", () => {
    first();
    const result = again("2010-05-31", { action: "add" });
    expect(periods()).toHaveLength(2);
    expect(result.notice).toMatch(/new service period was added/i);
    expect(result.notice).toMatch(/May 31, 2010/);
  });

  it("adds a second tour without asking when nothing saved resembles it", () => {
    first();
    const result = savePastedDD214Selection(
      { entryDate: "2014-08-01", separationDate: "2018-05-28" },
      review(),
    );
    expect(result.ok).toBe(true);
    expect(periods()).toHaveLength(2);
    expect(result.notice).toMatch(/new service period was added/i);
  });
});

describe("dates that cannot be true", () => {
  const review = () => buildParserPasteReview({ branch: "Army" });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-19T12:00:00"));
  });
  afterEach(() => vi.useRealTimers());

  it.each(["3/4/48", "03-04-48", "6/1/04"])(
    "refuses the two-digit year in %s and asks for four digits",
    (value) => {
      const result = savePastedDD214Selection({ dateOfBirth: value }, review());
      expect(result.ok).toBe(false);
      expect(result.problems.dateOfBirth).toMatch(/four digits/i);
      expect(saved()).toBeNull();
    },
  );

  it("never saves 3/4/48 as the year 2048", () => {
    savePastedDD214Selection({ dateOfBirth: "3/4/48" }, review());
    expect(JSON.stringify(localStorage)).not.toContain("2048");
  });

  it("still saves a four-digit year typed the same way", () => {
    const result = savePastedDD214Selection(
      { dateOfBirth: "3/4/1948" },
      review(),
    );
    expect(result.ok).toBe(true);
    expect(saved().dateOfBirth).toBe("1948-03-04");
  });

  it.each([
    ["dateOfBirth", "2027-01-01"],
    ["entryDate", "2027-01-01"],
    ["separationDate", "2026-12-20"],
  ])("refuses a %s in the future (%s)", (key, value) => {
    const result = savePastedDD214Selection({ [key]: value }, review());
    expect(result.ok).toBe(false);
    expect(result.problems[key]).toMatch(/in the future/i);
    expect(saved()).toBeNull();
  });

  it("accepts today's date", () => {
    expect(
      savePastedDD214Selection({ separationDate: "2026-12-19" }, review()).ok,
    ).toBe(true);
  });

  it("refuses an entry date after the separation date, on both rows", () => {
    const result = savePastedDD214Selection(
      { entryDate: "2010-06-01", separationDate: "2004-05-31" },
      review(),
    );
    expect(result.ok).toBe(false);
    expect(result.problems.entryDate).toMatch(/after the separation date/i);
    expect(result.problems.separationDate).toMatch(/before the entry date/i);
    expect(getServiceHistory().servicePeriods).toHaveLength(0);
  });

  it("accepts the same day for entry and separation", () => {
    expect(
      savePastedDD214Selection(
        { entryDate: "2004-06-01", separationDate: "2004-06-01" },
        review(),
      ).ok,
    ).toBe(true);
  });
});

describe("when saving fails", () => {
  afterEach(() => vi.restoreAllMocks());

  it("says so plainly and does not report success", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    const result = savePastedDD214Selection(
      {
        branch: "Army",
        entryDate: "2004-06-01",
        awards: ["Good Conduct Medal"],
      },
      buildParserPasteReview({ branch: "Army" }),
    );
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/could not be saved/i);
    expect(result.message).toMatch(/still open|try again/i);
  });
});

describe("an unreadable AI reply", () => {
  afterEach(() => vi.restoreAllMocks());

  it("is not written to the console, in whole or in part", () => {
    const logs = [];
    for (const method of ["error", "warn", "log", "info", "debug"]) {
      vi.spyOn(console, method).mockImplementation((...args) =>
        logs.push(args.map(String).join(" ")),
      );
    }
    expect(() => readDD214PasteReply("SNIPPETMARKER Army is not json")).toThrow(
      "Could not parse DD214 data",
    );
    expect(logs.join("\n")).not.toContain("SNIPPET");
    expect(logs.join("\n")).not.toContain("Army");
  });
});
