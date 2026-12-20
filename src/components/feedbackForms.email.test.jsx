/**
 * The four feedback forms work by email only: the send button opens a ready
 * mailto: message, the address is shown in text, Copy copies the whole message,
 * what the person typed stays in the form, and nothing says a message was sent.
 * Only storage is faked; the components, the mailto builder and the report
 * builders are the real ones.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  act,
  waitFor,
} from "@testing-library/react";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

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

import { APP_TRANSLATIONS } from "../i18n/translations";
import { LanguageProvider } from "../contexts/LanguageContext";
import FeatureRequest from "./FeatureRequest";
import BugSquasher from "./BugSquasher";
import CommunityRoadmap from "./CommunityRoadmap";
import ContactUs from "./ContactUs";
import { saveBugReport } from "../utils/bugReportStorage";

const ADDRESS = "Anth@StructuredForGrowth.com";
const SENT_CLAIM = /\b(sent|submitted|received)\b/i;

const inApp = (ui) => <LanguageProvider>{ui}</LanguageProvider>;

const parseMailto = (href) => {
  const url = new URL(href);
  return {
    to: decodeURIComponent(url.pathname),
    subject: url.searchParams.get("subject"),
    body: url.searchParams.get("body"),
  };
};

const openEmailLink = () => screen.getByRole("link", { name: /open email/i });
const copyButton = () => screen.getByRole("button", { name: /copy message/i });

const pageText = () =>
  [
    document.body.textContent,
    ...[...document.querySelectorAll("textarea")].map((el) => el.value),
  ].join("\n");

const preventMailtoNavigation = (event) => {
  if (event.target.closest?.('a[href^="mailto:"]')) event.preventDefault();
};

const setClipboard = (writeText) =>
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  document.addEventListener("click", preventMailtoNavigation);
  globalThis.fetch = vi.fn();
  setClipboard(vi.fn().mockResolvedValue(undefined));
});

afterEach(() => {
  document.removeEventListener("click", preventMailtoNavigation);
  delete navigator.clipboard;
  vi.useRealTimers();
});

function expectEmailReady() {
  const link = openEmailLink();
  expect(link.getAttribute("href")).toMatch(
    new RegExp(`^mailto:${ADDRESS}\\?subject=`),
  );
  expect(screen.getAllByText(ADDRESS).length).toBeGreaterThan(0);
  return parseMailto(link.getAttribute("href"));
}

async function expectOpenSaysReadyNotSent() {
  fireEvent.click(openEmailLink());
  const status = await screen.findByRole("status");
  await waitFor(() => expect(status.textContent).toMatch(/ready/i));
  expect(status.textContent).toMatch(/email app/i);
  expect(status.textContent).toMatch(/press send/i);
  expect(pageText()).not.toMatch(SENT_CLAIM);
  expect(globalThis.fetch).not.toHaveBeenCalled();
}

async function expectCopyAndFallback(mustContain) {
  fireEvent.click(copyButton());
  await waitFor(() =>
    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1),
  );
  const copied = navigator.clipboard.writeText.mock.calls[0][0];
  expect(copied).toContain(ADDRESS);
  mustContain.forEach((text) => expect(copied).toContain(text));

  setClipboard(vi.fn().mockRejectedValue(new Error("blocked")));
  fireEvent.click(copyButton());
  const box = await screen.findByLabelText(/message to copy by hand/i);
  expect(box.value).toBe(copied);
  expect(screen.getByRole("status").textContent).toMatch(
    /would not copy|select/i,
  );
}

describe("FeatureRequest", () => {
  const IDEA =
    "A dark mode for every printed PDF so the pages are easier on my eyes at night.";

  function reachReview(description = IDEA, appState = {}) {
    render(inApp(<FeatureRequest onClose={() => {}} appState={appState} />));
    fireEvent.change(screen.getByLabelText(/Feature Category/i), {
      target: { value: "ENHANCEMENT" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Medium Priority/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
    fireEvent.change(screen.getByLabelText(/Feature Title/i), {
      target: { value: "Dark mode for PDFs" },
    });
    fireEvent.change(screen.getByLabelText(/Describe Your Idea/i), {
      target: { value: description },
    });
    fireEvent.click(screen.getByRole("button", { name: /Generate Request/i }));
  }

  it("offers a ready email to the contact address with the text shown", () => {
    reachReview();
    const mail = expectEmailReady();
    expect(mail.subject).toContain("Dark mode for PDFs");
    expect(mail.body).toContain(IDEA);
    const shown = screen.getByLabelText(/full text of your email/i);
    expect(mail.body.replace(/\r\n/g, "\n")).toBe(shown.value);
  });

  it("does not add system details to the request", () => {
    reachReview();
    expect(screen.getByLabelText(/full text of your email/i).value).not.toMatch(
      /undefined|SYSTEM INFO/,
    );
  });

  it("names the module the app reports instead of a raw translation key", () => {
    reachReview(IDEA, { currentModule: "Disability Search" });
    const shown = screen.getByLabelText(/full text of your email/i).value;
    expect(shown).toContain("Related module: Disability Search");
  });

  it("says the email is ready, not that anything was sent", async () => {
    reachReview();
    await expectOpenSaysReadyNotSent();
  });

  it("copies the whole message and shows it when copying fails", async () => {
    reachReview();
    await expectCopyAndFallback(["Dark mode for PDFs", IDEA]);
  });

  it("keeps what was typed after the email is opened", async () => {
    reachReview();
    await expectOpenSaysReadyNotSent();
    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    expect(screen.getByLabelText(/Feature Title/i).value).toBe(
      "Dark mode for PDFs",
    );
    expect(screen.getByLabelText(/Describe Your Idea/i).value).toBe(IDEA);
  });

  it("tells the person to use Copy when the message is too long for a link", () => {
    const long = `${IDEA} ${"More detail about the idea. ".repeat(250)}`;
    reachReview(long);
    const link = openEmailLink();
    expect(link.getAttribute("href").length).toBeLessThanOrEqual(2000);
    expect(screen.getByText(/too long for an email link/i)).toBeInTheDocument();
    expect(parseMailto(link.getAttribute("href")).body).toMatch(/cut short/i);
  });
});

describe("BugSquasher", () => {
  const WHAT = "The PDF button does nothing when I press it twice.";

  function reachReview() {
    render(inApp(<BugSquasher onClose={() => {}} appState={{}} />));
    fireEvent.change(screen.getByLabelText(/Which module were you using/i), {
      target: { value: "My Packet" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Medium - Feature/i }));
    fireEvent.change(screen.getByLabelText(/Bug Category/i), {
      target: { value: "Feature Not Working" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
    fireEvent.change(screen.getByLabelText(/Describe the bug/i), {
      target: { value: WHAT },
    });
    fireEvent.click(screen.getByRole("button", { name: /Prepare Email/i }));
  }

  it("shows the full email text, diagnostics included, before it can be opened", () => {
    reachReview();
    const mail = expectEmailReady();
    const shown = screen.getByLabelText(/full text of your email/i);
    expect(shown.value).toMatch(/SYSTEM INFORMATION/);
    expect(screen.getByText(/this is the full text/i)).toBeInTheDocument();
    const inLink = mail.body
      .replace(/\r\n/g, "\n")
      .split("\n\n[This message was cut short")[0];
    expect(shown.value.startsWith(inLink)).toBe(true);
    expect(inLink).toContain(WHAT);
  });

  it("adds no saved claim details or names on its own", () => {
    localStorage.setItem(
      "vet_rate_saved_claims",
      JSON.stringify([
        {
          conditionName: "Madeupitis of the left thumb",
          status: "pending",
          parentCondition: null,
        },
      ]),
    );
    reachReview();
    const mail = expectEmailReady();
    const shown = screen.getByLabelText(/full text of your email/i).value;
    expect(shown).not.toMatch(/Madeupitis/);
    expect(mail.body).not.toMatch(/Madeupitis/);
  });

  it("says the email is ready, not that anything was sent", async () => {
    reachReview();
    await expectOpenSaysReadyNotSent();
  });

  it("copies the whole message and shows it when copying fails", async () => {
    reachReview();
    await expectCopyAndFallback([WHAT, "SYSTEM INFORMATION"]);
  });

  it("keeps a local ticket once, only when the email is opened", async () => {
    reachReview();
    expect(saveBugReport).not.toHaveBeenCalled();
    fireEvent.click(openEmailLink());
    fireEvent.click(openEmailLink());
    await waitFor(() => expect(saveBugReport).toHaveBeenCalledTimes(1));
  });

  it("keeps what was typed after the email is opened", async () => {
    reachReview();
    await expectOpenSaysReadyNotSent();
    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    expect(screen.getByLabelText(/Describe the bug/i).value).toBe(WHAT);
  });

  it("tells the person to use Copy when the report is too long for a link", () => {
    reachReview();
    expect(screen.getByText(/too long for an email link/i)).toBeInTheDocument();
    expect(openEmailLink().getAttribute("href").length).toBeLessThanOrEqual(
      2000,
    );
  });
});

describe("CommunityRoadmap idea form", () => {
  const TITLE = "Export my saved claims to a spreadsheet";
  const DESC =
    "A button that writes my saved claims to a spreadsheet file I can keep.";

  function openForm() {
    render(inApp(<CommunityRoadmap onClose={() => {}} />));
    fireEvent.click(
      screen.getAllByRole("button", { name: /suggest a feature/i })[0],
    );
  }
  function fill() {
    fireEvent.change(screen.getByLabelText(/Feature Title/i), {
      target: { value: TITLE },
    });
    fireEvent.change(screen.getByLabelText(/^Description/i), {
      target: { value: DESC },
    });
    fireEvent.change(screen.getByLabelText(/^Category/i), {
      target: { value: "Tools" },
    });
  }

  it("cannot be opened until the title and description are long enough", () => {
    openForm();
    expect(screen.queryByRole("link", { name: /open email/i })).toBeNull();
    expect(screen.getByRole("button", { name: /open email/i })).toBeDisabled();
    expect(screen.getAllByText(ADDRESS).length).toBeGreaterThan(0);
  });

  it("offers a ready email with the title, description and category", () => {
    openForm();
    fill();
    const mail = expectEmailReady();
    expect(mail.subject).toContain(TITLE);
    expect(mail.body).toContain(DESC);
    expect(mail.body).toContain("Tools");
  });

  it("says the email is ready, not that anything was sent", async () => {
    openForm();
    fill();
    await expectOpenSaysReadyNotSent();
    expect(pageText()).not.toMatch(/added to the Community Requests/i);
  });

  it("copies the whole message and shows it when copying fails", async () => {
    openForm();
    fill();
    await expectCopyAndFallback([TITLE, DESC]);
  });

  it("keeps what was typed after the email is opened", async () => {
    openForm();
    fill();
    await expectOpenSaysReadyNotSent();
    expect(screen.getByLabelText(/Feature Title/i).value).toBe(TITLE);
    expect(screen.getByLabelText(/^Description/i).value).toBe(DESC);
  });
});

describe("ContactUs", () => {
  const fill = () => {
    fireEvent.change(screen.getByLabelText(/Your Name/i), {
      target: { value: "Pat Example" },
    });
    fireEvent.change(screen.getByLabelText(/Your Email/i), {
      target: { value: "pat@example.test" },
    });
    fireEvent.change(screen.getByLabelText(/Subject/i), {
      target: { value: "Question about rating criteria" },
    });
    fireEvent.change(screen.getByLabelText(/^Message/i), {
      target: { value: "Where do I find the 2026 rate tables?\nThank you." },
    });
  };

  it("cannot be opened until there is a message", () => {
    render(inApp(<ContactUs onClose={() => {}} />));
    expect(screen.queryByRole("link", { name: /open email/i })).toBeNull();
    expect(screen.getByRole("button", { name: /open email/i })).toBeDisabled();
    expect(screen.getAllByText(ADDRESS).length).toBeGreaterThan(0);
  });

  it("offers a ready email with the name, email and message encoded", () => {
    render(inApp(<ContactUs onClose={() => {}} />));
    fill();
    const mail = expectEmailReady();
    expect(mail.subject).toBe("Question about rating criteria");
    expect(mail.body).toContain("Pat Example");
    expect(mail.body).toContain("pat@example.test");
    expect(mail.body).toContain("Where do I find the 2026 rate tables?");
  });

  it("says the email is ready, not that anything was sent", async () => {
    render(inApp(<ContactUs onClose={() => {}} />));
    fill();
    await expectOpenSaysReadyNotSent();
    expect(pageText()).not.toMatch(/get back to you|will open shortly/i);
  });

  it("copies the whole message and shows it when copying fails", async () => {
    render(inApp(<ContactUs onClose={() => {}} />));
    fill();
    await expectCopyAndFallback([
      "Question about rating criteria",
      "Pat Example",
      "Where do I find the 2026 rate tables?",
    ]);
  });

  it("keeps what was typed, also after the old two second reset", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(inApp(<ContactUs onClose={() => {}} />));
    fill();
    fireEvent.click(openEmailLink());
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByLabelText(/Your Name/i).value).toBe("Pat Example");
    expect(screen.getByLabelText(/^Message/i).value).toMatch(/2026 rate/);
  });
});

describe("no relay service and no delivery claims in the source", () => {
  const root = join(process.cwd());
  const walk = (dir) =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? walk(path) : [path];
    });
  const here = relative(root, import.meta.filename)
    .split(sep)
    .join("/");

  it("has no formsubmit.co or relay endpoint setting in src or index.html", () => {
    const files = [...walk(join(root, "src")), join(root, "index.html")]
      .filter((file) => /\.(jsx?|tsx?|html|json|css)$/.test(file))
      .filter((file) => relative(root, file).split(sep).join("/") !== here);
    const offenders = files.filter((file) =>
      /formsubmit\.co|VITE_(BUG_REPORT|FEATURE_REQUEST|ROADMAP)_ENDPOINT/i.test(
        readFileSync(file, "utf8"),
      ),
    );
    expect(offenders.map((file) => relative(root, file))).toEqual([]);
  });

  it("has no relay setting in .env.example", () => {
    expect(readFileSync(join(root, ".env.example"), "utf8")).not.toMatch(
      /formsubmit|VITE_(BUG_REPORT|FEATURE_REQUEST|ROADMAP)_ENDPOINT/i,
    );
  });

  it("does not name the placeholder security address in SECURITY.md", () => {
    expect(readFileSync(join(root, "SECURITY.md"), "utf8")).not.toMatch(
      /security@example\.com/i,
    );
  });
});

describe("feedback text in translations.js, all five languages", () => {
  const LANGUAGES = ["en", "es", "tl", "vi", "ko"];
  const SECTIONS = ["featureRequest", "contactUs"];
  // Words that say a message arrived, or promise a reply or a notice. The
  // forms only prepare an email; nothing here can know what happens next.
  const CLAIMS = {
    en: /\b(sent|submitted|received|sends directly|notified|notify|email you|get back to you|thank you)\b/i,
    es: /enviad[oa]|se envía|recibid[oa]|notificad[oa]|te enviaré|te responderemos/i,
    tl: /naipadala|ipinadala|ipinapadala|natanggap|maa-notify|i-email kita/i,
    vi: /đã gửi|gửi trực tiếp|đã nhận|được thông báo|gửi email cho bạn/i,
    ko: /전송되|전송됨|직접 전송|제출되|받았|알림을 받|이메일로 알려/,
  };
  const REMOVED = {
    featureRequest: [
      "sendDirectlyNote",
      "submitErrorMessage",
      "successTitle",
      "successMessage",
      "requestReadyMessage",
      "submittingRequest",
      "submitRequestButton",
      "nextStepReview",
      "nextStepCheckTickets",
      "nextStepEmailNotify",
      "thankYouMessage",
    ],
    contactUs: ["successTitle", "successMessage", "sendButton"],
  };

  it("says nothing was delivered and promises no reply or notice", () => {
    const offenders = [];
    for (const section of SECTIONS) {
      for (const [key, texts] of Object.entries(APP_TRANSLATIONS[section])) {
        for (const lang of LANGUAGES) {
          if (CLAIMS[lang].test(texts[lang] ?? ""))
            offenders.push(`${section}.${key}.${lang}: ${texts[lang]}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("has all five languages for the two rewritten sentences", () => {
    for (const key of ["saveToMyTicketsDesc", "emailPrivacyNote"]) {
      LANGUAGES.forEach((lang) =>
        expect(APP_TRANSLATIONS.featureRequest[key][lang]).toBeTruthy(),
      );
    }
  });

  it("no longer holds the strings no form shows", () => {
    for (const [section, keys] of Object.entries(REMOVED)) {
      keys.forEach((key) =>
        expect(APP_TRANSLATIONS[section]).not.toHaveProperty(key),
      );
    }
  });
});
