/**
 * While a cloud request is running, the backup list's Refresh, Restore and
 * Delete buttons stay in the keyboard's reach (aria-disabled, not disabled,
 * which would drop focus to the page) and do nothing when pressed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { ThemeProvider } from "../../contexts/ThemeContext";
import { createFakeCloud } from "../helpers/fakeCloud";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDB";

vi.mock("idb-keyval", () => import("../helpers/fakeKeyval"));

let cloud;
let confirmSpy;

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
  cloud.files.set("file_a", { name: "backup-a.json", text: "{}" });
  window.gapi = cloud.gapi;
  window.google = cloud.google;
  vi.stubGlobal("fetch", cloud.fetch);
  confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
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

async function openBackupsTabWithOneBackup() {
  const { default: Screen } =
    await import("../../components/MultiCloudManager.jsx");
  render(
    <ThemeProvider>
      <Screen onClose={() => {}} />
    </ThemeProvider>,
  );
  fireEvent.click(screen.getAllByRole("button", { name: /^connect/i })[0]);
  await screen.findByText(/connected!|found 1 backup/i);
  fireEvent.click(screen.getByRole("button", { name: /backups/i }));
  await screen.findByText("backup-a.json");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: /refresh/i })).toBeEnabled(),
  );
}

// Make the next list request hang so the screen stays busy.
function holdNextListRequest() {
  const { list } = cloud.gapi.client.drive.files;
  const listSpy = vi.fn();
  cloud.gapi.client.drive.files.list = (...args) => {
    listSpy();
    return new Promise(() => {}).then(() => list(...args));
  };
  return listSpy;
}

describe("MultiCloudManager backup list while busy", () => {
  it("keeps Refresh focusable and ignores a second press", async () => {
    await openBackupsTabWithOneBackup();
    const listSpy = holdNextListRequest();
    const refresh = screen.getByRole("button", { name: /refresh/i });
    fireEvent.click(refresh);
    await waitFor(() =>
      expect(refresh).toHaveAttribute("aria-disabled", "true"),
    );
    expect(refresh).not.toBeDisabled();
    expect(listSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(refresh);
    expect(listSpy).toHaveBeenCalledTimes(1);
  });

  it("keeps Delete and Restore focusable and ignores a press", async () => {
    await openBackupsTabWithOneBackup();
    holdNextListRequest();
    fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
    const del = screen.getByRole("button", { name: "Delete" });
    const restore = screen.getByRole("button", { name: "Restore" });
    await waitFor(() => expect(del).toHaveAttribute("aria-disabled", "true"));
    expect(del).not.toBeDisabled();
    expect(restore).toHaveAttribute("aria-disabled", "true");
    expect(restore).not.toBeDisabled();

    fireEvent.click(del);
    fireEvent.click(restore);
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(cloud.deletes).toEqual([]);
    expect(
      screen.queryByPlaceholderText(/enter backup passphrase/i),
    ).toBeNull();
  });

  it("drops the hover colour while busy and has it back when idle", async () => {
    await openBackupsTabWithOneBackup();
    const names = ["Delete", "Restore", /refresh/i];
    const buttons = () =>
      names.map((name) => screen.getByRole("button", { name }));
    buttons().forEach((button) => expect(button.className).toContain("hover:"));

    holdNextListRequest();
    fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
    await waitFor(() =>
      expect(buttons()[0]).toHaveAttribute("aria-disabled", "true"),
    );
    buttons().forEach((button) => {
      expect(button.className).not.toContain("hover:");
      expect(button).toHaveAttribute("aria-disabled", "true");
    });
  });

  it("deletes normally when idle", async () => {
    await openBackupsTabWithOneBackup();
    const del = screen.getByRole("button", { name: "Delete" });
    expect(del).not.toHaveAttribute("aria-disabled", "true");
    fireEvent.click(del);
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(cloud.files.size).toBe(0));
  });
});

describe("MultiCloudManager backup list when a load is superseded", () => {
  it("keeps the list from the newer load when the first load times out later", async () => {
    const { default: Screen } =
      await import("../../components/MultiCloudManager.jsx");
    const { list } = cloud.gapi.client.drive.files;
    let calls = 0;
    cloud.gapi.client.drive.files.list = (...args) => {
      calls += 1;
      return calls === 1 ? new Promise(() => {}) : list(...args);
    };
    render(
      <ThemeProvider>
        <Screen onClose={() => {}} />
      </ThemeProvider>,
    );
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.click(screen.getAllByRole("button", { name: /^connect/i })[0]);
      await vi.advanceTimersByTimeAsync(500);
      expect(calls).toBeGreaterThanOrEqual(2);
      fireEvent.click(screen.getByRole("button", { name: /backups/i }));
      await vi.advanceTimersByTimeAsync(500);
      expect(screen.getByText("backup-a.json")).toBeInTheDocument();

      await vi.advanceTimersByTimeAsync(31_000);

      expect(screen.getByText("backup-a.json")).toBeInTheDocument();
      expect(screen.queryByText(/failed to load backups/i)).toBeNull();
      expect(
        screen.getByRole("button", { name: /refresh/i }),
      ).not.toHaveAttribute("aria-disabled", "true");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("MultiCloudManager Disconnect while a request is running", () => {
  const openProviders = () =>
    fireEvent.click(screen.getByRole("button", { name: /connect accounts/i }));

  it("is disabled while a delete is in flight and back when it is done", async () => {
    await openBackupsTabWithOneBackup();
    const realDelete = cloud.gapi.client.drive.files.delete;
    let finishDelete;
    cloud.gapi.client.drive.files.delete = (...args) =>
      new Promise((resolve) => {
        finishDelete = () => resolve(realDelete(...args));
      });
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(finishDelete).toBeTypeOf("function"));

    openProviders();
    const disconnect = screen.getAllByRole("button", {
      name: /disconnect/i,
    })[0];
    expect(disconnect).toBeDisabled();
    fireEvent.click(disconnect);
    expect(screen.queryByText("Disconnected")).toBeNull();

    await act(async () => finishDelete());
    await waitFor(() => expect(disconnect).toBeEnabled());
  });

  it("ignores a list that answers after Disconnect", async () => {
    await openBackupsTabWithOneBackup();
    const { list } = cloud.gapi.client.drive.files;
    let answerLate;
    cloud.gapi.client.drive.files.list = (...args) => {
      if (answerLate) return list(...args);
      const answer = list(...args);
      return new Promise((resolve) => {
        answerLate = () => resolve(answer);
      });
    };
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
      await vi.advanceTimersByTimeAsync(100);
      expect(answerLate).toBeTypeOf("function");
      openProviders();
      const disconnect = screen.getAllByRole("button", {
        name: /disconnect/i,
      })[0];
      expect(disconnect).toBeDisabled();

      await vi.advanceTimersByTimeAsync(31_000);
      expect(disconnect).toBeEnabled();
      fireEvent.click(disconnect);
      await vi.advanceTimersByTimeAsync(100);
      expect(
        screen.getAllByRole("button", { name: /^connect$/i })[0],
      ).toBeInTheDocument();

      answerLate();
      await vi.advanceTimersByTimeAsync(100);
      fireEvent.click(screen.getByRole("button", { name: /backups/i }));

      expect(screen.queryByText(/found \d+ backup/i)).toBeNull();
      expect(screen.queryByText("backup-a.json")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("MultiCloudManager backup list after a delete, and its buttons' look", () => {
  it("stops waiting for the list after a delete and says so, never a spinner forever", async () => {
    await openBackupsTabWithOneBackup();
    holdNextListRequest();
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout"],
      shouldAdvanceTime: true,
    });
    try {
      fireEvent.click(screen.getByRole("button", { name: "Delete" }));
      await waitFor(() => expect(cloud.files.size).toBe(0));
      const refresh = screen.getByRole("button", { name: /refresh/i });
      await waitFor(() =>
        expect(refresh).toHaveAttribute("aria-disabled", "true"),
      );

      await vi.advanceTimersByTimeAsync(31_000);

      await waitFor(() =>
        expect(refresh).not.toHaveAttribute("aria-disabled", "true"),
      );
      expect(
        screen.getByText(/did not answer.*(list|refresh)/i),
      ).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
