/**
 * The passphrase warning is the one sentence a veteran must not miss: without
 * the passphrase nobody can open the backup. WCAG 2.2 AA, both themes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "../../contexts/ThemeContext";
import { createFakeCloud } from "../helpers/fakeCloud";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDB";
import { contrastOf } from "../helpers/themeContrast";

vi.mock("idb-keyval", () => import("../helpers/fakeKeyval"));
vi.mock("../../utils/multiCloudStorage", async (original) => ({
  ...(await original()),
  connectProvider: async () => ({ name: "Pat Example" }),
  listBackups: async () => [],
}));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_GOOGLE_DRIVE_CLIENT_ID", "fake-client");
  vi.stubEnv("VITE_DROPBOX_APP_KEY", "fake-client");
  vi.stubEnv("VITE_ONEDRIVE_CLIENT_ID", "fake-client");
  vi.spyOn(console, "log").mockImplementation(() => {});
  localStorage.clear();
  sessionStorage.clear();
  window.matchMedia = () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  window.indexedDB = createFakeIndexedDB().indexedDB;
  const cloud = createFakeCloud();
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

const openProvider = (provider) => async () => {
  await open("MultiCloudManager");
  fireEvent.click(
    document.querySelectorAll('input[name="provider"]')[provider],
  );
  fireEvent.click(screen.getByRole("button", { name: /backups/i }));
  const connect = screen.queryByRole("button", { name: /^connect/i });
  if (connect) fireEvent.click(connect);
  const lock = screen.queryByRole("checkbox", { name: /lock it with/i });
  if (lock && !lock.checked) fireEvent.click(lock);
};

const SCREENS = [
  [
    "Off-Site Bunker, Google Drive",
    async () => {
      await open("CloudSyncManager");
      fireEvent.click(
        await screen.findByRole("button", { name: /sign in with google/i }),
      );
    },
  ],
  ["Multi-Cloud, Google Drive", openProvider(0)],
  ["Multi-Cloud, Dropbox", openProvider(1)],
  ["Multi-Cloud, OneDrive", openProvider(2)],
];

describe.each(SCREENS)("%s", (_name, show) => {
  it.each(["light", "dark"])("can be read in the %s theme", async (theme) => {
    await show();
    await screen.findByText(/write it down/i);
    const tooWeak = [
      screen.getByText(/write it down/i),
      screen.getByText(/^backup passphrase \(/i),
      screen.getByText(/type it again/i),
      screen.getByLabelText(/^backup passphrase/i),
      screen.getByText(/backup yet on this device/i),
    ]
      .map((element) => [
        element.textContent || "passphrase box",
        Number(contrastOf(element, theme).toFixed(2)),
      ])
      .filter(([, ratio]) => ratio < 4.5);
    expect(tooWeak).toEqual([]);
  });
});
