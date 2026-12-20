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
    ["a spaced Korean-style date", "1984. 3. 15.", "1984"],
    ["a short-year month-name date", "15 Mar. 84", "Mar. 84"],
    ["a month-name date with dashes", "15-Mar-1984", "1984"],
    ["a month, day and apostrophe year", "March 15 '84", "'84"],
    ["a month, day, comma and short year", "Mar 15, 84", "15, 84"],
    ["a dotted day-first short year", "15.03.84", "15.03.84"],
    ["a Spanish date", "nacido el 15 de marzo de 1984", "1984"],
    ["a Spanish date with del", "15 de Marzo del 1984", "1984"],
    ["a Spanish month first", "marzo 15, 1984", "1984"],
    ["a Tagalog date", "ika-15 ng Marso, 1984", "1984"],
    ["a Tagalog day-first date", "15 Marso 1984", "1984"],
    ["a Tagalog month first", "Marso 15, 1984", "1984"],
    ["a Vietnamese date", "ngày 15 tháng 3 năm 1984", "1984"],
    ["a Vietnamese date with a comma", "15 tháng 3, 1984", "1984"],
    ["a Korean date", "1984년 3월 15일", "1984"],
    ["a Korean date with spaces", "1984 년 3 월 15 일", "1984"],
    ["a French date", "15 mars 1984", "1984"],
    ["a German date", "15. M\u00e4rz 1984", "1984"],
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
    "version 12.10.5 of the export",
    "build 2.11.24 and 3.4.1",
    "I waited 5 may be 20 minutes",
    "Updated Mar 15, 2026 and Dec 4 2025",
    "ngày 15 tháng 3 năm 2025",
    "15 de marzo de 2026",
    "2025년 3월 15일",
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

describe("scrubFeedbackText stays linear on hostile input", () => {
  it.each([
    "15 ",
    "15 de ",
    "March 15 ",
    "1984. 3. ",
    "15-Mar-",
    "ngày 15 tháng ",
    "1984 년 3 월 ",
    "15.03.",
  ])("%j repeated to 100k characters", (unit) => {
    const text = unit.repeat(Math.ceil(100000 / unit.length)).slice(0, 100000);
    const start = performance.now();
    scrubFeedbackText(text);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
