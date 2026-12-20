/**
 * Cloud backup over a pretend cloud: back up what the app is using now, wipe
 * the device, restore, and find everything where the app reads it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeCloud } from "./helpers/fakeCloud";
import { createFakeIndexedDB } from "./helpers/fakeIndexedDB";
import {
  LOCAL_ITEMS,
  PRIVATE_ITEMS,
  STORES,
  seedLocalItems,
  seedStores,
  storedRecords,
  toText,
  wipeDevice,
} from "./helpers/backupFixtures";

vi.mock("idb-keyval", () => import("./helpers/fakeKeyval"));

const PASSPHRASE = "made up words for a test";
const EMAIL = "pat@example.com";

let idb;
let cloud;
let drive;
let others;
let backupApi;
let encryption;
let storage;

async function connectOther(provider) {
  sessionStorage.setItem(`${provider}_token`, "fake-token");
  vi.spyOn(window, "open").mockReturnValue({ closed: true, location: {} });
  await others.connectProvider(provider);
}

beforeEach(async () => {
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", "fake-client");
  vi.stubEnv("VITE_DROPBOX_APP_KEY", "fake-client");
  vi.stubEnv("VITE_ONEDRIVE_CLIENT_ID", "fake-client");
  localStorage.clear();
  sessionStorage.clear();
  idb = createFakeIndexedDB();
  window.indexedDB = idb.indexedDB;
  cloud = createFakeCloud({ email: EMAIL });
  window.gapi = cloud.gapi;
  window.google = cloud.google;
  vi.stubGlobal("fetch", cloud.fetch);
  drive = await import("../utils/cloudSync");
  others = await import("../utils/multiCloudStorage");
  backupApi = await import("../utils/dataBackup");
  encryption = await import("../utils/cloudEncryption");
  ({ storage } = await import("../utils/storage"));
  await drive.initializeGoogleDrive();
  await drive.signInToGoogleDrive();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  localStorage.clear();
  sessionStorage.clear();
  delete window.indexedDB;
  delete window.gapi;
  delete window.google;
});

const openFromDrive = async (...args) =>
  (await drive.restoreBackupFromGoogleDrive(...args)).data;

const PROVIDERS = {
  google_drive: {
    save: (data) => drive.saveBackupToGoogleDrive(data, PASSPHRASE),
    open: (id) => openFromDrive(id, PASSPHRASE),
  },
  dropbox: {
    save: (data) => others.saveBackup("dropbox", data, PASSPHRASE),
    open: (id) => others.restoreBackup("dropbox", id, PASSPHRASE),
  },
  onedrive: {
    save: (data) => others.saveBackup("onedrive", data, PASSPHRASE),
    open: (id) => others.restoreBackup("onedrive", id, PASSPHRASE),
  },
};

describe.each(Object.keys(PROVIDERS))("%s round trip", (provider) => {
  it("brings back the newest work and every document after a wipe", async () => {
    if (provider !== "google_drive") await connectOther(provider);
    await storage.setItem("vet_rate_saved_claims", [{ id: "stale copy" }]);
    seedLocalItems();
    seedLocalItems(PRIVATE_ITEMS);
    await seedStores(idb);

    await PROVIDERS[provider].save(await backupApi.createFullBackup());
    const [[id, file]] = cloud.files;
    expect(file.text).not.toContain("Tinnitus");

    await wipeDevice(idb);
    const opened = await PROVIDERS[provider].open(id);
    expect(JSON.stringify(opened)).not.toContain("PRIVATE-");
    const result = await backupApi.restoreBackup(opened);

    expect(result.success).toBe(true);
    const back = Object.entries(LOCAL_ITEMS).filter(
      ([key, value]) =>
        key === "vetrate_my_packet_meta" ||
        localStorage.getItem(key) === toText(value),
    );
    expect(back).toHaveLength(Object.keys(LOCAL_ITEMS).length);
    expect(storedRecords(idb)).toEqual(STORES);
    expect(await backupApi.getRestorePoint()).not.toBeNull();
  });

  it("reports an error when the stored copy is not what was sent", async () => {
    if (provider !== "google_drive") await connectOther(provider);
    cloud.damage = (text) => text.slice(0, -8);
    await expect(PROVIDERS[provider].save({ a: 1 })).rejects.toThrow(
      /does not match/,
    );
  });

  it("reports an error when the cloud turns the upload away", async () => {
    if (provider !== "google_drive") await connectOther(provider);
    cloud.refuse = true;
    await expect(PROVIDERS[provider].save({ a: 1 })).rejects.toThrow();
    expect(cloud.files.size).toBe(0);
  });
});

describe("Google Drive passphrase", () => {
  it.each([undefined, null, "", "short"])(
    "uploads nothing with passphrase %j",
    async (passphrase) => {
      await expect(
        drive.saveBackupToGoogleDrive({ a: 1 }, passphrase),
      ).rejects.toThrow(/passphrase/i);
      expect(cloud.uploads).toBe(0);
    },
  );

  it("makes backups the account email and the old shared key cannot open", async () => {
    await drive.saveBackupToGoogleDrive({ a: 1 }, PASSPHRASE);
    const [[id, { text }]] = cloud.files;
    for (const key of [EMAIL, drive.LEGACY_DEFAULT_KEY]) {
      await expect(drive.decryptData(text, key)).rejects.toThrow();
    }
    await expect(drive.restoreBackupFromGoogleDrive(id)).rejects.toThrow(
      "PASSPHRASE_REQUIRED",
    );
    await expect(
      drive.restoreBackupFromGoogleDrive(id, "not the passphrase"),
    ).rejects.toThrow(/does not open this backup/);
  });

  it("encrypts a backup with a lot of document text", async () => {
    const data = { text: "x".repeat(600_000) };
    const { fileId } = await drive.saveBackupToGoogleDrive(data, PASSPHRASE);
    expect(
      await drive.restoreBackupFromGoogleDrive(fileId, PASSPHRASE),
    ).toEqual({ data, hasGuessableKey: false });
  });

  it("says so when the sign-in window is blocked", async () => {
    await drive.signOutOfGoogleDrive();
    cloud.blockPopup = true;
    await expect(drive.signInToGoogleDrive()).rejects.toThrow(/pop-ups/);
  });
});

describe("older Google Drive backups still open", () => {
  const OLD = {
    exportDate: "2026-06-01T00:00:00.000Z",
    storageType: "IndexedDB",
    data: { vet_rate_saved_claims: '[{"id":"old"}]' },
  };
  const put = (text) => cloud.files.set("old", { name: "old.json", text });

  it.each([EMAIL, "vet-rate-default-key"])(
    "locked with %s, without asking for anything",
    async (key) => {
      put(await drive.encryptData(JSON.stringify(OLD), key));
      const { data, hasGuessableKey } =
        await drive.restoreBackupFromGoogleDrive("old");
      expect(hasGuessableKey).toBe(true);
      expect((await backupApi.restoreBackup(data)).success).toBe(true);
      expect(localStorage.getItem("vet_rate_saved_claims")).toBe(
        '[{"id":"old"}]',
      );
    },
  );

  it("asks when the email is not available, and accepts it typed in", async () => {
    put(await drive.encryptData(JSON.stringify(OLD), EMAIL));
    await drive.signOutOfGoogleDrive();
    cloud.email = null;
    await drive.signInToGoogleDrive();
    await expect(drive.restoreBackupFromGoogleDrive("old")).rejects.toThrow(
      "PASSPHRASE_REQUIRED",
    );
    expect(await drive.restoreBackupFromGoogleDrive("old", EMAIL)).toEqual({
      data: OLD,
      hasGuessableKey: true,
    });
  });

  it("locked twice, the second time with a key kept on this device", async () => {
    const name = "vetrate_backup_old.enc.json";
    const { encryptedPackage, keyExport } =
      await encryption.encryptForCloud(OLD);
    await encryption.storeLocalKey(`google_drive_${name}`, keyExport);
    put(await drive.encryptData(JSON.stringify(encryptedPackage), name));
    expect(await openFromDrive("old")).toEqual(OLD);
  });
});
