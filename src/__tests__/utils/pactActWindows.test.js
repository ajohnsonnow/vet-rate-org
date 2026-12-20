/**
 * One data file (src/data/pactActData.json) holds VA's locations and date
 * windows for the PACT Act Navigator and the PACT Act Indicator. These tests
 * check it against VA's own wording bundled in verifiedReference.json and
 * check how a veteran's service dates are compared with a window.
 */
import { describe, it, expect } from "vitest";
import pactActData from "../../data/pactActData.json";
import reference from "../../data/verifiedReference.json";
import {
  checkServiceDates,
  formatWindow,
  getExposureLocations,
  windowForCondition,
} from "../../utils/pactActWindows";

const locationsOf = (key) => getExposureLocations(key);
const find = (key, name) => locationsOf(key).find((l) => l.name === name);

describe("windows in the data file", () => {
  it.each([
    ["agentOrange", "Vietnam", "1962-01-09", "1975-05-07"],
    ["agentOrange", "Korean DMZ", "1967-09-01", "1971-08-31"],
    ["agentOrange", "Thailand", "1962-01-09", "1976-06-30"],
    ["agentOrange", "Laos", "1965-12-01", "1969-09-30"],
    ["agentOrange", "Cambodia", "1969-04-16", "1969-04-30"],
    ["agentOrange", "Guam or American Samoa", "1962-01-09", "1980-07-31"],
    ["agentOrange", "Johnston Atoll", "1972-01-01", "1977-09-30"],
    ["campLejeune", "Camp Lejeune, NC", "1953-08-01", "1987-12-31"],
    ["campLejeune", "MCAS New River, NC", "1953-08-01", "1987-12-31"],
  ])("%s %s runs %s to %s", (key, name, start, end) => {
    const loc = find(key, name);
    expect(loc.start).toBe(start);
    expect(loc.end).toBe(end);
  });

  it("starts the Gulf locations on August 2, 1990, with no end", () => {
    for (const name of ["Iraq", "Kuwait", "Bahrain", "Somalia"]) {
      expect(find("burnPit", name)).toMatchObject({
        start: "1990-08-02",
        end: null,
      });
    }
  });

  it("starts Afghanistan and the other September 11, 2001 places in 2001, not 1990", () => {
    for (const name of [
      "Afghanistan",
      "Djibouti",
      "Syria",
      "Uzbekistan",
      "Egypt",
      "Jordan",
      "Lebanon",
      "Yemen",
    ]) {
      expect(find("burnPit", name)).toMatchObject({
        start: "2001-09-11",
        end: null,
      });
    }
  });
});

describe("authority, lists and wording in the data file", () => {
  it("lists Afghanistan, Israel, Egypt, Turkey, Syria and Jordan under Gulf War illness from 1990, airspace not included", () => {
    for (const name of [
      "Afghanistan",
      "Israel",
      "Egypt",
      "Turkey",
      "Syria",
      "Jordan",
    ]) {
      const loc = find("gulfWar", name);
      expect(loc, name).toMatchObject({ start: "1990-08-02", end: null });
      expect(loc.description, name).toMatch(/airspace not included/i);
    }
    for (const loc of locationsOf("gulfWar")) {
      expect(loc.start).toBe("1990-08-02");
    }
  });

  it("lists the neutral zone and the five waters under Gulf War illness from 1990", () => {
    for (const name of [
      "Neutral zone between Iraq and Saudi Arabia",
      "Gulf of Aden",
      "Gulf of Oman",
      "Persian Gulf",
      "Arabian Sea",
      "Red Sea",
    ]) {
      expect(find("gulfWar", name), name).toMatchObject({
        start: "1990-08-02",
        end: null,
      });
    }
  });

  it("says which law added bladder cancer, parkinsonism and hypothyroidism", () => {
    const text = JSON.stringify(pactActData);
    expect(text).not.toMatch(/Blue Water Navy Act \(2019\)/);
    const added = Object.values(pactActData.presumptiveConditions)
      .flat()
      .filter((c) => c.category === "agentOrange")
      .filter((c) =>
        ["Bladder Cancer", "Parkinsonism", "Hypothyroidism"].includes(
          c.condition,
        ),
      );
    expect(added).toHaveLength(3);
    for (const c of added) {
      expect(c.addedBy, c.condition).toBe(
        "National Defense Authorization Act for Fiscal Year 2021 (Public Law 116-283)",
      );
    }
  });

  it("does not list Somalia under Gulf War illness (it is only a burn pit place)", () => {
    expect(find("gulfWar", "Somalia")).toBeUndefined();
    expect(find("burnPit", "Somalia")).toBeDefined();
  });

  it("cites the right authority for burn pits and Gulf War illness", () => {
    const { burnPit, gulfWar } = pactActData.exposureCategories;
    expect(burnPit.statute).toBe("38 USC 1120 and 1119(c); 38 CFR 3.320");
    expect(gulfWar.statute).toBe(
      "38 USC 1117(f) as amended by the PACT Act section 405(d), and 38 CFR 3.317",
    );
  });

  it("keeps the neutral zone and the five waters in the burn pit list from 1990", () => {
    for (const name of [
      "Neutral zone between Iraq and Saudi Arabia",
      "Gulf of Aden",
      "Gulf of Oman",
      "Persian Gulf",
      "Arabian Sea",
      "Red Sea",
    ]) {
      expect(find("burnPit", name), name).toMatchObject({
        start: "1990-08-02",
        end: null,
      });
    }
  });
});

describe("places with different dates in different lists", () => {
  it("works Afghanistan out per exposure: 1995 qualifies for Gulf War illness, not for burn pits", () => {
    const dates = { start: "1995-01", end: "1995-12" };
    expect(
      checkServiceDates(find("gulfWar", "Afghanistan"), dates).status,
    ).toBe("inside");
    expect(
      checkServiceDates(find("burnPit", "Afghanistan"), dates).status,
    ).toBe("outside");
  });

  it("uses September 19, 2001 for Afghanistan and infectious diseases only", () => {
    const afghanistan = find("gulfWar", "Afghanistan");
    const window = windowForCondition(afghanistan, "infectiousDisease");
    expect(window).toMatchObject({ start: "2001-09-19", end: null });
    expect(afghanistan.start).toBe("1990-08-02");
    const iraq = find("gulfWar", "Iraq");
    expect(windowForCondition(iraq, "infectiousDisease")).toBe(iraq);
    expect(windowForCondition(afghanistan, undefined)).toBe(afghanistan);
  });

  it("does not put Israel, Egypt, Turkey, Syria or Jordan on the infectious disease list", () => {
    for (const name of ["Israel", "Egypt", "Turkey", "Syria", "Jordan"]) {
      expect(
        windowForCondition(find("gulfWar", name), "infectiousDisease"),
        name,
      ).toBeNull();
    }
  });

  it("shows the C-123 period and unit condition as text, without deciding from dates", () => {
    const c123 = find("agentOrange", "C-123 aircraft");
    expect(formatWindow(c123)).toMatch(/1969 through 1986/);
    expect(c123.description).toMatch(/units/i);
    const r = checkServiceDates(c123, { start: "1975-01", end: "1975-12" });
    expect(r.status).toBe("notCompared");
    expect(r.message).toMatch(/1969 through 1986/);
    expect(r.message).toMatch(/unit/i);
  });

  it("says Camp Lejeune service must total 30 days and need not be consecutive", () => {
    const { minimumService } =
      pactActData.exposureCategories.campLejeune.serviceRequirements;
    expect(minimumService).toMatch(/at least 30 days in total/i);
    expect(minimumService).toMatch(/do not need to be consecutive/i);
  });

  it("cites 38 CFR 3.307(a)(7) and 3.309(f) for Camp Lejeune, not 38 USC 1118", () => {
    const { statute } = pactActData.exposureCategories.campLejeune;
    expect(statute).toContain("3.307(a)(7)");
    expect(statute).toContain("3.309(f)");
    expect(JSON.stringify(pactActData)).not.toMatch(/1118/);
  });

  it("has no leftover per-category dateRange text that could disagree", () => {
    for (const cat of Object.values(pactActData.exposureCategories)) {
      expect(cat.serviceRequirements.dateRange).toBeUndefined();
    }
  });

  it("gives every location a unique name within its exposure", () => {
    for (const [key, cat] of Object.entries(pactActData.exposureCategories)) {
      const names = cat.serviceRequirements.locations.map((l) => l.name);
      expect(new Set(names).size, key).toBe(names.length);
    }
  });
});

describe("the data file against VA's wording in verifiedReference.json", () => {
  const text = (id) => reference.entries.find((e) => e.id === id).text;
  const MONTHS = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  const iso = (m, d, y) =>
    `${y}-${String(MONTHS.indexOf(m) + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

  it("the burn pit places in the file are exactly the places VA lists, with VA's start dates", () => {
    const block = text("pact-toxic");
    const groups = [
      ["August 2, 1990", "1990-08-02"],
      ["September 11, 2001", "2001-09-11"],
    ];
    for (const [label, start] of groups) {
      const section = block
        .split("Active service on or after ")
        .find((s) => s.startsWith(label))
        .split("\n\n")[0]
        .toLowerCase();
      const ours = locationsOf("burnPit").filter((l) => l.start === start);
      expect(ours.length).toBeGreaterThan(2);
      let rest = section.replace(/^[^\n]*\n/, "");
      for (const loc of ours) {
        const name = loc.name.toLowerCase();
        expect(rest, `${loc.name} (${label})`).toContain(name);
        rest = rest.replace(name, " ");
      }
      rest = rest
        .replace(/duty station in, including airspace above,/g, " ")
        .replace(/\b(?:the|or)\b/g, " ")
        .replace(/[-.,\s]/g, "");
      expect(rest, `places VA lists that the file lacks (${label})`).toBe("");
    }
  });

  it("every herbicide place and window VA lists matches the file", () => {
    const block = text("pact-herbicide");
    const places = [
      ["Thailand", "Thailand"],
      ["Laos", "Laos"],
      ["Cambodia", "Cambodia"],
      ["Guam or American Samoa", "Guam or American Samoa"],
      ["Johnston Atoll", "Johnston Atoll"],
    ];
    const re =
      /([A-Z][a-z]+) (\d{1,2}), (\d{4}), to ([A-Z][a-z]+) (\d{1,2}), (\d{4})\./;
    for (const [vaName, ourName] of places) {
      const line = block.split("\n").find((l) => l.startsWith(`- ${vaName}`));
      expect(line, vaName).toBeTruthy();
      const m = re.exec(line);
      const loc = find("agentOrange", ourName);
      expect(loc.start, ourName).toBe(iso(m[1], m[2], m[3]));
      expect(loc.end, ourName).toBe(iso(m[4], m[5], m[6]));
    }
    expect(find("agentOrange", "Vietnam")).toMatchObject({
      start: "1962-01-09",
      end: "1975-05-07",
    });
    expect(block).toContain("January 9, 1962, and ending on May 7, 1975");
    expect(block).toContain("September 1, 1967, and August 31, 1971");
  });
});

describe("formatWindow", () => {
  it("writes a closed window in words", () => {
    expect(formatWindow({ start: "1962-01-09", end: "1975-05-07" })).toBe(
      "January 9, 1962 to May 7, 1975",
    );
  });
  it("writes an open window as on or after", () => {
    expect(formatWindow({ start: "1990-08-02", end: null })).toBe(
      "On or after August 2, 1990",
    );
  });
  it("says so when there is no window", () => {
    expect(formatWindow({ start: null, end: null })).toMatch(/not compared/i);
  });
});

describe("checkServiceDates", () => {
  const afghanistan = () => find("burnPit", "Afghanistan");
  const thailand = () => find("agentOrange", "Thailand");

  it("2000 in Afghanistan is outside the window", () => {
    const r = checkServiceDates(afghanistan(), {
      start: "2000-01",
      end: "2000-12",
    });
    expect(r.status).toBe("outside");
    expect(r.message).toMatch(/outside/i);
    expect(r.message).toContain("September 11, 2001");
  });

  it("2010 in Afghanistan is inside", () => {
    expect(
      checkServiceDates(afghanistan(), { start: "2010-03", end: "2010-09" })
        .status,
    ).toBe("inside");
  });

  it("service that straddles September 2001 overlaps", () => {
    expect(
      checkServiceDates(afghanistan(), { start: "2001-06", end: "2002-06" })
        .status,
    ).toBe("inside");
  });

  it("service ending the month before the window starts is outside", () => {
    expect(
      checkServiceDates(afghanistan(), { start: "2001-01", end: "2001-08" })
        .status,
    ).toBe("outside");
  });

  it("Thailand 1976-06 is inside, 1976-07 is outside", () => {
    expect(
      checkServiceDates(thailand(), { start: "1976-06", end: "1976-06" })
        .status,
    ).toBe("inside");
    expect(
      checkServiceDates(thailand(), { start: "1976-07", end: "1976-12" })
        .status,
    ).toBe("outside");
  });

  it("Korean DMZ 1971-08 is inside, 1971-09 is outside, 1967-08 is outside", () => {
    const dmz = find("agentOrange", "Korean DMZ");
    expect(
      checkServiceDates(dmz, { start: "1971-08", end: "1971-08" }).status,
    ).toBe("inside");
    expect(
      checkServiceDates(dmz, { start: "1971-09", end: "1972-01" }).status,
    ).toBe("outside");
    expect(
      checkServiceDates(dmz, { start: "1967-01", end: "1967-08" }).status,
    ).toBe("outside");
  });

  it("a start date with no end date counts as service to the present", () => {
    expect(
      checkServiceDates(afghanistan(), { start: "2015-01", end: "" }).status,
    ).toBe("inside");
    expect(
      checkServiceDates(thailand(), { start: "1980-01", end: "" }).status,
    ).toBe("outside");
  });
});

describe("checkServiceDates with missing or odd input", () => {
  const afghanistan = () => find("burnPit", "Afghanistan");

  it("says plainly when no dates were entered", () => {
    const r = checkServiceDates(afghanistan(), { start: "", end: "" });
    expect(r.status).toBe("missing");
    expect(r.message).toMatch(/did not enter/i);
    expect(r.message).toContain("September 11, 2001");
  });

  it("treats only an end date as missing and asks for the From date", () => {
    const r = checkServiceDates(afghanistan(), { start: "", end: "2010-01" });
    expect(r.status).toBe("missing");
    expect(r.message).not.toMatch(/did not enter service dates/i);
    expect(r.message).toMatch(/only a To date/i);
    expect(r.message).toMatch(/From date/);
  });

  it("flags a From date after the To date", () => {
    const r = checkServiceDates(afghanistan(), {
      start: "2012-05",
      end: "2011-05",
    });
    expect(r.status).toBe("invalid");
    expect(r.message).toMatch(/after/i);
  });

  it("does not compare a location that has no window", () => {
    const r = checkServiceDates(find("radiation", "Enewetak Atoll"), {
      start: "1978-01",
      end: "1978-12",
    });
    expect(r.status).toBe("notCompared");
  });

  it("ignores malformed month text instead of guessing", () => {
    expect(
      checkServiceDates(afghanistan(), { start: "2010-13", end: "2011-01" })
        .status,
    ).toBe("missing");
    expect(
      checkServiceDates(afghanistan(), { start: "soon", end: "" }).status,
    ).toBe("missing");
  });
});
