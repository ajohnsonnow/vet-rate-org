/**
 * Radiation places and their dates in src/data/pactActData.json, checked
 * against 38 CFR 3.309(d)(3) as bundled in public/legal-index. A place can
 * have several periods, and any overlap counts. All veterans are invented.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  checkServiceDates,
  getExposureLocations,
} from "../../utils/pactActWindows";

const regulation = readFileSync(
  join(
    process.cwd(),
    "public",
    "legal-index",
    "v0.1.0",
    "chunks",
    "ecfr.jsonl",
  ),
  "utf8",
)
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line))
  .filter((chunk) => chunk.citation === "38 CFR § 3.309")
  .map((chunk) => chunk.text)
  .join("\n");

const MONTHS = {
  January: 1,
  February: 2,
  March: 3,
  April: 4,
  May: 5,
  June: 6,
  July: 7,
  August: 8,
  September: 9,
  October: 10,
  November: 11,
  December: 12,
};
const iso = (text) => {
  const [, month, day, year] = /([A-Z][a-z]{2,8}) (\d{1,2}), (\d{4})/.exec(
    text,
  );
  const two = (n) => String(n).padStart(2, "0");
  return `${year}-${two(MONTHS[month])}-${two(day)}`;
};
const plusSixMonths = (date) => {
  const [y, m, d] = date.split("-").map(Number);
  const total = m - 1 + 6;
  const year = y + Math.floor(total / 12);
  const month = (total % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const two = (n) => String(n).padStart(2, "0");
  return `${year}-${two(month)}-${two(Math.min(d, last))}`;
};

const place = (name) =>
  getExposureLocations("radiation").find((l) => l.name === name);
const enewetak = () => place("Enewetak Atoll");
const check = (start, end) => checkServiceDates(enewetak(), { start, end });

describe("Enewetak Atoll has every period the bundled text lists", () => {
  it("the cleanup is January 1, 1977 to December 31, 1980", () => {
    expect(regulation.replace(/\s+/g, " ")).toContain(
      "Cleanup of Enewetak Atoll during the period beginning on January 1,1977, and ending on December 31, 1980",
    );
    expect(enewetak().windows).toContainEqual({
      label: "Cleanup of Enewetak Atoll",
      start: "1977-01-01",
      end: "1980-12-31",
      kind: "place",
    });
  });

  it("the three garrison periods are the ones (d)(3)(iv)(C) lists", () => {
    const text = regulation.replace(/\s+/g, " ");
    const from = text.indexOf("Eniwetok during the periods ") + 28;
    const listed = text.slice(from, text.indexOf(". (", from));
    const periods = [
      ...listed.matchAll(
        /([A-Z][a-z]{2,8} \d{1,2}, \d{4}), through ([A-Z][a-z]{2,8} \d{1,2}, \d{4})/g,
      ),
    ].map((m) => [iso(m[1]), iso(m[2])]);
    expect(periods).toHaveLength(3);
    const garrison = enewetak()
      .windows.filter((w) => w.label.startsWith("Garrison"))
      .map((w) => [w.start, w.end]);
    expect(garrison).toEqual(periods);
  });

  it("every operational period in (d)(3)(v) is a test window, plus six months", () => {
    const text = regulation.replace(/\s+/g, " ");
    const operations = [
      ...text.matchAll(
        /For Operation ([A-Z][A-Z/ -]*?(?: I+)?) the period (\w+ \d+, \d{4}) through (\w+ \d+, \d{4})/g,
      ),
    ].map((m) => ({
      label: `Operation ${m[1]}, operational period and the six months after`,
      start: iso(m[2]),
      end: plusSixMonths(iso(m[3])),
      kind: "test",
    }));
    expect(operations).toHaveLength(19);
    expect(enewetak().windows.filter((w) => w.kind === "test")).toEqual(
      operations,
    );
  });

  it("has no single start and end that could refuse a veteran with another period", () => {
    expect(enewetak().start).toBeNull();
    expect(enewetak().end).toBeNull();
  });
});

describe("checking dates against Enewetak Atoll", () => {
  it("a garrison veteran in 1952 is inside", () => {
    const result = check("1952-01", "1952-06");
    expect(result.status).toBe("inside");
    expect(result.message).toContain("Garrison or maintenance forces");
  });

  it("a cleanup veteran in 1978 is inside", () => {
    const result = check("1978-03", "1978-09");
    expect(result.status).toBe("inside");
    expect(result.message).toContain("Cleanup of Enewetak Atoll");
  });

  it("any overlap counts, including service that starts before a period", () => {
    expect(check("1976-06", "1977-01").status).toBe("inside");
    expect(check("1980-12", null).status).toBe("inside");
  });

  it("a veteran who was there during a test period is not refused and is told what VA decides", () => {
    const result = check("1952-11", "1952-12");
    expect(result.status).toBe("possible");
    expect(result.message).toContain("Operation IVY");
    expect(result.message).toMatch(/VA decides this from your records/);
    expect(result.message).not.toMatch(/outside|not presumptive/i);
  });

  it("service in the six months after a test counts as a test period", () => {
    expect(check("1953-04", "1953-05").status).toBe("possible");
  });

  it("dates that match none of the activities say so and send the veteran to VA", () => {
    for (const [from, to] of [
      ["1965-01", "1965-12"],
      ["1985-01", "1986-01"],
      ["1963-07", "1964-01"],
    ]) {
      const result = check(from, to);
      expect(result.status, from).toBe("unmatched");
      expect(result.message).toMatch(/do not match the activities VA lists/);
      expect(result.message).toMatch(/ask VA or an accredited representative/i);
      expect(result.message).toMatch(/medical evidence/);
      expect(result.message).not.toMatch(/not presumptive|outside/i);
    }
  });

  it("still asks for both dates when they are missing", () => {
    expect(check("", "").status).toBe("missing");
    expect(check("", "1978-01").status).toBe("missing");
  });
});

describe("the other radiation places", () => {
  it("Palomares and Thule are single windows exactly as 3.309(d)(3)(ii)(G) and (H) print them", () => {
    const text = regulation.replace(/\s+/g, " ");
    expect(text).toContain(
      "Palomares, Spain, during the period beginning January 17, 1966, and ending March 31, 1967",
    );
    expect(text).toContain(
      "Thule Air Force Base, Greenland, during the period beginning January 21, 1968, and ending September 25, 1968",
    );
    expect(place("Palomares, Spain")).toMatchObject({
      start: "1966-01-17",
      end: "1967-03-31",
    });
    expect(place("Thule Air Force Base, Greenland")).toMatchObject({
      start: "1968-01-21",
      end: "1968-09-25",
    });
  });

  it("no other radiation place has a start date that could refuse someone", () => {
    const dated = getExposureLocations("radiation")
      .filter((l) => l.start)
      .map((l) => l.name);
    expect(dated).toEqual([
      "Palomares, Spain",
      "Thule Air Force Base, Greenland",
    ]);
  });

  it("Amchitka says its dates depend on duties and exposure, not on the unit", () => {
    const result = checkServiceDates(place("Amchitka Island, Alaska"), {
      start: "1969-01",
      end: "1970-01",
    });
    expect(result.status).toBe("notCompared");
    expect(result.message).toMatch(/depends on your duties and your exposure/);
    expect(result.message).not.toMatch(/\bunit\b/);
  });

  it("the Air Force Reserve C-123 entry still depends on the unit", () => {
    const c123 = getExposureLocations("agentOrange").find(
      (l) => l.name === "C-123 aircraft",
    );
    const result = checkServiceDates(c123, {
      start: "1970-01",
      end: "1971-01",
    });
    expect(result.message).toMatch(/depends on the unit you served in/);
  });
});

describe("the gaseous diffusion plants card", () => {
  const plants = () =>
    getExposureLocations("radiation").find((l) =>
      l.name.startsWith("Gaseous diffusion plants"),
    );

  it("is named for what 3.309(d)(3)(ii)(D)(1) covers, not 'various facilities'", () => {
    expect(plants().name).toBe(
      "Gaseous diffusion plants (Paducah, Portsmouth, Oak Ridge K25)",
    );
    expect(
      getExposureLocations("radiation").some((l) => /various/i.test(l.name)),
    ).toBe(false);
  });

  it("matches the bundled text: 250 days, before February 1, 1992, Special Exposure Cohort", () => {
    const text = regulation.replace(/\s+/g, " ");
    expect(text).toContain(
      "at least 250 days before February 1, 1992, on the grounds of a gaseous diffusion plant located in Paducah, Kentucky, Portsmouth, Ohio, or the area identified as K25 at Oak Ridge, Tennessee",
    );
    expect(text).toContain("Special Exposure Cohort");
    const shown = `${plants().description} ${plants().windowText}`;
    expect(shown).toMatch(/250 days before February 1, 1992/);
    expect(shown).toMatch(/dosimetry badges or comparable/);
    expect(shown).toMatch(/Special Exposure Cohort/);
    expect(shown).toMatch(/Paducah, Kentucky/);
    expect(shown).toMatch(/Portsmouth, Ohio/);
    expect(shown).toMatch(/K25 area at Oak Ridge, Tennessee/);
  });

  it("says nothing about longshore workers, which the text does not cover", () => {
    expect(JSON.stringify(getExposureLocations("radiation"))).not.toMatch(
      /longshore/i,
    );
  });

  it("repeats the limits in the dates check", () => {
    const result = checkServiceDates(plants(), {
      start: "1980-01",
      end: "1981-01",
    });
    expect(result.status).toBe("notCompared");
    expect(result.message).toMatch(/250 days before February 1, 1992/);
    expect(result.message).toMatch(/Special Exposure Cohort/);
  });
});
