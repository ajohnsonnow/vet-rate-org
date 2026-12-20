/** Both Google Drive screens, over the real backup code and a pretend cloud. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "../../contexts/ThemeContext";
import { createFakeCloud } from "../helpers/fakeCloud";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDB";

vi.mock("idb-keyval", () => import("../helpers/fakeKeyval"));

const PASSPHRASE = "made up words for a test";
const CLAIMS = "vet_rate_saved_claims";
const SLOW = { timeout: 15_000 };

let cloud;

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", "fake-client");
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  localStorage.clear();
  sessionStorage.clear();
  window.matchMedia = () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  window.indexedDB = createFakeIndexedDB().indexedDB;
  cloud = createFakeCloud();
  window.gapi = cloud.gapi;
  window.google = cloud.google;
  vi.stubGlobal("fetch", cloud.fetch);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  localStorage.clear();
  sessionStorage.clear();
  delete window.indexedDB;
  delete window.matchMedia;
  delete window.gapi;
  delete window.google;
});

async function open(name) {
  const { default: Screen } = await import(`../../components/${name}.jsx`);
  render(
    <ThemeProvider>
      <Screen onClose={() => {}} />
    </ThemeProvider>,
  );
}

const SCREENS = {
  CloudSyncManager: {
    connect: async () => {
      fireEvent.click(
        await screen.findByRole("button", { name: /sign in with google/i }),
      );
    },
    create: /create new backup now/i,
  },
  MultiCloudManager: {
    connect: async () => {
      fireEvent.click(screen.getAllByRole("button", { name: /^connect/i })[0]);
      await screen.findByText(/connected!|found 0 backup/i);
      fireEvent.click(screen.getByRole("button", { name: /backups/i }));
    },
    create: /create.*backup/i,
  },
};

const typePassphrase = (first, second = first) => {
  fireEvent.change(screen.getByLabelText(/^backup passphrase/i), {
    target: { value: first },
  });
  fireEvent.change(screen.getByLabelText(/type it again/i), {
    target: { value: second },
  });
};

describe.each(Object.entries(SCREENS))("%s", (name, { connect, create }) => {
  const pressCreate = () =>
    fireEvent.click(screen.getByRole("button", { name: create }));

  it("sends nothing until a passphrase is typed twice", async () => {
    await open(name);
    await connect();
    await screen.findByLabelText(/^backup passphrase/i);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: create })).toBeEnabled(),
    );

    pressCreate();
    expect(await screen.findByText(/at least 8 characters\. /i)).toBeVisible();
    typePassphrase(PASSPHRASE, "something else");
    pressCreate();
    expect(await screen.findByText(/do not match/i)).toBeVisible();
    expect(cloud.uploads).toBe(0);
  });

  it("backs up what the app uses now and restores it after a change", async () => {
    localStorage.setItem(CLAIMS, '[{"id":"a","conditionName":"Tinnitus"}]');
    await open(name);
    await connect();
    await screen.findByLabelText(/^backup passphrase/i);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: create })).toBeEnabled(),
    );
    typePassphrase(PASSPHRASE);
    pressCreate();
    expect(await screen.findByText(/was checked/i, {}, SLOW)).toBeVisible();

    localStorage.setItem(CLAIMS, '[{"id":"b","conditionName":"Migraines"}]');
    fireEvent.click(await screen.findByRole("button", { name: /restore$/i }));
    fireEvent.change(
      await screen.findByPlaceholderText(/enter backup passphrase/i, {}, SLOW),
      { target: { value: PASSPHRASE } },
    );
    fireEvent.click(screen.getByRole("button", { name: /open backup/i }));

    const merge = await screen.findByRole("radio", { name: /^merge/i }, SLOW);
    expect(merge).toBeChecked();
    expect(JSON.parse(localStorage.getItem(CLAIMS))).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Merge New Items" }));
    expect(
      await screen.findByText(/backup imported and checked/i),
    ).toBeVisible();
    expect(
      JSON.parse(localStorage.getItem(CLAIMS)).map(({ id }) => id),
    ).toEqual(["b", "a"]);

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText(/previous data is back/i)).toBeVisible();
    expect(
      JSON.parse(localStorage.getItem(CLAIMS)).map(({ id }) => id),
    ).toEqual(["b"]);
    expect(screen.getByRole("button", { name: "Reload Now" })).toBeVisible();
  }, 40_000);

  it("shows an error, not a success, when the stored copy is damaged", async () => {
    cloud.damage = (text) => text.slice(0, -8);
    await open(name);
    await connect();
    await screen.findByLabelText(/^backup passphrase/i);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: create })).toBeEnabled(),
    );
    typePassphrase(PASSPHRASE);
    pressCreate();
    expect(await screen.findByText(/does not match/i, {}, SLOW)).toBeVisible();
    expect(screen.queryByText(/was checked/i)).toBeNull();
  }, 20_000);
});

describe.each(Object.entries(SCREENS))(
  "%s, opening a backup",
  (name, { connect }) => {
    it("advises a new backup when an older one opens with the account email", async () => {
      const { encryptData } = await import("../../utils/cloudSync");
      const old = {
        exportDate: "2026-06-01T00:00:00.000Z",
        storageType: "IndexedDB",
        data: { [CLAIMS]: '[{"id":"old","conditionName":"Tinnitus"}]' },
      };
      cloud.files.set("old", {
        name: "old.json",
        text: await encryptData(JSON.stringify(old), "pat@example.com"),
      });
      await open(name);
      await connect();
      fireEvent.click(await screen.findByRole("button", { name: /restore$/i }));

      const advice =
        /make a new backup with a passphrase.*then delete this older one/i;
      expect(await screen.findByText(advice, {}, SLOW)).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "Merge New Items" }));
      await screen.findByText(/backup imported and checked/i);
      expect(screen.getByText(advice)).toBeVisible();
      expect(cloud.files.has("old")).toBe(true);
    }, 40_000);

    it("opens the passphrase box ready to type, and Enter submits it", async () => {
      const { encryptData } = await import("../../utils/cloudSync");
      const made = { schemaVersion: "1.1.0", data: { [CLAIMS]: "[]" } };
      cloud.files.set("new", {
        name: "new.json",
        text: await encryptData(JSON.stringify(made), PASSPHRASE),
      });
      await open(name);
      await connect();
      fireEvent.click(await screen.findByRole("button", { name: /restore$/i }));

      const box = await screen.findByPlaceholderText(
        /enter backup passphrase/i,
        {},
        SLOW,
      );
      expect(box).toHaveFocus();
      fireEvent.change(box, { target: { value: PASSPHRASE } });
      fireEvent.submit(box.form);
      expect(
        await screen.findByRole("button", { name: "Merge New Items" }, SLOW),
      ).toBeVisible();
      expect(screen.queryByText(/make a new backup/i)).toBeNull();
    }, 40_000);
  },
);

describe.each([
  ["Dropbox", "dropbox", "VITE_DROPBOX_APP_KEY"],
  ["OneDrive", "onedrive", "VITE_ONEDRIVE_CLIENT_ID"],
])("deleting a %s backup", (label, provider, setting) => {
  const deleteTheBackup = async () => {
    vi.stubEnv(setting, "fake-client");
    sessionStorage.setItem(`${provider}_token`, "fake-token");
    vi.spyOn(window, "open").mockReturnValue({ closed: true, location: {} });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    cloud.files.set("f1", { name: "one.enc.json", text: "{}" });
    await open("MultiCloudManager");
    const card = { Dropbox: 1, OneDrive: 2 }[label];
    fireEvent.click(screen.getAllByRole("radio")[card]);
    fireEvent.click(screen.getAllByRole("button", { name: /^connect$/i })[1]);
    await screen.findByText(/found 1 backup/i);
    fireEvent.click(screen.getByRole("button", { name: /backups/i }));
    fireEvent.click(await screen.findByRole("button", { name: /delete/i }));
    return confirm;
  };

  it("deletes the file there and says where a copy can remain", async () => {
    const confirm = await deleteTheBackup();
    expect(
      await screen.findByText(new RegExp(`Deleted from ${label}`)),
    ).toBeVisible();
    expect(cloud.files.size).toBe(0);
    expect(screen.queryByText("one.enc.json")).toBeNull();
    expect(confirm.mock.calls[0][0]).toContain(label);
  });

  it("says the file is still there when the cloud refuses", async () => {
    const refuse = { ...cloud };
    vi.stubGlobal("fetch", (url, options = {}) => {
      cloud.failWith =
        options.method === "DELETE" || url.endsWith("delete_v2") ? 500 : null;
      return refuse.fetch(url, options);
    });
    await deleteTheBackup();
    expect(
      await screen.findByText(new RegExp(`still in ${label}`)),
    ).toBeVisible();
    expect(screen.queryByText(/Deleted from/)).toBeNull();
    expect(screen.getByText("one.enc.json")).toBeVisible();
  });

  it("lets the veteran try again when the cloud never answers", async () => {
    const { fetch } = cloud;
    vi.stubGlobal("fetch", (url, options = {}) =>
      options.method === "DELETE" || url.endsWith("delete_v2")
        ? new Promise(() => {})
        : fetch(url, options),
    );
    const { setTimeout: later } = globalThis;
    vi.spyOn(globalThis, "setTimeout").mockImplementation((run, ms, ...args) =>
      later(run, ms === 30_000 ? 50 : ms, ...args),
    );
    await deleteTheBackup();
    expect(await screen.findByText(/can still be there/)).toBeVisible();
    expect(screen.getByRole("button", { name: /delete/i })).toBeEnabled();
  });
});
