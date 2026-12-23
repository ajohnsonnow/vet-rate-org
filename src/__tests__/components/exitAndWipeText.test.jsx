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

const ABSOLUTE_CLAIMS = [
  /everything/i,
  /all local data/i,
  /no trace/i,
  /Vet-Rate\.org has about you/i,
];

const LEFT_BEHIND = [
  /files you downloaded, saved or printed/i,
  /backups in your own cloud storage/i,
  /sent to an outside service/i,
  /history and saved form entries/i,
  /backup AI engine may also stay/i,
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
    expect(note).toHaveTextContent("Downloaded files still stay.");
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
