import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import UnfinishedRestoreScreen from "./UnfinishedRestoreScreen";

const tools = vi.hoisted(() => ({
  restoreFromRestorePoint: vi.fn(),
  keepInterruptedRestore: vi.fn(),
  getRestorePoint: vi.fn(),
  downloadBackup: vi.fn(),
}));
vi.mock("../../utils/dataBackup", () => tools);

const realLocation = window.location;
const reload = vi.fn();
const press = (name) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...realLocation, reload },
  });
  render(<UnfinishedRestoreScreen savedAt="2026-12-01T10:00:00.000Z" />);
});

afterEach(() => {
  Object.defineProperty(window, "location", {
    configurable: true,
    value: realLocation,
  });
});

describe("UnfinishedRestoreScreen", () => {
  it("says what happened and keeps Quick Exit in reach", () => {
    expect(
      screen.getByRole("heading", { name: /did not finish/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/2026/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /quick exit/i }),
    ).toBeInTheDocument();
  });

  it("warns that putting the earlier data back removes later work", () => {
    expect(
      screen.getByText(/removes anything you added after the restore/i),
    ).toBeInTheDocument();
  });

  it("puts the earlier data back, then reloads", async () => {
    tools.restoreFromRestorePoint.mockResolvedValue({ success: true });
    press(/put my earlier data back/i);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(tools.keepInterruptedRestore).not.toHaveBeenCalled();
  });

  it("stays, says why, and offers the download when that fails", async () => {
    tools.restoreFromRestorePoint.mockResolvedValue({
      success: false,
      message: "No room.",
    });
    press(/put my earlier data back/i);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /No room\..*still saved on this device/,
    );
    expect(reload).not.toHaveBeenCalled();

    tools.getRestorePoint.mockResolvedValue({ backup: { data: {} } });
    press(/download my earlier data/i);
    await vi.waitFor(() =>
      expect(tools.downloadBackup).toHaveBeenCalledWith({ data: {} }),
    );
    expect(reload).not.toHaveBeenCalled();
  });

  it("keeps what is there when asked, then reloads", async () => {
    tools.keepInterruptedRestore.mockResolvedValue(undefined);
    press(/keep what is here now/i);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(tools.restoreFromRestorePoint).not.toHaveBeenCalled();
  });
});
