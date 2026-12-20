/**
 * The feedback forms keep working on awkward input and tell the truth about
 * what the email holds: emoji at the subject cut, half characters, a scrubbed
 * subject shown to the person, every Bug Squasher checkbox off, one report ID
 * across back and edit, the saved-ideas column, and the Spanish text.
 * Only storage is faked; components and builders are the real ones.
 */
import { StrictMode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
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
import { saveBugReport } from "../utils/bugReportStorage";
import { saveFeatureRequest } from "../utils/featureRequestStorage";

const EMOJI = "\u{1F600}";
const LONE_HALF = "\uD83D";
const hasLoneHalf = (text) =>
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(
    text,
  );

const inApp = (ui) => <LanguageProvider>{ui}</LanguageProvider>;
const openEmailLink = () => screen.getByRole("link", { name: /open email/i });
const linkParts = () => {
  const url = new URL(openEmailLink().getAttribute("href"));
  return {
    subject: url.searchParams.get("subject"),
    body: url.searchParams.get("body"),
  };
};
const previewSubject = () =>
  screen.getByLabelText(/subject line of your email/i);
const previewBody = () => screen.getByLabelText(/full text of your email/i);

const preventMailtoNavigation = (event) => {
  if (event.target.closest?.('a[href^="mailto:"]')) event.preventDefault();
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  document.addEventListener("click", preventMailtoNavigation);
});
afterEach(() => {
  document.removeEventListener("click", preventMailtoNavigation);
});

const IDEA =
  "A dark mode for every printed PDF so the pages are easier on my eyes at night.";

function fillFeature({ title = "Dark mode for PDFs", description = IDEA }) {
  render(inApp(<FeatureRequest onClose={() => {}} appState={{}} />));
  fireEvent.change(screen.getByLabelText(/Feature Category/i), {
    target: { value: "ENHANCEMENT" },
  });
  fireEvent.click(screen.getByRole("button", { name: /Medium Priority/i }));
  fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
  fireEvent.change(screen.getByLabelText(/Feature Title/i), {
    target: { value: title },
  });
  fireEvent.change(screen.getByLabelText(/Describe Your Idea/i), {
    target: { value: description },
  });
  fireEvent.click(screen.getByRole("button", { name: /Generate Request/i }));
}

const WHAT = "The PDF button does nothing when I press it twice.";

function reachBugStep2(appState = {}) {
  render(inApp(<BugSquasher onClose={() => {}} appState={appState} />));
  fireEvent.change(screen.getByLabelText(/Which module were you using/i), {
    target: { value: "My Packet" },
  });
  fireEvent.click(screen.getByRole("button", { name: /Medium - Feature/i }));
  fireEvent.change(screen.getByLabelText(/Bug Category/i), {
    target: { value: "Feature Not Working" },
  });
  fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
}

function describeBug(text) {
  fireEvent.change(screen.getByLabelText(/Describe the bug/i), {
    target: { value: text },
  });
}

const prepareEmail = () =>
  fireEvent.click(screen.getByRole("button", { name: /Prepare Email/i }));

describe("all four forms with an emoji at the subject cut and half characters", () => {
  it("Feature Request: an emoji across the 120th character", () => {
    fillFeature({ title: `${"a".repeat(90)}${EMOJI}tail` });
    const { subject } = linkParts();
    expect(hasLoneHalf(subject)).toBe(false);
    expect(previewSubject().value).toBe(subject);
  });

  it("Feature Request: a half character in the description", () => {
    fillFeature({ description: `${IDEA} ${LONE_HALF} more` });
    expect(hasLoneHalf(linkParts().body)).toBe(false);
    expect(hasLoneHalf(previewBody().value)).toBe(false);
  });

  it("Bug Squasher: a half character in the description", () => {
    reachBugStep2();
    describeBug(`${WHAT} ${LONE_HALF} more`);
    prepareEmail();
    expect(hasLoneHalf(linkParts().body)).toBe(false);
    expect(hasLoneHalf(previewBody().value)).toBe(false);
  });

  it("Community Roadmap: an emoji across the 120th character", () => {
    render(inApp(<CommunityRoadmap onClose={() => {}} />));
    fireEvent.click(
      screen.getAllByRole("button", { name: /suggest a feature/i })[0],
    );
    fireEvent.change(screen.getByLabelText(/Feature Title/i), {
      target: { value: `${"a".repeat(92)}${EMOJI}tail` },
    });
    fireEvent.change(screen.getByLabelText(/^Description/i), {
      target: { value: "A button that writes my saved claims to a file." },
    });
    expect(hasLoneHalf(linkParts().subject)).toBe(false);
  });

  it("Contact: an emoji across the 120th character", () => {
    render(inApp(<ContactUs onClose={() => {}} />));
    fireEvent.change(screen.getByLabelText(/Subject/i), {
      target: { value: `${"a".repeat(119)}${EMOJI}tail` },
    });
    fireEvent.change(screen.getByLabelText(/^Message/i), {
      target: { value: `Hello ${LONE_HALF}` },
    });
    const { subject, body } = linkParts();
    expect(hasLoneHalf(subject)).toBe(false);
    expect(hasLoneHalf(body)).toBe(false);
  });
});

describe("the subject is scrubbed and shown before the email is opened", () => {
  it("Feature Request: a number in the title does not reach the subject", () => {
    fillFeature({ title: "Fix claim 123-45-6789 export" });
    const { subject } = linkParts();
    expect(subject).not.toMatch(/123-45-6789/);
    expect(subject).toMatch(/REDACTED/);
    expect(previewSubject().value).toBe(subject);
    expect(previewSubject()).toHaveAttribute("readonly");
  });

  it("Bug Squasher: the subject line shown is the one in the link", () => {
    reachBugStep2();
    describeBug(WHAT);
    prepareEmail();
    const { subject } = linkParts();
    expect(subject).toMatch(/^\[BUG-[A-Z0-9]+\] /);
    expect(previewSubject().value).toBe(subject);
  });
});

describe("Bug Squasher with technical details left out", () => {
  const BOXES = [
    ["System Information", /SYSTEM INFORMATION/],
    ["Application State", /APPLICATION STATE/],
    ["Storage Information", /STORAGE INFORMATION/],
    ["Console Logs & Errors", /CONSOLE LOGS/],
  ];

  function untick(names) {
    names.forEach((name) =>
      fireEvent.click(screen.getByRole("checkbox", { name: new RegExp(name) })),
    );
  }

  function expectReadyEmail(text) {
    expect(openEmailLink()).toBeInTheDocument();
    expect(previewBody().value).not.toMatch(/undefined|NaN|\[object/);
    expect(previewBody().value).toContain(text);
    expect(linkParts().body).not.toMatch(/undefined/);
  }

  it.each(BOXES)("works with only %s unticked", (name, heading) => {
    reachBugStep2();
    describeBug(WHAT);
    untick([name]);
    prepareEmail();
    expectReadyEmail(WHAT);
    expect(previewBody().value).toMatch(heading);
    expect(previewBody().value).toMatch(/left out/i);
  });

  it("works with all four unticked", () => {
    reachBugStep2();
    describeBug(WHAT);
    untick(BOXES.map(([name]) => name));
    prepareEmail();
    expectReadyEmail(WHAT);
    expect(previewBody().value.match(/left out/gi)).toHaveLength(4);
    expect(previewBody().value).not.toMatch(/No console messages captured/);
  });
});

describe("one report ID and the final text across back, edit and regenerate", () => {
  it("Bug Squasher keeps the same ID and saves the last version", async () => {
    reachBugStep2();
    describeBug(WHAT);
    prepareEmail();
    const firstId = previewBody().value.match(/Report ID: (BUG-[A-Z0-9]+)/)[1];
    fireEvent.click(openEmailLink());
    await waitFor(() => expect(saveBugReport).toHaveBeenCalledTimes(1));
    expect(saveBugReport.mock.calls[0][0].report_id).toBe(firstId);

    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    describeBug("The PDF button does nothing, and the page also freezes.");
    prepareEmail();
    const secondId = previewBody().value.match(/Report ID: (BUG-[A-Z0-9]+)/)[1];
    expect(secondId).toBe(firstId);
    expect(linkParts().subject).toContain(firstId);
    expect(linkParts().body).toContain(firstId);

    fireEvent.click(openEmailLink());
    await waitFor(() => expect(saveBugReport).toHaveBeenCalledTimes(2));
    const last = saveBugReport.mock.calls[1][0];
    expect(last.report_id).toBe(firstId);
    expect(last.userDescription).toMatch(/page also freezes/);
  });

  it("Feature Request saves the last version under the same ID", async () => {
    fillFeature({});
    fireEvent.click(openEmailLink());
    await waitFor(() => expect(saveFeatureRequest).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    fireEvent.change(screen.getByLabelText(/Describe Your Idea/i), {
      target: { value: `${IDEA} It should also work for the packet cover.` },
    });
    fireEvent.click(screen.getByRole("button", { name: /Generate Request/i }));
    expect(previewBody().value).toContain("Request ID: FR-TEST1");
    fireEvent.click(openEmailLink());
    await waitFor(() => expect(saveFeatureRequest).toHaveBeenCalledTimes(2));
    const last = saveFeatureRequest.mock.calls[1][0];
    expect(last.request_id).toBe("FR-TEST1");
    expect(last.description).toMatch(/packet cover/);
  });
});

describe("the Community Roadmap column of earlier ideas", () => {
  const SAVED = {
    id: "user-1",
    title: "Saved idea from before",
    description: "An idea written in this app before ideas went by email.",
    category: "Tools",
    status: "requested",
    votes: 0,
  };

  it("is called ideas saved on this device and keeps the idea", () => {
    localStorage.setItem(
      "vetrate_roadmap_submissions",
      JSON.stringify([SAVED]),
    );
    render(inApp(<CommunityRoadmap onClose={() => {}} />));
    expect(
      screen.getByRole("heading", { name: /ideas saved on this device/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("Saved idea from before")).toBeInTheDocument();
    expect(screen.queryByText(/Community Requests/i)).toBeNull();
    expect(
      JSON.parse(localStorage.getItem("vetrate_roadmap_submissions")),
    ).toEqual([SAVED]);
  });

  it("lists a saved idea once even when the page loads it twice", () => {
    localStorage.setItem(
      "vetrate_roadmap_submissions",
      JSON.stringify([SAVED]),
    );
    render(
      <StrictMode>{inApp(<CommunityRoadmap onClose={() => {}} />)}</StrictMode>,
    );
    expect(screen.getAllByText("Saved idea from before")).toHaveLength(1);
  });

  it("is not shown when there are no saved ideas", () => {
    render(inApp(<CommunityRoadmap onClose={() => {}} />));
    expect(screen.queryByText(/saved on this device/i)).toBeNull();
    expect(screen.queryByText(/Community Requests/i)).toBeNull();
    expect(screen.queryByText(/Be the first/i)).toBeNull();
  });
});

describe("Spanish", () => {
  it("shows the email controls and hints in Spanish", () => {
    localStorage.setItem("vetrate_language", "es");
    render(inApp(<ContactUs onClose={() => {}} />));
    expect(
      screen.getByRole("button", { name: /abrir correo/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /copiar mensaje/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/open email/i)).toBeNull();
    expect(screen.queryByText(/copy message/i)).toBeNull();
  });
});
