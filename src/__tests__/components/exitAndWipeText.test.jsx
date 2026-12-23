/**
 * Quick Exit and the data wipe each leave things behind. A veteran who shares a
 * device has to be able to read what, so the wording is pinned here.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import AtomicWipe, {
  FULL_DATA_DELETE_CONFIRM_TEXT,
} from "../../components/AtomicWipe";
import BackupManager from "../../components/BackupManager";
import QuickExitButton from "../../components/QuickExitButton";
import VKBViewer from "../../components/VKBViewer";
import { ThemeProvider } from "../../contexts/ThemeContext";
import {
  createQuickExitButton,
  removeQuickExitButton,
} from "../../utils/safetyRedirect";
import { initializeVKB } from "../../utils/veteranKnowledgeBase";

const EXIT_NOTE =
  "Quick Exit leaves this site fast. It does not erase your saved information or downloaded files, or clear your browser history. To erase what this site saved, use Clear All Data in The Bunker, or clear this site's data and cached files in your browser settings.";

const PRIVATE_WINDOW_NOTE =
  "In Chrome and Edge, a private window throws away what the site saved there when you close all private windows; in Safari, when you close the tab. Download a backup first if you want to keep your work.";

const FILES_MAY_STAY =
  "Downloaded reference files and model files may stay in the browser until you clear this site's data and your browser's cached files in your browser settings.";

const ABSOLUTE_CLAIMS = [
  /everything/i,
  /all local data/i,
  /no trace/i,
  /Vet-Rate\.org has about you/i,
  /cached or offline data|cached files and offline|the browser cache/i,
];

const LEFT_BEHIND = [
  /files you downloaded, saved or printed/i,
  /backups in your own cloud storage/i,
  /sent to an outside service/i,
  /history and saved form entries/i,
  /wherever your browser saved them/i,
  new RegExp(FILES_MAY_STAY.replace(".", "\\.")),
];

const DELETED_KINDS = [
  /documents in my packet/i,
  /profile and service history/i,
  /timeline/i,
  /knowledge base/i,
];

function expectHonest(text) {
  for (const claim of ABSOLUTE_CLAIMS) expect(text).not.toMatch(claim);
  for (const stays of LEFT_BEHIND) expect(text).toMatch(stays);
  expect(text).toMatch(/the site's offline caches/i);
}

beforeAll(() => {
  window.matchMedia ??= (query) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  });
});

afterEach(() => {
  cleanup();
  removeQuickExitButton();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("Quick Exit says what it leaves behind", () => {
  it.each(["subtle", "visible", "floating"])(
    "the %s button describes it",
    (variant) => {
      render(<QuickExitButton variant={variant} />);

      expect(
        screen.getByRole("button", {
          name: "Quick exit - immediately leave this page",
          description: EXIT_NOTE,
        }),
      ).toHaveAttribute("title", EXIT_NOTE);
    },
  );

  it("the button shown while the app loads describes it too", () => {
    expect(createQuickExitButton().title).toBe(
      `${EXIT_NOTE} You can also press Escape 3 times.`,
    );
  });

  it("The Bunker shows it on screen", () => {
    render(
      <ThemeProvider>
        <BackupManager onClose={() => {}} />
      </ThemeProvider>,
    );

    const note = screen.getByTestId("leaving-and-erasing");
    expect(note).toHaveTextContent(
      "Quick Exit leaves this site fast, but it does not erase your saved information or downloaded files, or clear your browser history. Other tabs open on this site stay open.",
    );
    expect(note).toHaveTextContent(
      "Clear All Data erases what this site saved in this browser.",
    );
    expect(note).toHaveTextContent(FILES_MAY_STAY);
    expect(note).toHaveTextContent(PRIVATE_WINDOW_NOTE);
    expect(note).not.toHaveTextContent(/firefox/i);
  });

  it("the manual says it", () => {
    const manual = readFileSync(
      join(process.cwd(), "src/components/UserManual.jsx"),
      "utf8",
    );
    expect(manual).toContain("### Quick Exit");
    expect(manual).toContain(
      "It does not erase your saved information or downloaded files",
    );
    expect(manual).not.toContain("Remove everything the app saved");
    expect(manual).toContain(PRIVATE_WINDOW_NOTE);
    expect(manual).toContain(FILES_MAY_STAY);
    expect(manual).toContain("wherever your browser saved them");
    // The constants must also be used in the manual's content, not only defined.
    expect(manual).toMatch(/stay open\. \$\{PRIVATE_WINDOW_NOTE\}/);
    expect(manual).toMatch(/- \$\{FILES_MAY_STAY\}/);
  });
});

describe("the data wipe says what stays", () => {
  it("in the shared confirm text", () => {
    expectHonest(FULL_DATA_DELETE_CONFIRM_TEXT);
  });

  it("in the Atomic Wipe buttons and confirm dialog", () => {
    render(
      <ThemeProvider>
        <AtomicWipe />
        <AtomicWipe compact />
      </ThemeProvider>,
    );
    screen.getByRole("button", {
      name: "Clear Data - permanently erase the data this site saved in this browser",
    });
    const trigger = screen.getByRole("button", {
      name: "Atomic Wipe - permanently erase the data this site saved in this browser",
    });
    expect(trigger).not.toHaveTextContent(/all local data/i);

    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "ATOMIC WIPE" });

    expectHonest(dialog.textContent);
    const deleted = within(dialog).getByRole("list");
    for (const kind of DELETED_KINDS) {
      expect(deleted).toHaveTextContent(kind);
    }
    within(dialog).getByRole("button", { name: /confirm wipe/i });
  });

  it("in the Knowledge Base viewer's Clear All Data confirm", async () => {
    localStorage.setItem(
      "vet_rate_veteran_profile",
      JSON.stringify(initializeVKB().personal),
    );
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<VKBViewer isOpen onClose={() => {}} />);

    fireEvent.click(
      await screen.findByRole("button", { name: /clear all data/i }),
    );

    expect(confirm).toHaveBeenCalledWith(
      `${FULL_DATA_DELETE_CONFIRM_TEXT} Continue?`,
    );
  });
});

describe("the published pages say what stays", () => {
  const page = (path) =>
    readFileSync(join(process.cwd(), "docs", path), "utf8");

  it.each([
    [
      "resources-tools/atomic-wipe.md",
      /all local|leave no trace|completely clean|All saved|All preferences/i,
    ],
    ["resources-tools/backup-manager.md", /deletes everything|full delete/i],
    ["resources-tools/index.md", /all local|one-click panic/i],
    [
      "settings/data-management.md",
      /deletes everything|listing everything|full delete|delete all your data/i,
    ],
    ["settings/index.md", /all stored data/i],
    ["privacy/data-privacy.md", /delete all your data/i],
    ["privacy/index.md", /all stored data/i],
  ])("%s makes no absolute claim", (path, oldClaim) => {
    expect(page(path)).not.toMatch(oldClaim);
  });

  it.each(["resources-tools/atomic-wipe.md", "resources-tools/vkb-viewer.md"])(
    "%s names the offline caches and what may stay in the browser",
    (path) => {
      expect(page(path)).toMatch(/the site's offline caches/i);
      expect(page(path)).toContain(FILES_MAY_STAY.slice(0, -1));
      expect(page(path)).not.toMatch(/the browser cache|cached\/offline/i);
    },
  );

  it.each([
    ["settings/data-management.md", "Cached images and files"],
    ["privacy/data-privacy.md", "your browser's cached files"],
  ])("%s names both steps for clearing the browser", (path, step) => {
    expect(page(path)).toContain(step);
  });

  it("lists what is deleted on the Atomic Wipe page", () => {
    const text = page("resources-tools/atomic-wipe.md");
    const deleted = text.slice(
      text.indexOf("## What Gets Deleted"),
      text.indexOf("## What Stays"),
    );
    for (const kind of DELETED_KINDS) expect(deleted).toMatch(kind);
    expect(text).not.toMatch(/exactly what will be/i);
  });

  it("lists what stays on the Atomic Wipe page", () => {
    const text = page("resources-tools/atomic-wipe.md");
    expect(text).toContain("## What Stays");
    for (const stays of LEFT_BEHIND) {
      expect(text.slice(text.indexOf("## What Stays"))).toMatch(stays);
    }
  });
});

describe("the privacy policy's clearing advice names cached files", () => {
  const sources = [
    "src/i18n/translations.js",
    "public/privacy-policy.html",
    "docs/legal/privacy-policy.md",
  ];
  it.each(sources)("%s says to clear cached files too", (path) => {
    const text = readFileSync(join(process.cwd(), path), "utf8");
    expect(text).not.toMatch(/Delete everything this site saved/);
    expect(text).toMatch(
      /clearing this site's data and your browser's cached files/,
    );
  });
});
