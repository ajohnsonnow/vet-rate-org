/**
 * Which crisis check runs is decided by whether the box still holds exactly
 * what the app read from the PDF, not by the privacy flag. The privacy flag
 * stays set once a PDF has been loaded (so the text stays on the device), but
 * anything the veteran types or dictates is their own words and must get the
 * typed-text check, as it did before the flag became sticky.
 * Both helpers are spied on; no wording is typed or asserted here.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

globalThis.DOMMatrix ??= class DOMMatrix {};
globalThis.Path2D ??= class Path2D {};
globalThis.ImageData ??= class ImageData {};

const PDF_TEXT =
  "PDFTEXTPROBE The examiner reviewed the claims file and found the knee condition is less likely than not related to service. ".repeat(
    3,
  );
const TYPED =
  "TYPEDPROBE My own words about my knee that I wrote myself after the box was emptied.";
const SPOKEN =
  "SPOKENPROBE words I said out loud about my knee giving way on the stairs.";

vi.mock("../utils/ocr", async (importOriginal) => ({
  ...(await importOriginal()),
  analyzePDF: vi.fn(async () => ({ text: PDF_TEXT })),
}));

vi.mock("../utils/aiStatementHelper", async (importOriginal) => ({
  ...(await importOriginal()),
  isAIAvailable: () => true,
  stressTestStatement: vi.fn(async () => ({ success: false, error: "stub" })),
}));

vi.mock("../utils/crisisWatch", async (importOriginal) => ({
  ...(await importOriginal()),
  checkTypedText: vi.fn(() => null),
}));

vi.mock("../utils/crisisInterceptor", async (importOriginal) => ({
  ...(await importOriginal()),
  scanDocumentForCrisis: vi.fn(() => false),
}));

vi.mock("./VoiceInput", () => ({
  default: ({ onTranscript }) => (
    <button type="button" onClick={() => onTranscript(SPOKEN)}>
      speak
    </button>
  ),
}));

const crisisWatch = await import("../utils/crisisWatch");
const crisisInterceptor = await import("../utils/crisisInterceptor");
const helper = await import("../utils/aiStatementHelper");
const { default: RedTeam } = await import("./RedTeam.jsx");

async function dropPdf() {
  render(<RedTeam onClose={() => {}} />);
  fireEvent.click(screen.getByText(/Drop-In PDF/));
  fireEvent.change(document.querySelector('input[type="file"]'), {
    target: {
      files: [new File(["x"], "l.pdf", { type: "application/pdf" })],
    },
  });
  await waitFor(() => expect(screen.getByText(/Text extracted/)).toBeTruthy());
  fireEvent.click(screen.getByText(/Paste Text/));
  return document.querySelector("textarea");
}

async function submit() {
  const button = [...document.querySelectorAll("button")].find(
    (b) =>
      /stress/i.test(b.textContent) &&
      !b.disabled &&
      !/Paste|PDF/.test(b.textContent),
  );
  fireEvent.click(button);
  await waitFor(() => expect(helper.stressTestStatement).toHaveBeenCalled());
}

const typedCheckCalls = () => crisisWatch.checkTypedText.mock.calls;
const documentScanCalls = () =>
  crisisInterceptor.scanDocumentForCrisis.mock.calls;

describe("RedTeam: the crisis check follows what is in the box", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("runs the document scan, not the typed check, when the PDF text is untouched", async () => {
    await dropPdf();
    await submit();
    expect(documentScanCalls()).toHaveLength(1);
    expect(typedCheckCalls()).toHaveLength(0);
  });

  it("runs the typed check after the veteran edits the PDF text", async () => {
    const box = await dropPdf();
    fireEvent.change(box, { target: { value: `${box.value} (edited)` } });
    await submit();
    expect(typedCheckCalls()).toHaveLength(1);
    expect(documentScanCalls()).toHaveLength(0);
  });

  it("runs the typed check after the box is emptied and new text typed", async () => {
    const box = await dropPdf();
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.change(box, { target: { value: TYPED } });
    await submit();
    expect(typedCheckCalls().at(-1)[0]).toBe(TYPED);
    expect(documentScanCalls()).toHaveLength(0);
  });

  it("runs the typed check after words are dictated onto the PDF text", async () => {
    await dropPdf();
    fireEvent.click(screen.getByText("speak"));
    await submit();
    expect(typedCheckCalls()).toHaveLength(1);
    expect(typedCheckCalls()[0][0]).toContain(SPOKEN);
    expect(documentScanCalls()).toHaveLength(0);
  });

  it("runs the typed check after Clear and new text", async () => {
    const box = await dropPdf();
    fireEvent.click(screen.getByText("Clear"));
    fireEvent.change(box, { target: { value: TYPED } });
    await submit();
    expect(typedCheckCalls().at(-1)[0]).toBe(TYPED);
    expect(documentScanCalls()).toHaveLength(0);
  });

  it("runs the typed check after Remove file and new text", async () => {
    await dropPdf();
    fireEvent.click(screen.getByText(/Drop-In PDF/));
    fireEvent.click(screen.getByLabelText(/remove/i));
    fireEvent.click(screen.getByText(/Paste Text/));
    fireEvent.change(document.querySelector("textarea"), {
      target: { value: TYPED },
    });
    await submit();
    expect(typedCheckCalls().at(-1)[0]).toBe(TYPED);
    expect(documentScanCalls()).toHaveLength(0);
  });

  it("runs the document scan again for a second file loaded after an edit", async () => {
    const box = await dropPdf();
    fireEvent.change(box, { target: { value: `${box.value} (edited)` } });
    fireEvent.click(screen.getByText(/Drop-In PDF/));
    fireEvent.click(screen.getByLabelText(/remove/i));
    fireEvent.change(document.querySelector('input[type="file"]'), {
      target: {
        files: [new File(["x"], "l2.pdf", { type: "application/pdf" })],
      },
    });
    await waitFor(() =>
      expect(screen.getByText(/Text extracted/)).toBeTruthy(),
    );
    fireEvent.click(screen.getByText(/Paste Text/));
    await submit();
    expect(documentScanCalls()).toHaveLength(1);
    expect(typedCheckCalls()).toHaveLength(0);
  });
});
