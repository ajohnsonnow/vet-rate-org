/**
 * Buttons of The Bunker that decide whether data is removed: the small Clear
 * Data button, and Cancel in both warnings. WCAG 2.2 AA, both themes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import BackupManager from "../../components/BackupManager";
import { ThemeProvider } from "../../contexts/ThemeContext";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDB";
import { set } from "../helpers/fakeKeyval";
import { contrastOf } from "../helpers/themeContrast";

vi.mock("idb-keyval", () => import("../helpers/fakeKeyval"));

vi.mock("../../utils/dbqOfflineStorage.js", () => ({
  getCacheStats: vi.fn().mockResolvedValue(null),
}));

beforeEach(() => {
  localStorage.clear();
  window.indexedDB = createFakeIndexedDB().indexedDB;
  window.matchMedia = () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
});

afterEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove("dark");
  delete window.matchMedia;
  delete window.indexedDB;
});

describe.each(["light", "dark"])("in the %s theme", (theme) => {
  const openBunker = () => {
    localStorage.setItem("vet-rate-theme", theme);
    render(
      <ThemeProvider>
        <BackupManager onClose={() => {}} />
      </ThemeProvider>,
    );
  };

  it("the small Clear Data button can be read", async () => {
    openBunker();
    const button = await screen.findByRole("button", { name: /^clear data/i });
    expect(contrastOf(button, theme)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ["Clear All Data", /clear all data\?/i],
    ["Restore Previous Data", /restore previous data\?/i],
  ])("Cancel after %s can be read", async (opener, title) => {
    await set(
      "vetrate_import_restore_point",
      JSON.stringify({ savedAt: "2026-11-20T15:30:00.000Z", backup: {} }),
    );
    openBunker();
    fireEvent.click(await screen.findByRole("button", { name: opener }));
    const dialog = await screen.findByRole("dialog", { name: title });
    const cancel = within(dialog).getByRole("button", { name: "Cancel" });
    expect(contrastOf(cancel, theme)).toBeGreaterThanOrEqual(4.5);
  });
});
