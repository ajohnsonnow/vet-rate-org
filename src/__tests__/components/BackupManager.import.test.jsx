/** The Bunker's own import and export screens, over the real backup code. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import BackupManager from "../../components/BackupManager";
import { ThemeProvider } from "../../contexts/ThemeContext";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDB";
import { seedStores } from "../helpers/backupFixtures";

vi.mock("idb-keyval", () => import("../helpers/fakeKeyval"));
vi.mock("../../utils/dbqOfflineStorage.js", () => ({
  getCacheStats: vi.fn().mockResolvedValue(null),
}));

const FILE = {
  schemaVersion: "1.0.0",
  exportDate: "2026-01-02T03:04:05.000Z",
  data: {
    vet_rate_saved_claims: '[{"id":"b","conditionName":"Migraines"}]',
    vetrate_gemini_key: "PRIVATE",
  },
};

const chooseFile = (backup) => {
  const file = new File([JSON.stringify(backup)], "backup.json", {
    type: "application/json",
  });
  file.text = async () => JSON.stringify(backup);
  fireEvent.change(document.querySelector('input[type="file"]'), {
    target: { files: [file] },
  });
};

const openBunker = () =>
  render(
    <ThemeProvider>
      <BackupManager onClose={() => {}} />
    </ThemeProvider>,
  );

let idb;

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  idb = createFakeIndexedDB();
  window.indexedDB = idb.indexedDB;
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete window.indexedDB;
  delete window.matchMedia;
});

describe("import", () => {
  it("starts on Merge", () => {
    openBunker();
    expect(screen.getByRole("radio", { name: /^Merge/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /^Replace/ })).not.toBeChecked();
  });

  it("brings the result into view, since the import box is far below it", async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = function (...args) {
      scrolled(this.textContent, ...args);
    };
    try {
      openBunker();
      chooseFile({ not: "a backup" });
      await waitFor(() =>
        expect(scrolled).toHaveBeenCalledWith(
          expect.stringMatching(/missing version|Invalid backup/),
          { block: "nearest" },
        ),
      );
    } finally {
      delete Element.prototype.scrollIntoView;
    }
  });

  it("keeps the device's claims, adds the new one and lists what it skipped", async () => {
    localStorage.setItem(
      "vet_rate_saved_claims",
      '[{"id":"a","conditionName":"Tinnitus"}]',
    );
    openBunker();
    chooseFile(FILE);
    fireEvent.click(
      await screen.findByRole("button", { name: "Merge New Items" }),
    );

    expect(
      await screen.findByText(/vetrate_gemini_key: a private key/),
    ).toBeInTheDocument();
    // The list has to stay readable, so the page waits for the veteran.
    expect(screen.getByRole("button", { name: "Reload Now" })).toBeVisible();
    expect(
      JSON.parse(localStorage.getItem("vet_rate_saved_claims")).map(
        (claim) => claim.id,
      ),
    ).toEqual(["a", "b"]);
    expect(localStorage.getItem("vetrate_gemini_key")).toBeNull();
  });

  it("offers older copies only when the file holds some, and off by default", async () => {
    openBunker();
    chooseFile({
      ...FILE,
      olderCopies: { vet_rate_pain_maps: '[{"id":"m"}]' },
    });
    const box = await screen.findByRole("checkbox", { name: /older copies/i });
    expect(box).not.toBeChecked();
    expect(screen.getByText(/Pain maps/)).toBeInTheDocument();
    fireEvent.click(box);
    fireEvent.click(screen.getByRole("button", { name: "Merge New Items" }));
    await waitFor(() =>
      expect(localStorage.getItem("vet_rate_pain_maps")).toBe('[{"id":"m"}]'),
    );
  });
});

describe("export", () => {
  it("puts the documents in the file and says the file is not encrypted", async () => {
    await seedStores(idb);
    let saved;
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: (blob) => {
        saved = blob;
        return "blob:x";
      },
      revokeObjectURL: () => {},
    });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    openBunker();
    expect(
      screen.getAllByText(/stays on your device .* not encrypted/i),
    ).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Download Backup" }));
    await screen.findByText(/Backup downloaded/);
    expect(click).toHaveBeenCalledTimes(1);
    const text = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsText(saved);
    });
    expect(JSON.parse(text).stores.documents).toHaveLength(2);
    vi.unstubAllGlobals();
  });
});
