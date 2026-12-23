/**
 * A dropped PDF is a document, and a document is never sent to Gemini. With
 * only a Gemini key saved there is no on-device AI to run it, so the helper
 * throws DocumentOffDeviceBlockedError. RedTeam must show that plain notice,
 * not a "Network error" that tells the veteran to check their connection.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

globalThis.DOMMatrix ??= class DOMMatrix {};
globalThis.Path2D ??= class Path2D {};
globalThis.ImageData ??= class ImageData {};

const PDF_TEXT =
  "PDFTEXTPROBE The examiner reviewed the claims file and found the knee condition is less likely than not related to service. ".repeat(
    3,
  );

vi.mock("../utils/ocr", async (importOriginal) => ({
  ...(await importOriginal()),
  analyzePDF: vi.fn(async () => ({ text: PDF_TEXT })),
}));

vi.mock("../utils/localServerClient", () => ({
  checkServerHealth: vi.fn().mockResolvedValue({ available: false }),
  chatCompletion: vi.fn(),
  getServerConfig: vi.fn(() => ({ host: "localhost", port: 8080 })),
}));

const svc = await import("../utils/unifiedAIService.js");
const { default: RedTeam } = await import("./RedTeam.jsx");

describe("RedTeam: a document with no on-device AI shows the on-device notice", () => {
  beforeEach(() => {
    localStorage.clear();
    svc.resetAICircuitBreaker();
    svc.registerSwarmEngine(null, false, false, null);
    svc.registerLocalAIEngine(null, false, false, null, false);
    vi.stubGlobal("fetch", vi.fn());
    vi.spyOn(console, "error").mockImplementation(() => {});
    svc.setAIMode(svc.AI_MODES.CLOUD);
    localStorage.setItem(
      "vetrate_gemini_key",
      "AIzaSyValidKey12345678901234567890123",
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("says the document needs an on-device AI and sends nothing to Gemini", async () => {
    render(<RedTeam onClose={() => {}} />);
    fireEvent.click(screen.getByText(/Drop-In PDF/));
    fireEvent.change(document.querySelector('input[type="file"]'), {
      target: {
        files: [new File(["x"], "l.pdf", { type: "application/pdf" })],
      },
    });
    await waitFor(() =>
      expect(screen.getByText(/Text extracted/)).toBeTruthy(),
    );
    fireEvent.click(screen.getByText(/Paste Text/));
    const button = [...document.querySelectorAll("button")].find(
      (b) =>
        /stress/i.test(b.textContent) &&
        !b.disabled &&
        !/Paste|PDF/.test(b.textContent),
    );
    fireEvent.click(button);
    await waitFor(() =>
      expect(
        screen.getByText(/can only be analyzed by an on-device AI/),
      ).toBeTruthy(),
    );
    expect(screen.queryByText(/Network error/)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});
