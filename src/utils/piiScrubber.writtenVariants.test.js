/**
 * Identifiers typed the way people actually type them: unusual dashes, a line
 * break in the middle, an extension, a direction or a long name in an address.
 * Each case must lose every digit of the identifier; the "unchanged" table
 * pins the text that must keep passing through exactly as before.
 */
import { describe, it, expect } from "vitest";
import { scrubText, scrubPII } from "./piiScrubber";

const EN = "\u2013";
const EM = "\u2014";
const NB = "\u2011";
const MINUS = "\u2212";

describe("scrubText removes an SSN written with", () => {
  const CASES = [
    ["an en dash", `123${EN}45${EN}6789`],
    ["an em dash", `123${EM}45${EM}6789`],
    ["a non-breaking hyphen", `123${NB}45${NB}6789`],
    ["a minus sign", `123${MINUS}45${MINUS}6789`],
    ["slashes", "123/45/6789"],
    ["a line break after a dash", "123-45-\n6789"],
    ["a line break after the first dash", "123-\n45-6789"],
  ];
  it.each(CASES)("%s", (_name, ssn) => {
    for (const text of [ssn, `SSN ${ssn}`, `my ssn is ${ssn}.`]) {
      const out = scrubText(text);
      expect(out).not.toMatch(/6789|123|\b45\b/);
    }
  });

  it("a label, spaces and a line break", () => {
    const out = scrubText("SSN 123 45\n6789");
    expect(out).not.toMatch(/6789|123|\b45\b/);
  });
});

describe("scrubText removes a phone number written with", () => {
  const CASES = [
    ["a line break after a dash", "555-123-\n4567"],
    ["en dashes", `555${EN}123${EN}4567`],
    ["non-breaking hyphens", `555${NB}123${NB}4567`],
    ["slashes", "555/123/4567"],
    ["an extension after x", "555-123-4567x12"],
    ["an extension after ext.", "555-123-4567 ext. 12"],
    ["brackets and an en dash", `(555) 123${EN}4567`],
  ];
  it.each(CASES)("%s", (_name, phone) => {
    const out = scrubText(`call ${phone} today`);
    expect(out).not.toMatch(/4567|555|123|\b12\b/);
    expect(out).toContain("[REDACTED_PHONE]");
  });

  it("keeps the last four of the number, not of the extension", () => {
    const out = scrubPII("555-123-4567x12", { preservePartial: true });
    expect(out.scrubbedText).toBe("XXX-XXX-4567");
  });
});

describe("scrubText removes a file number after 'va file'", () => {
  it.each([
    "va file 123 456 789",
    "VA file 123 456 789",
    "va claim 123 456 789",
    "va file: 123-456-789",
  ])("%s", (text) => {
    expect(scrubText(text)).not.toMatch(/123|456|789/);
  });
});

describe("scrubText removes a street address with", () => {
  it.each([
    ["a direction", "1234 N. Elm Ave", "Elm"],
    ["a direction and Circle", "4501 W. Elm Circle", "Elm"],
    ["a long name", "1234 Martin Luther King Jr. Blvd", "Martin"],
    ["a numbered highway", "1234 Highway 12", "Highway"],
    ["a county road", "177 County Road 9", "County"],
    ["a route in a sentence", "I live at 1234 Rte 9 in town", "Rte"],
  ])("%s", (_name, address, word) => {
    const out = scrubText(`I live at ${address} in town`);
    expect(out).toContain("[REDACTED_ADDRESS]");
    expect(out).not.toContain(word);
    expect(out).not.toMatch(/1234|4501|\b177\b/);
  });
});

describe("scrubText removes a labelled birth date without a year", () => {
  it.each([
    ["born 3/15", "3/15"],
    ["DOB 03-15", "03-15"],
    ["born March 15", "March"],
    ["birthday: 15 March", "March"],
    ["born on the 3rd of March", "March"],
    ["DOB: 15 Mar. 84", "Mar"],
  ])("%s", (text, fragment) => {
    const out = scrubText(text);
    expect(out).not.toContain(fragment);
    expect(out).toContain("[REDACTED_DOB]");
  });
});

describe("text that is not an identifier passes through unchanged", () => {
  const SAME = [
    "Rated 70 percent, increased to 100% for tinnitus.",
    "Diagnostic Code 5238, DC 9411, ICD-10 F43.10 and M54.5.",
    "See 38 CFR 3.303 and 38 C.F.R. 4.130 and 38 CFR 3.156(a).",
    "38 U.S.C. 1151 and 38 USC 1110, 38 U.S.C. \u00a7 5103A.",
    "Docket No. 18-1234 and Docket 19-0456, BVA Citation 1234567.",
    "Decision dated March 15, 2024, effective date of June 1, 2022 and 2021-07-04.",
    "Back pay of $12,345.67 and $1,200 a month.",
    "The Highway of Death in 1991, Highway 8 closure, Route 66 and Interstate 95.",
    "1st Battalion, 5th Marines, 3rd Brigade, 101st Airborne and 82nd Airborne Division.",
    "I have 3 claims. 2 Road trips. 10 Court dates. 4 Way stops.",
    "The crash was at mile 3 Hwy 1 near the clinic.",
    "Left ear 500 25 1000 Hz, 250-30-2000, BP 140/90/2019, 120/80.",
    "Tinnitus 10% 2019\u20132020 and 38 CFR 3.303\u20133.304, pp. 12\u201314.",
    "Vitamin C 1234567 and Hepatitis C 1234567 on the label.",
    "Ext 345 and x12 and 555 ext. 12 are not phone numbers.",
    "The 5 of March 3 and May 12 appointments, June 3, 2019.",
    "A DOB field is on the form and he was born in 1984.",
  ];
  it.each(SAME)("%s", (text) => {
    expect(scrubText(text)).toBe(text);
  });
});

describe("a dollar amount is not a file number", () => {
  it("keeps $12345678", () => {
    expect(scrubText("total $12345678 owed")).toBe("total $12345678 owed");
  });

  it("still removes a bare file number next to it", () => {
    const out = scrubText("total $12345678 owed, file 123456789");
    expect(out).not.toContain("123456789");
  });
});

describe("the new patterns stay linear on hostile input", () => {
  const HOSTILE = [
    "1234 ",
    "N. ",
    "123-\n",
    "555-123-\n",
    `123${EN}`,
    "va file 1 ",
    "born 3/",
    "1234 Highway ",
    "555-123-4567 x",
    "1 2 3 4 5 6 7 8 9 ",
  ];
  it.each(HOSTILE)("%j repeated to 100k characters", (unit) => {
    const text = unit.repeat(Math.ceil(100000 / unit.length)).slice(0, 100000);
    const start = performance.now();
    scrubText(text);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
