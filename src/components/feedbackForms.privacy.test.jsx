/**
 * What the four feedback forms let out. Every free-text field gets a social
 * security number, VA file number, phone number, email address, birth dates and
 * a street address; none may be in the preview, the link or the copied text.
 * Nothing is saved on the device, and the screen says what is removed and that
 * names are not. Only storage is faked; components and builders are real.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("../utils/featureRequestStorage", () => ({
  saveFeatureRequest: vi.fn().mockResolvedValue(undefined),
  saveFeatureToLocalStorage: vi.fn(),
  generateFeatureId: () => "FR-TEST1",
}));
vi.mock("../utils/bugReportStorage", () => ({
  saveBugReport: vi.fn().mockResolvedValue(undefined),
  saveToLocalStorage: vi.fn(),
}));
vi.mock("../utils/veteranProfile", () => ({ getVeteranProfile: () => ({}) }));

import { LanguageProvider } from "../contexts/LanguageContext";
import FeatureRequest from "./FeatureRequest";
import BugSquasher from "./BugSquasher";
import CommunityRoadmap from "./CommunityRoadmap";
import ContactUs from "./ContactUs";
import FeedbackEmailActions from "./common/FeedbackEmailActions";
import { saveBugReport } from "../utils/bugReportStorage";
import { saveFeatureRequest } from "../utils/featureRequestStorage";

const FRAGMENTS = [
  "123-45-6789",
  "87654321",
  "555-0142",
  "pat.sample",
  "March 15, 1984",
  "03/15/1984",
  "1984-04-16",
  "Elm Street",
];
const PII_TEXT =
  "SSN 123-45-6789, VA file number 87654321, phone (503) 555-0142, email pat.sample@mail.test, born March 15, 1984 (also 03/15/1984 and 1984-04-16), lives at 1234 Elm Street";
const REPLY = "reply.person@mail.test";

const inApp = (ui) => <LanguageProvider>{ui}</LanguageProvider>;
const openEmailLink = () => screen.getByRole("link", { name: /open email/i });
const previewSubject = () =>
  screen.getByLabelText(/subject line of your email/i);
const previewBody = () => screen.getByLabelText(/full text of your email/i);
const field = (id, value) =>
  fireEvent.change(document.getElementById(id), { target: { value } });

const preventMailtoNavigation = (event) => {
  if (event.target.closest?.('a[href^="mailto:"]')) event.preventDefault();
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  document.addEventListener("click", preventMailtoNavigation);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    configurable: true,
  });
});
afterEach(() => {
  document.removeEventListener("click", preventMailtoNavigation);
  delete navigator.clipboard;
});

async function everythingTheEmailHolds() {
  const url = new URL(openEmailLink().getAttribute("href"));
  fireEvent.click(screen.getByRole("button", { name: /copy message/i }));
  await waitFor(() =>
    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1),
  );
  return {
    preview: `${previewSubject().value}\n${previewBody().value}`,
    link: `${url.searchParams.get("subject")}\n${url.searchParams.get("body")}`,
    copied: navigator.clipboard.writeText.mock.calls[0][0],
  };
}

function expectNoPersonalNumbers(held) {
  for (const [where, text] of Object.entries(held)) {
    for (const fragment of FRAGMENTS) {
      expect(text, `${where} holds ${fragment}`).not.toContain(fragment);
    }
  }
}

describe("body and subject scrubbing in all four forms", () => {
  it("Feature Request: every free-text field", async () => {
    render(inApp(<FeatureRequest onClose={() => {}} appState={{}} />));
    fireEvent.change(screen.getByLabelText(/Feature Category/i), {
      target: { value: "ENHANCEMENT" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Medium Priority/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
    field("feature-request-title-input", `Title ${PII_TEXT}`);
    field("feature-request-description", `Description ${PII_TEXT}`);
    field("feature-request-problem", `Problem ${PII_TEXT}`);
    field("feature-request-solution", `Solution ${PII_TEXT}`);
    field("feature-request-alternatives", `Alternatives ${PII_TEXT}`);
    field("feature-request-context", `Context ${PII_TEXT}`);
    field("feature-request-email", REPLY);
    fireEvent.click(screen.getByRole("button", { name: /Generate Request/i }));
    const held = await everythingTheEmailHolds();
    expectNoPersonalNumbers(held);
    expect(held.preview).toContain("Description");
    for (const text of Object.values(held)) expect(text).toContain(REPLY);
  });

  it("Bug Squasher: every free-text field", async () => {
    render(inApp(<BugSquasher onClose={() => {}} appState={{}} />));
    fireEvent.change(screen.getByLabelText(/Which module were you using/i), {
      target: { value: "My Packet" },
    });
    field("bug-squasher-diagnostic-code", `DC ${PII_TEXT}`);
    fireEvent.click(screen.getByRole("button", { name: /Medium - Feature/i }));
    fireEvent.change(screen.getByLabelText(/Bug Category/i), {
      target: { value: "Feature Not Working" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
    field("bug-squasher-description", `Description ${PII_TEXT}`);
    field("bug-squasher-steps", `Steps ${PII_TEXT}`);
    field("bug-squasher-expected", `Expected ${PII_TEXT}`);
    field("bug-squasher-actual", `Actual ${PII_TEXT}`);
    field("bug-squasher-context", `Context ${PII_TEXT}`);
    field("bug-squasher-reply-email", REPLY);
    fireEvent.click(screen.getByRole("button", { name: /Prepare Email/i }));
    const held = await everythingTheEmailHolds();
    expectNoPersonalNumbers(held);
    expect(held.preview).toContain("Description");
    for (const text of Object.values(held)) expect(text).toContain(REPLY);
  });

  it("Contact Us: name, subject and message", async () => {
    render(inApp(<ContactUs onClose={() => {}} />));
    fireEvent.change(screen.getByLabelText(/Your Name/i), {
      target: { value: `Pat ${PII_TEXT}` },
    });
    fireEvent.change(screen.getByLabelText(/Your Email/i), {
      target: { value: REPLY },
    });
    fireEvent.change(screen.getByLabelText(/Subject/i), {
      target: { value: `Subject ${PII_TEXT}` },
    });
    fireEvent.change(screen.getByLabelText(/^Message/i), {
      target: { value: `Message ${PII_TEXT}` },
    });
    const held = await everythingTheEmailHolds();
    expectNoPersonalNumbers(held);
    expect(held.preview).toContain("Message");
    for (const text of Object.values(held)) expect(text).toContain(REPLY);
  });

  it("Community Roadmap: title and description", async () => {
    render(inApp(<CommunityRoadmap onClose={() => {}} />));
    fireEvent.click(
      screen.getAllByRole("button", { name: /suggest a feature/i })[0],
    );
    field("roadmap-idea-title", `Title ${PII_TEXT}`);
    field("roadmap-idea-description", `Description ${PII_TEXT}`);
    const held = await everythingTheEmailHolds();
    expectNoPersonalNumbers(held);
    expect(held.preview).toContain("Description");
  });
});

describe("Contact Us and Community Roadmap show what goes in the email", () => {
  it("Contact Us shows the subject and text, equal to the link", () => {
    render(inApp(<ContactUs onClose={() => {}} />));
    fireEvent.change(screen.getByLabelText(/Subject/i), {
      target: { value: "Question about rating criteria" },
    });
    fireEvent.change(screen.getByLabelText(/^Message/i), {
      target: { value: "Where do I find the 2026 rate tables?" },
    });
    const url = new URL(openEmailLink().getAttribute("href"));
    expect(previewSubject().value).toBe(url.searchParams.get("subject"));
    expect(previewBody().value).toBe(
      url.searchParams.get("body").replace(/\r\n/g, "\n"),
    );
  });

  it("Community Roadmap shows the subject and text, equal to the link", () => {
    render(inApp(<CommunityRoadmap onClose={() => {}} />));
    fireEvent.click(
      screen.getAllByRole("button", { name: /suggest a feature/i })[0],
    );
    field("roadmap-idea-title", "Export my saved claims to a spreadsheet");
    field(
      "roadmap-idea-description",
      "A button that writes my saved claims to a spreadsheet file.",
    );
    const url = new URL(openEmailLink().getAttribute("href"));
    expect(previewSubject().value).toBe(url.searchParams.get("subject"));
    expect(previewBody().value).toBe(
      url.searchParams.get("body").replace(/\r\n/g, "\n"),
    );
  });

  it("the Roadmap notice no longer claims there is no personal information", () => {
    render(inApp(<CommunityRoadmap onClose={() => {}} />));
    fireEvent.click(
      screen.getAllByRole("button", { name: /suggest a feature/i })[0],
    );
    expect(document.body.textContent).not.toMatch(/NO\s+personal information/i);
  });
});

describe("the screen says what is removed and that names are not", () => {
  const NOTE =
    /try to remove .*(social security|ssn).*can miss some.*names are never removed.*reply address.*kept.*read the text before you send/i;

  it("Contact Us", () => {
    render(inApp(<ContactUs onClose={() => {}} />));
    fireEvent.change(screen.getByLabelText(/^Message/i), {
      target: { value: "A question about the rate tables." },
    });
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it("Feature Request", () => {
    render(inApp(<FeatureRequest onClose={() => {}} appState={{}} />));
    fireEvent.change(screen.getByLabelText(/Feature Category/i), {
      target: { value: "ENHANCEMENT" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Medium Priority/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
    field("feature-request-title-input", "Dark mode for PDFs");
    field(
      "feature-request-description",
      "A dark mode for every printed PDF so the pages are easier at night.",
    );
    fireEvent.click(screen.getByRole("button", { name: /Generate Request/i }));
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it("Community Roadmap says it only tries, and can miss some", () => {
    render(inApp(<CommunityRoadmap onClose={() => {}} />));
    fireEvent.click(
      screen.getAllByRole("button", { name: /suggest a feature/i })[0],
    );
    const text = document.body.textContent.replace(/\s+/g, " ");
    expect(text).toMatch(/we try to remove numbers like social security/i);
    expect(text).toMatch(/can miss some, and names are never removed/i);
    expect(text).not.toMatch(/are removed from the text/i);
  });

  it("Contact Us says the reply address typed in Your Email stays", () => {
    render(inApp(<ContactUs onClose={() => {}} />));
    const note = screen.getByText(/added at the top of the email text/i);
    expect(note).toBeInTheDocument();
    expect(note.previousElementSibling).toBe(document.getElementById("email"));
  });

  it("no language states a flat removal", async () => {
    const { APP_TRANSLATIONS } = await import("../i18n/translations");
    const en = APP_TRANSLATIONS.feedbackEmail.scrubNote.en;
    expect(en).not.toMatch(/\bit removes\b/i);
    for (const lang of ["es", "tl", "vi", "ko"]) {
      const text = APP_TRANSLATIONS.feedbackEmail.scrubNote[lang];
      expect(text).toBeTruthy();
      expect(text).not.toBe(en);
    }
  });

  it("is in all five languages", async () => {
    const { APP_TRANSLATIONS } = await import("../i18n/translations");
    for (const lang of ["en", "es", "tl", "vi", "ko"]) {
      expect(APP_TRANSLATIONS.feedbackEmail.scrubNote[lang]).toBeTruthy();
    }
  });
});

describe("nothing is saved on the device", () => {
  it("Feature Request offers no save option and saves nothing", async () => {
    render(inApp(<FeatureRequest onClose={() => {}} appState={{}} />));
    fireEvent.change(screen.getByLabelText(/Feature Category/i), {
      target: { value: "ENHANCEMENT" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Medium Priority/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
    expect(
      screen.queryByRole("checkbox", { name: /my tickets|copy/i }),
    ).toBeNull();
    expect(document.body.textContent).not.toMatch(
      /my packet|my tickets|saved to/i,
    );
    field("feature-request-title-input", "Dark mode for PDFs");
    field(
      "feature-request-description",
      "A dark mode for every printed PDF so the pages are easier at night.",
    );
    fireEvent.click(screen.getByRole("button", { name: /Generate Request/i }));
    fireEvent.click(openEmailLink());
    await Promise.resolve();
    expect(saveFeatureRequest).not.toHaveBeenCalled();
  });

  it("Bug Squasher offers no save option and saves nothing", async () => {
    render(inApp(<BugSquasher onClose={() => {}} appState={{}} />));
    fireEvent.change(screen.getByLabelText(/Which module were you using/i), {
      target: { value: "My Packet" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Medium - Feature/i }));
    fireEvent.change(screen.getByLabelText(/Bug Category/i), {
      target: { value: "Feature Not Working" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
    expect(
      screen.queryByRole("checkbox", { name: /my tickets|copy/i }),
    ).toBeNull();
    expect(document.body.textContent).not.toMatch(
      /keep a copy|my tickets|in your my packet/i,
    );
    field("bug-squasher-description", "The PDF button does nothing.");
    fireEvent.click(screen.getByRole("button", { name: /Prepare Email/i }));
    fireEvent.click(openEmailLink());
    await Promise.resolve();
    expect(saveBugReport).not.toHaveBeenCalled();
  });
});

describe("a long message", () => {
  const LONG = `A dark mode for every printed PDF. ${"More detail about the idea. ".repeat(120)}`;

  function reachContact(message) {
    render(inApp(<ContactUs onClose={() => {}} />));
    fireEvent.change(screen.getByLabelText(/Your Email/i), {
      target: { value: REPLY },
    });
    fireEvent.change(screen.getByLabelText(/^Message/i), {
      target: { value: message },
    });
  }

  it("is not described as exactly what goes in the email", () => {
    reachContact(LONG);
    expect(
      screen.getByText(/as much of the text below as fits/i),
    ).toBeVisible();
    expect(screen.queryByText(/are exactly what will go/i)).toBeNull();
  });

  it("is described as exactly what goes in the email when it fits", () => {
    reachContact("A short question about the rate tables.");
    expect(
      screen.getByText(/exactly what will go in the email/i),
    ).toBeVisible();
    expect(screen.queryByText(/as much of the text below as fits/i)).toBeNull();
  });

  it("keeps the reply address in the link even when the text is cut", () => {
    reachContact(LONG);
    const body = new URL(openEmailLink().getAttribute("href")).searchParams.get(
      "body",
    );
    expect(
      body.replace(/\r\n/g, "\n").startsWith(`Reply email: ${REPLY}`),
    ).toBe(true);
    expect(body).toMatch(/cut short/i);
  });

  it("puts the same cut subject in the copied text as in the link", async () => {
    render(inApp(<ContactUs onClose={() => {}} />));
    fireEvent.change(screen.getByLabelText(/Subject/i), {
      target: { value: `${"s".repeat(150)} end` },
    });
    fireEvent.change(screen.getByLabelText(/^Message/i), {
      target: { value: "A short question." },
    });
    const linkSubject = new URL(
      openEmailLink().getAttribute("href"),
    ).searchParams.get("subject");
    fireEvent.click(screen.getByRole("button", { name: /copy message/i }));
    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalled(),
    );
    const copied = navigator.clipboard.writeText.mock.calls[0][0];
    expect(copied.split("\n")[1]).toBe(`Subject: ${linkSubject}`);
    expect(linkSubject).toHaveLength(120);
  });
});

describe("an ordinary Bug Squasher report fits in the link", () => {
  it("is not cut with a real browser's long user agent", () => {
    Object.defineProperty(navigator, "userAgent", {
      value:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      configurable: true,
    });
    render(inApp(<BugSquasher onClose={() => {}} appState={{}} />));
    fireEvent.change(screen.getByLabelText(/Which module were you using/i), {
      target: { value: "My Packet" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Medium - Feature/i }));
    fireEvent.change(screen.getByLabelText(/Bug Category/i), {
      target: { value: "Feature Not Working" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
    field(
      "bug-squasher-description",
      "When I click Save to Packet on the Sleep Apnea condition nothing happens and the button does not respond at all, even after I reload the page.",
    );
    field("bug-squasher-steps", "1. Open Sleep Apnea 2. Click Save to Packet");
    field("bug-squasher-reply-email", REPLY);
    fireEvent.click(screen.getByRole("button", { name: /Prepare Email/i }));
    const href = openEmailLink().getAttribute("href");
    expect(href.length).toBeLessThanOrEqual(1800);
    expect(screen.queryByText(/too long for an email link/i)).toBeNull();
    expect(
      screen.getByText(/exactly what will go in the email/i),
    ).toBeVisible();
    expect(previewBody().value).not.toMatch(/END OF BUG REPORT|\u2022/);
    delete navigator.userAgent;
  });
});

describe("readable and honest controls", () => {
  it("the Copy message button uses no hover colour the dark theme overrides", () => {
    const css = readFileSync("src/index.css", "utf8");
    const overridden = [
      ...css.matchAll(/html\.dark \.(hover\\:bg-[\w-]+(?:\\\/\d+)?):hover/g),
    ].map((m) => m[1].replace(/\\/g, ""));
    expect(overridden).toContain("hover:bg-gray-100");
    render(inApp(<FeedbackEmailActions subject="s" body="b" />));
    const classes = screen
      .getByRole("button", { name: /copy message/i })
      .className.split(/\s+/);
    expect(classes.filter((c) => overridden.includes(c))).toEqual([]);
  });

  it("the GitHub links in Contact Us are underlined, not only coloured", () => {
    render(inApp(<ContactUs onClose={() => {}} />));
    for (const link of [
      screen.getByRole("link", { name: /github issues page/i }),
      screen.getByRole("link", { name: /github\.com\/ajohnsonnow/i }),
    ]) {
      expect(link.className.split(/\s+/)).toContain("underline");
    }
  });
});
