/**
 * With a saved date of birth, redactVeteranIdentifiers removes the written
 * forms of that date. The privacy policy says dates are not removed unless
 * they follow a birth-date label or match the saved date of birth, so a
 * spelled-out month must be covered as well as an abbreviated one.
 * Fixture values are synthetic.
 */
import { describe, it, expect } from "vitest";
import { redactVeteranIdentifiers } from "./piiScrubber";

const personal = { dateOfBirth: "1998-03-15", dob: "1998-03-15" };

describe("redactVeteranIdentifiers: saved DOB written with a month name", () => {
  it.each([
    ["born March 15, 1998", "born [REDACTED]"],
    ["born 15 March 1998", "born [REDACTED]"],
    ["born Mar 15, 1998", "born [REDACTED]"],
    ["born 15 Mar 1998", "born [REDACTED]"],
    ["born 3/15/98", "born [REDACTED]"],
    ["born 03/15/1998", "born [REDACTED]"],
    ["born 1998-03-15", "born [REDACTED]"],
  ])("redacts %s", (input, expected) => {
    expect(redactVeteranIdentifiers(input, personal, [])).toBe(expected);
  });

  it("redacts a full-month date of birth anywhere in a sentence", () => {
    const out = redactVeteranIdentifiers(
      "The veteran was seen on 15 March 1998 and again on March 15, 1998.",
      personal,
      [],
    );
    expect(out).not.toMatch(/March/);
    expect(out).not.toMatch(/1998/);
  });

  it("leaves a different date alone", () => {
    const text = "Seen on March 16, 1998 and 14 March 1998.";
    expect(redactVeteranIdentifiers(text, personal, [])).toBe(text);
  });
});

describe("redactVeteranIdentifiers: single-digit day and other written shapes", () => {
  const dob5 = { dateOfBirth: "1998-03-05", dob: "1998-03-05" };

  it.each([
    "March 5, 1998",
    "March 05, 1998",
    "March 5 1998",
    "March 05 1998",
    "5 March 1998",
    "05 March 1998",
    "Mar 5, 1998",
    "Mar 05, 1998",
    "Mar 5 1998",
    "5 Mar 1998",
    "05 Mar 1998",
  ])("redacts %s", (written) => {
    expect(redactVeteranIdentifiers(`born ${written}`, dob5, [])).toBe(
      "born [REDACTED]",
    );
  });

  it("does not take a longer day number for the saved day", () => {
    const text = "Seen 15 March 1998, 25 Mar 1998 and March 15, 1998.";
    expect(redactVeteranIdentifiers(text, dob5, [])).toBe(text);
  });

  it("does not remove the same day in another month or year", () => {
    const text = "Seen April 5, 1998, 5 March 1999 and March 5, 1997.";
    expect(redactVeteranIdentifiers(text, dob5, [])).toBe(text);
  });

  it("redacts a two-digit saved day in every shape", () => {
    for (const written of ["March 15 1998", "Mar 15 1998", "15 March 1998"]) {
      expect(redactVeteranIdentifiers(`born ${written}`, personal, [])).toBe(
        "born [REDACTED]",
      );
    }
  });
});

describe("redactVeteranIdentifiers: ordinals, Sept, a period after the month, no space after the comma", () => {
  const dob5 = { dateOfBirth: "1998-03-05", dob: "1998-03-05" };
  const dobSept = { dateOfBirth: "1998-09-02", dob: "1998-09-02" };
  const dob21 = { dateOfBirth: "1998-03-21", dob: "1998-03-21" };
  const dob11 = { dateOfBirth: "1998-03-11", dob: "1998-03-11" };

  it.each([
    [dob5, "March 5th, 1998"],
    [dob5, "5th March 1998"],
    [dob5, "March 5th 1998"],
    [dob5, "5th Mar 1998"],
    [dob5, "Mar. 5, 1998"],
    [dob5, "Mar. 05, 1998"],
    [dob5, "5 Mar. 1998"],
    [dob5, "Mar. 5th, 1998"],
    [dob5, "March 5,1998"],
    [dob5, "Mar 5,1998"],
    [dob5, "Mar. 5,1998"],
    [dobSept, "Sept 2, 1998"],
    [dobSept, "Sept. 2, 1998"],
    [dobSept, "2 Sept 1998"],
    [dobSept, "September 2nd, 1998"],
    [dobSept, "2nd September 1998"],
    [dobSept, "Sept 2nd,1998"],
    [dob21, "March 21st, 1998"],
    [dob21, "21st March 1998"],
    [dob11, "March 11th, 1998"],
    [dob11, "11th March 1998"],
  ])("redacts %s written as %s", (personal, written) => {
    expect(redactVeteranIdentifiers(`born ${written}`, personal, [])).toBe(
      "born [REDACTED]",
    );
  });

  it("does not take another day, month or year for the saved date", () => {
    const text =
      "Seen March 15th, 1998, 15th March 1998, Mar. 15, 1998, March 25th 1998, " +
      "Sept 5, 1999, Sept. 5, 1998 and April 5th, 1998.";
    expect(redactVeteranIdentifiers(text, dob5, [])).toBe(text);
  });

  it("does not take September 12th or March 1st for another saved day", () => {
    const text = "Seen Sept 12, 1998, 12th September 1998 and March 1st, 1998.";
    expect(redactVeteranIdentifiers(text, dobSept, [])).toBe(text);
  });
});
