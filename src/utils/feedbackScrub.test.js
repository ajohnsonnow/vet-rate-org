/**
 * One scrub for all four feedback forms. Every form passes its subject and
 * text through prepareFeedbackEmail, so these cases are the contract: the
 * identifiers a veteran might type are removed, ordinary dates and versions
 * stay, and a reply address typed in its own field is kept on purpose.
 */
import { describe, it, expect } from "vitest";
import { scrubFeedbackText, prepareFeedbackEmail } from "./feedbackScrub";

describe("scrubFeedbackText removes", () => {
  const MUST_GO = [
    ["a dashed SSN", "My SSN is 123-45-6789 ok", "123-45-6789"],
    ["a spaced SSN", "SSN: 123 45 6789", "123 45 6789"],
    ["a bare SSN", "ssn 123456789", "123456789"],
    ["a VA file number", "VA file number is C-12345678.", "12345678"],
    ["a labelled claim number", "claim # 987654321", "987654321"],
    ["a bracketed phone", "call me at (503) 555-0142", "555-0142"],
    ["a dotted phone", "call 503.555.0142 after noon", "555.0142"],
    ["a plus-one phone", "+1-503-555-0142", "555-0142"],
    ["an email address", "mail pat.example@mail.test please", "pat.example"],
    ["a US birth date", "I was born 03/15/1984", "1984"],
    ["a short-year birth date", "3-15-84 is my birthday", "3-15-84"],
    ["a long-form birth date", "I was born March 15, 1984.", "1984"],
    ["a day-first date", "born 15 March 1984", "1984"],
    ["an abbreviated date", "Mar 15 1984", "1984"],
    ["a month-name date on its own", "March 15, 1984", "1984"],
    ["an ISO birth date", "1984-04-16", "1984-04-16"],
    ["an ISO date with slashes", "1984/04/16", "1984/04/16"],
    ["a dotted date", "15.03.1984", "1984"],
    ["a labelled ISO date", "my birthday is 1984-04-16", "1984-04-16"],
    [
      "a street address",
      "I live at 1234 Elm Street, Portland, OR 97201",
      "Elm",
    ],
    ["a street with a unit", "4500 SW 5th Ave Suite 200", "Ave"],
    ["a PO box", "P.O. Box 4455", "4455"],
  ];

  it.each(MUST_GO)("%s", (_name, input, fragment) => {
    const out = scrubFeedbackText(input);
    expect(out).not.toContain(fragment);
    expect(out).toMatch(/\[REDACTED/);
  });
});

describe("scrubFeedbackText keeps", () => {
  const MUST_STAY = [
    "since 2025-11-02 the export fails",
    "Updated 2026-12-19 and still broken",
    "version 2.14.3 of the app",
    "v2026.12.1 build 7",
    "Chrome 120.0.0.0 on Windows",
    "Request ID: FEAT-ABCD1234",
    "Report ID: BUG-MXVEO79G",
    "Timestamp: 2026-12-19T21:49:00.000Z",
    "The Planned column is empty",
  ];

  it.each(MUST_STAY)("%s", (input) => {
    expect(scrubFeedbackText(input)).toBe(input);
  });

  it("keeps names, which it cannot tell from other words", () => {
    expect(scrubFeedbackText("Pat Example wrote this")).toBe(
      "Pat Example wrote this",
    );
  });
});

describe("prepareFeedbackEmail", () => {
  it("scrubs the subject and the body", () => {
    const mail = prepareFeedbackEmail({
      subject: "Claim 123-45-6789 export",
      body: "Call (503) 555-0142 about 1984-04-16",
    });
    expect(mail.subject).not.toContain("123-45-6789");
    expect(mail.body).not.toContain("555-0142");
    expect(mail.body).not.toContain("1984-04-16");
  });

  it("keeps a reply address typed in its own field, as the first line", () => {
    const mail = prepareFeedbackEmail({
      subject: "Idea",
      body: "Body text here",
      replyEmail: "  pat@mail.test ",
    });
    expect(mail.body.split("\n")[0]).toBe("Reply email: pat@mail.test");
    expect(mail.body).toContain("Body text here");
  });

  it("does not trust the reply field to hold only an address", () => {
    const mail = prepareFeedbackEmail({
      subject: "Idea",
      body: "Body text here",
      replyEmail: "123-45-6789",
    });
    expect(mail.body).not.toContain("123-45-6789");
  });

  it("adds no reply line when there is no reply address", () => {
    const mail = prepareFeedbackEmail({ subject: "Idea", body: "Body" });
    expect(mail.body).toBe("Body");
  });

  it("cuts the subject to the length the link uses", () => {
    const mail = prepareFeedbackEmail({
      subject: "x".repeat(300),
      body: "Body",
    });
    expect(mail.subject).toHaveLength(120);
  });
});
