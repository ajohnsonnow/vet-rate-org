/**
 * Some private windows and browsers built into other apps have no IndexedDB,
 * or refuse to open it. The Bunker has to say so instead of showing an empty
 * list, and nothing may be changed without a saved copy.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import BackupManager from "../../components/BackupManager";
import { ThemeProvider } from "../../contexts/ThemeContext";
import { createFullBackup, restoreBackup } from "../../utils/dataBackup";

vi.mock("../../utils/dbqOfflineStorage.js", () => ({
  getCacheStats: vi.fn().mockResolvedValue(null),
}));

const CLAIMS = "vet_rate_saved_claims";
const refusing = {
  open: () => {
    const request = { error: new DOMException("no", "InvalidStateError") };
    setTimeout(() => request.onerror?.({ preventDefault: () => {} }), 0);
    return request;
  },
};

const CASES = [
  ["has no database", () => ({ value: undefined })],
  ["has an empty database object", () => ({ value: null })],
  ["refuses to open a database", () => ({ value: refusing })],
  [
    "does not allow a look at it",
    () => ({
      get: () => {
        throw new DOMException("no", "SecurityError");
      },
    }),
  ],
];

let logged;

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete window.indexedDB;
  delete window.matchMedia;
});

describe.each(CASES)("a browser that %s", (_name, database) => {
  beforeEach(() =>
    Object.defineProperty(window, "indexedDB", {
      configurable: true,
      ...database(),
    }),
  );

  it("gets one plain notice in The Bunker, and no empty list or error", async () => {
    render(
      <ThemeProvider>
        <BackupManager onClose={() => {}} />
      </ThemeProvider>,
    );
    expect(
      await screen.findByText(/private windows.*Nothing here can be undone/s),
    ).toBeInTheDocument();
    expect(screen.queryByText(/There are no copies right now/)).toBeNull();
    await waitFor(() => expect(logged).not.toHaveBeenCalled());
  });

  it("changes nothing on import and says what to do", async () => {
    localStorage.setItem(CLAIMS, '[{"id":"mine"}]');
    const result = await restoreBackup(
      {
        schemaVersion: "1.1.0",
        exportDate: "2026-12-01T00:00:00.000Z",
        data: { [CLAIMS]: '[{"id":"new"}]' },
      },
      { merge: false },
    );
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/nothing was changed.*normal window/i);
    expect(result.message).not.toMatch(/free up/i);
    expect(localStorage.getItem(CLAIMS)).toBe('[{"id":"mine"}]');
  });
});

describe("a backup file", () => {
  it.each([CASES[0], CASES[1], CASES[3]])(
    "can still be made in a browser that %s",
    async (_name, database) => {
      Object.defineProperty(window, "indexedDB", {
        configurable: true,
        ...database(),
      });
      localStorage.setItem(CLAIMS, '[{"id":"mine"}]');
      const backup = await createFullBackup();
      expect(backup.data[CLAIMS]).toBe('[{"id":"mine"}]');
      expect(backup.stores.documents).toEqual([]);
    },
  );

  it("is not made without a word about the documents when they cannot be read", async () => {
    window.indexedDB = refusing;
    await expect(createFullBackup()).rejects.toThrow(/documents/);
  });
});
