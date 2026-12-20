/** My Packet's "Local Backup" and "Restore" buttons, over the real backup code. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import { VaAuthProvider } from "../../contexts/VaAuthContext.jsx";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDB";
import { seedStores } from "../helpers/backupFixtures";

vi.mock("idb-keyval", () => import("../helpers/fakeKeyval"));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));
const downloads = vi.hoisted(() => []);
vi.mock("../../utils/dataBackup", async (original) => ({
  ...(await original()),
  downloadBackup: (backup) => downloads.push(backup),
}));

globalThis.DOMMatrix ??= class DOMMatrix {};
globalThis.Path2D ??= class Path2D {};
globalThis.ImageData ??= class ImageData {};
const { default: MyPacket } = await import("../../components/MyPacket.jsx");
const { createFullBackup } = await import("../../utils/dataBackup");

const CLAIMS = "vet_rate_saved_claims";
let idb;

beforeEach(() => {
  downloads.length = 0;
  localStorage.clear();
  localStorage.setItem(CLAIMS, '[{"id":"c1","conditionName":"Tinnitus"}]');
  localStorage.setItem("vetrate_symptom_logs", '[{"id":"s1"}]');
  idb = createFakeIndexedDB();
  window.indexedDB = idb.indexedDB;
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete window.indexedDB;
});

const openMyPacket = () =>
  render(
    <LanguageProvider>
      <VaAuthProvider>
        <MyPacket onClose={() => {}} />
      </VaAuthProvider>
    </LanguageProvider>,
  );

const chooseFile = (text) => {
  const file = new File([text], "backup.json", { type: "application/json" });
  file.text = async () => text;
  fireEvent.change(screen.getByLabelText("Select backup file"), {
    target: { files: [file] },
  });
  return file;
};

describe("Local Backup", () => {
  it("downloads everything, documents included, and says the file is not encrypted", async () => {
    await seedStores(idb);
    openMyPacket();
    fireEvent.click(screen.getByRole("button", { name: /local backup/i }));
    await waitFor(() => expect(downloads).toHaveLength(1));
    const [backup] = downloads;
    expect(backup.schemaVersion).toBeTruthy();
    expect(Object.keys(backup.data)).toEqual(
      expect.arrayContaining([CLAIMS, "vetrate_symptom_logs"]),
    );
    expect(backup.stores.documents).toHaveLength(2);
    expect(await screen.findByText(/not encrypted/i)).toBeInTheDocument();
  });

  it("says so, and does not count as backed up, when the documents cannot be read", async () => {
    await seedStores(idb);
    openMyPacket();
    window.indexedDB.open = () => {
      throw new Error("blocked");
    };
    fireEvent.click(screen.getByRole("button", { name: /local backup/i }));
    expect(await screen.findByText(/no backup was made/i)).toBeInTheDocument();
    expect(downloads).toHaveLength(0);
    expect(localStorage.getItem("vetrate_external_backup_created")).toBeNull();
  });
});

describe("Restore", () => {
  it("hands a full backup to The Bunker, whatever its size", async () => {
    const opened = vi.fn();
    window.addEventListener("openBackupManager", opened);
    const backup = await createFullBackup();
    backup.data.vet_rate_statements = "x".repeat(6 * 1024 * 1024);
    openMyPacket();
    const file = chooseFile(JSON.stringify(backup));
    await waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
    window.removeEventListener("openBackupManager", opened);
    expect(opened.mock.calls[0][0].detail.file).toBe(file);
  });

  it.each([
    [
      "an older My Packet backup",
      { version: "2.0.0", source: "Vet-Rate.org", data: { claims: [] } },
    ],
    ["a file that is no backup, which The Bunker explains", { other: true }],
  ])("hands %s to The Bunker, not to a dialog here", async (_name, file) => {
    localStorage.setItem("vet_rate_statements", '{"c1":{"statement":"mine"}}');
    const opened = vi.fn();
    window.addEventListener("openBackupManager", opened);
    openMyPacket();
    const chosen = chooseFile(JSON.stringify(file));
    await waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
    window.removeEventListener("openBackupManager", opened);
    expect(opened.mock.calls[0][0].detail.file).toBe(chosen);
    expect(screen.queryByRole("heading", { name: /import/i })).toBeNull();
    expect(localStorage.getItem("vet_rate_statements")).toBe(
      '{"c1":{"statement":"mine"}}',
    );
  });
});
