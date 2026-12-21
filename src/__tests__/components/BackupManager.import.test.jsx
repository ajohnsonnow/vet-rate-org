/** The Bunker's own import and export screens, over the real backup code. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import BackupManager from "../../components/BackupManager";
import { ThemeProvider } from "../../contexts/ThemeContext";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDB";
import { STORES, seedStores } from "../helpers/backupFixtures";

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

const openBunker = (onClose = () => {}, file = null) =>
  render(
    <ThemeProvider>
      <BackupManager onClose={onClose} file={file} />
    </ThemeProvider>,
  );

const CLAIMS = "vet_rate_saved_claims";
const CLEAN = { ...FILE, data: { [CLAIMS]: FILE.data[CLAIMS] } };

const replaceWith = async (backup) => {
  fireEvent.click(screen.getByRole("radio", { name: /^Replace/ }));
  chooseFile(backup);
  const confirm = await screen.findByRole("button", { name: "Replace All" });
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);
};

const seedClaim = () =>
  localStorage.setItem(CLAIMS, '[{"id":"a","conditionName":"Tinnitus"}]');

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
  globalThis.IDBKeyRange = idb.IDBKeyRange;
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete window.indexedDB;
  delete globalThis.IDBKeyRange;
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

  it("starts with a file another screen was given", async () => {
    const file = new File(["{}"], "backup.json");
    file.text = async () => JSON.stringify(FILE);
    openBunker(() => {}, file);
    const dialog = await screen.findByRole("dialog", {
      name: /confirm import/i,
    });
    // The choice on the screen behind was never seen on this way in.
    fireEvent.click(within(dialog).getByRole("radio", { name: /^Replace/ }));
    expect(
      within(dialog).getByRole("button", { name: "Replace All" }),
    ).toBeInTheDocument();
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

describe("after an import", () => {
  const realLocation = window.location;
  const reload = vi.fn();
  const press = (name) => fireEvent.click(screen.getByRole("button", { name }));

  beforeEach(() => {
    reload.mockClear();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...realLocation, reload },
    });
    seedClaim();
  });

  afterEach(() => {
    Object.defineProperty(window, "location", {
      configurable: true,
      value: realLocation,
    });
  });

  it("offers Undo at once, and Undo brings the old claims back", async () => {
    openBunker();
    await replaceWith(CLEAN);
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

    expect(
      await screen.findByText(/your previous data is back/i),
    ).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(CLAIMS))).toEqual([
      { id: "a", conditionName: "Tinnitus" },
    ]);
    press("Reload Now");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("waits for the veteran to read the result before it reloads", async () => {
    openBunker();
    await replaceWith(CLEAN);
    await screen.findByRole("button", { name: "Reload Now" });
    await new Promise((resolve) => {
      setTimeout(resolve, 2300);
    });
    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads when the Bunker is closed, since the app still shows the old data", async () => {
    const onClose = vi.fn();
    openBunker(onClose);
    await replaceWith(CLEAN);
    await screen.findByRole("button", { name: "Reload Now" });
    press("Close");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("after an import, further down the Bunker", () => {
  beforeEach(seedClaim);

  it("offers the earlier data under Utilities without opening the Bunker again", async () => {
    openBunker();
    await replaceWith(CLEAN);
    expect(
      await screen.findByRole("button", { name: "Restore Previous Data" }),
    ).toBeInTheDocument();
  });

  it("says in plain words when the documents could not be written, and that nothing changed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await seedStores(idb, {
      documents: [],
      document_index: [],
      knowledge_base: [],
    });
    const { open } = window.indexedDB;
    window.indexedDB.open = (name, version) => {
      const isWriting =
        name === "VetRateVKB" &&
        localStorage.getItem(CLAIMS)?.includes("Migraines");
      if (isWriting) throw new Error("no room");
      return open(name, version);
    };
    openBunker();
    await replaceWith({ ...CLEAN, stores: STORES });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/nothing was restored/i);
    expect(JSON.parse(localStorage.getItem(CLAIMS))[0].id).toBe("a");
    expect(idb.records("VetRateMyPacket", "documents")).toEqual([]);
    expect(screen.getByRole("button", { name: "Reload Now" })).toBeVisible();
  });
});

describe("what the last step promises", () => {
  it("says what is saved first, that other tabs reload, and that Merge leaves display settings alone", async () => {
    openBunker();
    chooseFile(FILE);
    await screen.findByRole("button", { name: "Merge New Items" });
    expect(screen.getByText(/theme and text size/i)).toBeInTheDocument();
    expect(
      screen.getByText(/if that copy cannot be saved, nothing is changed/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/other open Vet-Rate tabs will reload/i),
    ).toBeInTheDocument();
  });
});

describe("Replace All, with documents the backup does not hold", () => {
  beforeEach(async () => {
    seedClaim();
    await seedStores(idb, STORES);
  });

  it("says how many stay, and what is removed, before and after", async () => {
    openBunker();
    fireEvent.click(screen.getByRole("radio", { name: /^Replace/ }));
    chooseFile(CLEAN);
    const dialog = await screen.findByRole("dialog", {
      name: /confirm import/i,
    });
    expect(
      await within(dialog).findByText(
        /2 documents on this device are not in this backup\. They stay/,
      ),
    ).toBeInTheDocument();
    expect(dialog).toHaveTextContent(/only on this device are removed/);
    expect(dialog).not.toHaveTextContent(/overwrites? all/i);

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Replace All" }),
    );
    const result = await screen.findByRole("status");
    await within(result).findByText("Documents in My Packet (2)");
    expect(result).toHaveTextContent(
      "Not in the backup, so still on this device",
    );
  });

  it("says one document in the singular", async () => {
    openBunker();
    fireEvent.click(screen.getByRole("radio", { name: /^Replace/ }));
    chooseFile({ ...CLEAN, stores: { documents: [STORES.documents[0]] } });
    expect(
      await screen.findByText(/1 document on this device is not in this/),
    ).toBeInTheDocument();
  });
});

describe("the same file again", () => {
  it("can be chosen after Cancel", async () => {
    openBunker();
    const input = document.querySelector('input[type="file"]');
    const set = vi.fn();
    Object.defineProperty(input, "value", { configurable: true, set });
    chooseFile(CLEAN);
    await screen.findByRole("dialog", { name: /confirm import/i });
    // A browser sends no change event for a file that is still selected.
    expect(set).toHaveBeenCalledWith("");
  });

  it.each([
    ["the same", '[{"id":"a","conditionName":"Tinnitus"}]'],
    ["the same in another order", '[{"conditionName":"Tinnitus","id":"a"}]'],
  ])("lists no changes when the data is %s", async (_name, claims) => {
    seedClaim();
    localStorage.setItem("vet-rate-theme", "dark");
    openBunker();
    await replaceWith({
      ...CLEAN,
      data: {
        [CLAIMS]: claims,
        "vet-rate-theme": "dark",
      },
    });
    const result = await screen.findByText(/so nothing changed/);
    expect(result.closest('[role="status"]')).not.toHaveTextContent(
      /Added or updated/,
    );
  });
});

describe("a backup whose claims list is empty", () => {
  it("lists the claims as emptied, not as added or updated", async () => {
    seedClaim();
    openBunker();
    await replaceWith({ ...CLEAN, data: { [CLAIMS]: "[]" } });
    const result = (
      await screen.findByText(/backup imported and checked/i)
    ).closest('[role="status"]');
    expect(result).toHaveTextContent(
      /Emptied, because the backup holds nothing there:\s*Saved claims/,
    );
    expect(result).not.toHaveTextContent(/Added or updated/);
    expect(JSON.parse(localStorage.getItem(CLAIMS))).toEqual([]);
  });
});

describe("Restore Previous Data", () => {
  it("says that work added since the restore point is removed, and when that was", async () => {
    const savedAt = "2026-11-20T15:30:00.000Z";
    const { set } = await import("../helpers/fakeKeyval");
    await set(
      "vetrate_import_restore_point",
      JSON.stringify({ savedAt, backup: CLEAN }),
    );
    openBunker();
    fireEvent.click(
      await screen.findByRole("button", { name: "Restore Previous Data" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: /restore previous data/i,
    });
    const when = new Date(savedAt).toLocaleString();
    expect(dialog).toHaveTextContent(
      `Anything you added or changed after ${when} is removed, not only what that import brought in.`,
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

describe("the import box by keyboard", () => {
  it("is a button that opens the file chooser", async () => {
    openBunker();
    const input = document.querySelector('input[type="file"]');
    const opened = vi.spyOn(input, "click").mockImplementation(() => {});
    const box = screen.getByRole("button", { name: /backup file/i });
    box.focus();
    expect(box).toHaveFocus();
    expect(box.tagName).toBe("BUTTON");
    fireEvent.click(box);
    await waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
  });

  it("still takes a dropped file", async () => {
    openBunker();
    const file = new File(["{}"], "backup.json", { type: "application/json" });
    file.text = async () => JSON.stringify(FILE);
    fireEvent.drop(screen.getByRole("button", { name: /backup file/i }), {
      dataTransfer: { files: [file] },
    });
    expect(
      await screen.findByRole("dialog", { name: /confirm import/i }),
    ).toBeInTheDocument();
  });
});
