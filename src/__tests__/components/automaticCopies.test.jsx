/** The Bunker's list of automatic copies. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import BackupManager from "../../components/BackupManager";
import { ThemeProvider } from "../../contexts/ThemeContext";
import { BACKUP_SCHEMA_VERSION } from "../../utils/backupRegistry";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDB";

vi.mock("idb-keyval", () => import("../helpers/fakeKeyval"));
vi.mock("../../utils/dbqOfflineStorage.js", () => ({
  getCacheStats: vi.fn().mockResolvedValue(null),
}));

const CLAIMS = "vet_rate_saved_claims";
const copyOf = (id, timestamp, claimId) => ({
  id,
  type: "auto",
  timestamp,
  data: {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    version: BACKUP_SCHEMA_VERSION,
    timestamp,
    exportDate: timestamp,
    data: { [CLAIMS]: JSON.stringify([{ id: claimId }]) },
  },
});
const OLD = "2026-10-01T10:00:00.000Z";
const NEW = "2026-10-02T10:00:00.000Z";

let idb;

const openBunker = () =>
  render(
    <ThemeProvider>
      <BackupManager onClose={() => {}} />
    </ThemeProvider>,
  );
const section = () =>
  screen.findByRole("region", { name: /automatic copies/i });
const chooseOldCopy = async () =>
  fireEvent.click(
    await within(await section()).findByRole("button", {
      name: `Restore the copy from ${new Date(OLD).toLocaleString()}`,
    }),
  );
const records = () => idb.records("VetRateAutoBackup", "backups");

beforeEach(async () => {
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
  localStorage.setItem(CLAIMS, '[{"id":"here"}]');
  await idb.seed("VetRateAutoBackup", "backups", [
    copyOf(1, OLD, "first"),
    copyOf(2, NEW, "second"),
  ]);
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete window.indexedDB;
  delete globalThis.IDBKeyRange;
  delete window.matchMedia;
});

describe("automatic copies in The Bunker", () => {
  it("lists each copy by date, newest first", async () => {
    openBunker();
    const rows = await within(await section()).findAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(new Date(NEW).toLocaleString());
    expect(rows[1]).toHaveTextContent(new Date(OLD).toLocaleString());
  });

  it("restores one through the usual last step, with the Merge choice on it", async () => {
    openBunker();
    await chooseOldCopy();
    const dialog = await screen.findByRole("dialog", {
      name: /confirm import/i,
    });
    expect(within(dialog).getByRole("radio", { name: /^Merge/ })).toBeChecked();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Merge New Items" }),
    );
    expect(
      await screen.findByRole("button", { name: "Undo" }),
    ).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(CLAIMS)).map((c) => c.id)).toEqual([
      "here",
      "first",
    ]);
  });

  it("says so when a copy holds nothing that is not already here", async () => {
    localStorage.setItem(CLAIMS, '[{"id":"first"}]');
    openBunker();
    await chooseOldCopy();
    fireEvent.click(
      await screen.findByRole("button", { name: "Merge New Items" }),
    );
    expect(await screen.findByText(/nothing changed/i)).toBeInTheDocument();
    expect(screen.queryByText(/imported and checked/i)).toBeNull();
  });

  it("deletes the copies only after a yes, and says so", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    openBunker();
    const button = await screen.findByRole("button", {
      name: "Delete automatic copies",
    });
    fireEvent.click(button);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(records()).toHaveLength(2);

    confirm.mockReturnValue(true);
    fireEvent.click(button);
    expect(
      await screen.findByText(/automatic copies were deleted/i),
    ).toBeInTheDocument();
    expect(records()).toEqual([]);
    expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"here"}]');
    expect(within(await section()).queryAllByRole("listitem")).toEqual([]);
    expect(
      screen.queryByRole("button", { name: "Delete automatic copies" }),
    ).toBeNull();
  });

  it("says so, and keeps the list, when they could not be deleted", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(window, "confirm").mockReturnValue(true);
    openBunker();
    const button = await screen.findByRole("button", {
      name: "Delete automatic copies",
    });
    idb.control.failOpen = true;
    fireEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /could not be deleted/i,
    );
    expect(records()).toHaveLength(2);
    expect(within(await section()).getAllByRole("listitem")).toHaveLength(2);
  });

  it("names what it does not delete", async () => {
    openBunker();
    expect(await section()).toHaveTextContent(/before your last import/i);
    expect(await section()).toHaveTextContent(/Clear All Data/);
  });
});

describe("a list of copies that cannot be read", () => {
  it("does not say there are none when the list cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { indexedDB } = idb;
    window.indexedDB = {
      ...indexedDB,
      open: (name, version) => {
        if (name === "VetRateAutoBackup") throw new Error("no");
        return indexedDB.open(name, version);
      },
    };
    openBunker();
    expect(
      await within(await section()).findByText(/could not be read/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/There are no copies/)).toBeNull();
  });
});
