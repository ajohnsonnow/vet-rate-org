/**
 * The privacy policy says the full text of a document is never sent to
 * Gemini. RedTeam's Drop-In PDF fills the statement box with text the app
 * read from the PDF. Editing that box used to mark the text "typed", so the
 * whole PDF text could go to Gemini as a context call. The document flag now
 * changes only through Remove file or the Clear button; typing, deleting,
 * pasting and dictating never clear it.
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

vi.mock("../utils/ocr", async (importOriginal) => ({
  ...(await importOriginal()),
  analyzePDF: vi.fn(async () => ({ text: PDF_TEXT })),
}));

vi.mock("../utils/aiStatementHelper", async (importOriginal) => ({
  ...(await importOriginal()),
  isAIAvailable: () => true,
  stressTestStatement: vi.fn(async () => ({ success: false, error: "stub" })),
}));

vi.mock("./VoiceInput", () => ({
  default: ({ onTranscript }) => (
    <button type="button" onClick={() => onTranscript(SPOKEN)}>
      speak
    </button>
  ),
}));

const TYPED =
  "My own statement about my knee pain that I typed after emptying the box.";

const SPOKEN =
  "SPOKENWORDS my knee gives out on the stairs and I cannot kneel at work.";

const helper = await import("../utils/aiStatementHelper");
const { default: RedTeam } = await import("./RedTeam.jsx");

function stressButton() {
  return [...document.querySelectorAll("button")].find(
    (b) =>
      /stress/i.test(b.textContent) &&
      !b.disabled &&
      !/Paste|PDF/.test(b.textContent),
  );
}

async function dropPdf() {
  fireEvent.click(screen.getByText(/Drop-In PDF/));
  const input = document.querySelector('input[type="file"]');
  fireEvent.change(input, {
    target: {
      files: [new File(["x"], "letter.pdf", { type: "application/pdf" })],
    },
  });
  await waitFor(() => expect(screen.getByText(/Text extracted/)).toBeTruthy());
  fireEvent.click(screen.getByText(/Paste Text/));
  return document.querySelector("textarea");
}

async function submitAndRead() {
  fireEvent.click(stressButton());
  await waitFor(() => expect(helper.stressTestStatement).toHaveBeenCalled());
  const calls = helper.stressTestStatement.mock.calls;
  return calls[calls.length - 1];
}

describe("RedTeam: text the app read from a PDF stays a document", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("is still sent as a document after the veteran edits the box", async () => {
    render(<RedTeam onClose={() => {}} />);
    const box = await dropPdf();
    expect(box.value).toContain("PDFTEXTPROBE");
    fireEvent.change(box, { target: { value: `${box.value} (edited)` } });
    const [text, options] = await submitAndRead();
    expect(text).toContain("PDFTEXTPROBE");
    expect(options.isDocument).toBe(true);
  });

  it("is still a document when the box is emptied and the PDF text is put back", async () => {
    render(<RedTeam onClose={() => {}} />);
    const box = await dropPdf();
    const original = box.value;
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.change(box, { target: { value: original } });
    const [text, options] = await submitAndRead();
    expect(text).toContain("PDFTEXTPROBE");
    expect(options.isDocument).toBe(true);
  });

  it("is still a document when the box is emptied and new text is typed", async () => {
    render(<RedTeam onClose={() => {}} />);
    const box = await dropPdf();
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.change(box, { target: { value: TYPED } });
    const [text, options] = await submitAndRead();
    expect(text).toBe(TYPED);
    expect(options.isDocument).toBe(true);
  });

  it("sends new typed text as context after the Clear button", async () => {
    render(<RedTeam onClose={() => {}} />);
    const box = await dropPdf();
    fireEvent.click(screen.getByText("Clear"));
    expect(box.value).toBe("");
    fireEvent.change(box, { target: { value: TYPED } });
    const [text, options] = await submitAndRead();
    expect(text).toBe(TYPED);
    expect(options.isDocument).toBe(false);
  });

  it("sends new typed text as context once the file has been removed", async () => {
    render(<RedTeam onClose={() => {}} />);
    await dropPdf();
    fireEvent.click(screen.getByText(/Drop-In PDF/));
    fireEvent.click(screen.getByLabelText(/remove/i));
    fireEvent.click(screen.getByText(/Paste Text/));
    const box = document.querySelector("textarea");
    expect(box.value).toBe("");
    fireEvent.change(box, { target: { value: TYPED } });
    const [text, options] = await submitAndRead();
    expect(text).toBe(TYPED);
    expect(options.isDocument).toBe(false);
  });

  it("keeps the document flag when words are dictated onto the PDF text", async () => {
    render(<RedTeam onClose={() => {}} />);
    await dropPdf();
    fireEvent.click(screen.getByText("speak"));
    const [text, options] = await submitAndRead();
    expect(text).toContain("PDFTEXTPROBE");
    expect(text).toContain(SPOKEN);
    expect(options.isDocument).toBe(true);
  });

  it("sends dictated words as context when the box was empty", async () => {
    render(<RedTeam onClose={() => {}} />);
    await dropPdf();
    fireEvent.click(screen.getByText("Clear"));
    fireEvent.click(screen.getByText("speak"));
    const [text, options] = await submitAndRead();
    expect(text).toBe(SPOKEN);
    expect(options.isDocument).toBe(false);
  });
});
