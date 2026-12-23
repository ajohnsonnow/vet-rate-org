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
