/**
 * The feedback forms only prepare an email, so every place that describes them
 * has to say that: the new strings exist in all five languages, the old ones
 * are gone, and no tracked document or public page still says a form sends,
 * submits, or points at a placeholder address.
 */
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { APP_TRANSLATIONS } from "./translations";

const LANGUAGES = ["en", "es", "tl", "vi", "ko"];
const root = process.cwd();
const ADDRESS = "Anth@StructuredForGrowth.com";

describe("feedbackEmail strings", () => {
  const KEYS = [
    "sectionLabel",
    "addressBefore",
    "addressAfter",
    "openEmail",
    "copyMessage",
    "statusOpened",
    "statusCopied",
    "statusCopyFailed",
    "longNote",
    "copyByHandLabel",
    "hintContact",
    "hintIdea",
    "fullTextLabel",
    "subjectLabel",
    "requestIntro",
    "reportIntro",
  ];

  it("has every key in all five languages", () => {
    for (const key of KEYS) {
      for (const lang of LANGUAGES) {
        expect(
          APP_TRANSLATIONS.feedbackEmail?.[key]?.[lang],
          `feedbackEmail.${key}.${lang}`,
        ).toBeTruthy();
      }
    }
  });

  it("keeps the {address} placeholder where the address is named", () => {
    for (const key of ["statusCopied", "statusCopyFailed"]) {
      for (const lang of LANGUAGES) {
        expect(APP_TRANSLATIONS.feedbackEmail[key][lang]).toContain(
          "{address}",
        );
      }
    }
  });
});

describe("Feature Request step 3 label", () => {
  it("says Review & Email in all five languages", () => {
    const label = APP_TRANSLATIONS.featureRequest.step3Label;
    expect(label.en).toBe("Review & Email");
    for (const lang of LANGUAGES) {
      expect(label[lang]).toBeTruthy();
      expect(label[lang]).not.toMatch(/submit|enviar$|isumite|gửi$|제출/i);
    }
  });
});

describe("unused Feature Request keys", () => {
  it("are gone", () => {
    for (const key of [
      "whatHappensNext",
      "requestIdLabel",
      "savedToTicketsNote",
      "copied",
      "copy",
      "anonymousNoReply",
    ]) {
      expect(APP_TRANSLATIONS.featureRequest).not.toHaveProperty(key);
    }
  });
});

describe("tracked documents and public pages", () => {
  // eslint-disable-next-line sonarjs/no-os-command-from-path -- reads the list of tracked files with the git on PATH
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root })
    .toString()
    .split("\0")
    .filter(Boolean);
  const read = (file) => readFileSync(join(root, file), "utf8");
  const isArchived = (file) => /(^|\/)archived?\//.test(file);
  const markdown = tracked.filter(
    (file) => file.endsWith(".md") && !isArchived(file),
  );

  it("finds the markdown files to check", () => {
    expect(markdown.length).toBeGreaterThan(100);
    expect(markdown).toContain("SECURITY.md");
    expect(markdown).toContain("CONTRIBUTING.md");
  });

  it("no tracked, non-archived markdown file names the placeholder address", () => {
    const offenders = markdown.filter((file) =>
      /security@example\.com/i.test(read(file)),
    );
    expect(offenders).toEqual([]);
  });

  it("SECURITY.md and CONTRIBUTING.md write the contact address out plainly", () => {
    for (const file of ["SECURITY.md", "CONTRIBUTING.md"]) {
      expect(read(file), file).toContain(ADDRESS);
    }
  });

  const WRONG =
    /send message|review (?:&|&amp;|and) submit|submit (?:the|your) (?:report|form)|fill out and submit|captured automatically|then submit it/i;
  const pages = [
    "docs/support/contact.md",
    "docs/support/index.md",
    "docs/support/reporting-bugs.md",
    "docs/support/faq.md",
    "public/faq.html",
    "public/support.html",
  ];

  it.each(pages)(
    "%s does not describe a form that sends or submits",
    (file) => {
      expect(read(file)).not.toMatch(WRONG);
    },
  );

  it.each(pages.slice(0, 3))(
    "%s says the email app opens and the person presses Send there",
    (file) => {
      expect(read(file)).toMatch(/press(?:es)? \*{0,2}send\*{0,2}/i);
    },
  );

  it.each(["public/faq.html", "public/support.html"])(
    "%s says the person presses Send in their email app",
    (file) => {
      expect(read(file)).toMatch(/press(?:es)? <strong>Send<\/strong>/i);
    },
  );
});

describe("what the forms claim", () => {
  const ANONYMOUS = /anonym|anón|ẩn danh|익명/i;

  it("no language says the optional reply email keeps the sender anonymous", () => {
    for (const lang of LANGUAGES) {
      expect(
        APP_TRANSLATIONS.featureRequest.emailPrivacyNote[lang],
      ).not.toMatch(ANONYMOUS);
    }
  });

  it("no feedback form source claims anonymity", () => {
    for (const file of [
      "src/components/BugSquasher.jsx",
      "src/components/FeatureRequest.jsx",
      "src/components/CommunityRoadmap.jsx",
      "src/components/ContactUs.jsx",
    ]) {
      expect(readFileSync(join(root, file), "utf8"), file).not.toMatch(
        ANONYMOUS,
      );
    }
  });

  it("says the page sends nothing itself, in all five languages", () => {
    const after = APP_TRANSLATIONS.feedbackEmail.addressAfter;
    expect(after.en).toContain("This page sends nothing itself");
    expect(after.en).toContain("you press Send there");
    expect(after.en).not.toMatch(/nothing leaves this page/i);
    for (const lang of LANGUAGES) expect(after[lang]).toBeTruthy();
  });

  it("has an intro for a message that fits and one for a message that is cut", () => {
    for (const kind of ["request", "report", "message"]) {
      const fits = APP_TRANSLATIONS.feedbackEmail[`${kind}Intro`];
      const cut = APP_TRANSLATIONS.feedbackEmail[`${kind}IntroCut`];
      expect(fits.en).toMatch(/exactly what will go in the email/i);
      expect(cut.en).toMatch(/as much of the text below as fits/i);
      expect(cut.en).not.toMatch(/exactly/i);
      for (const lang of LANGUAGES) {
        expect(fits[lang], `${kind}Intro.${lang}`).toBeTruthy();
        expect(cut[lang], `${kind}IntroCut.${lang}`).toBeTruthy();
      }
    }
  });

  it("no longer offers to keep a copy in My Packet or My Tickets", () => {
    for (const key of ["saveToMyTicketsLabel", "saveToMyTicketsDesc"]) {
      expect(APP_TRANSLATIONS.featureRequest).not.toHaveProperty(key);
    }
  });
});

describe("no promised reply time", () => {
  const TIME = /business days?|\b\d+\s*[-\u2013]\s*\d+\s+days?\b/i;

  it.each([
    "public/support.html",
    "public/faq.html",
    "docs/support/contact.md",
  ])("%s gives no number of days", (file) => {
    expect(readFileSync(join(root, file), "utf8")).not.toMatch(TIME);
  });
});
