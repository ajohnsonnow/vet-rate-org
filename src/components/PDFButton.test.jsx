import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// The PDF maker (jspdf and friends, about 370 KB compressed) is loaded when
// the button is pressed, not with the home screen.

const result = { condition_name: "Tinnitus" };

async function renderButton() {
  vi.doMock("./BuyMeCoffee", () => ({
    default: ({ show }) => (show ? <p>thanks shown</p> : null),
  }));
  const { default: PDFButton } = await import("./PDFButton");
  render(<PDFButton result={result} searchTerm="ringing" />);
  return screen.getByRole("button", { name: /generate pdf/i });
}

beforeEach(() => {
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.doUnmock("../utils/pdfGenerator");
  vi.doUnmock("./BuyMeCoffee");
  vi.restoreAllMocks();
});

describe("PDFButton", () => {
  it("loads the PDF maker on the first press and makes the PDF", async () => {
    const generatePDF = vi.fn();
    const loaded = vi.fn();
    vi.doMock("../utils/pdfGenerator", () => {
      loaded();
      return { generatePDF };
    });
    const button = await renderButton();
    expect(loaded).not.toHaveBeenCalled();

    fireEvent.click(button);

    await waitFor(() =>
      expect(generatePDF).toHaveBeenCalledWith(result, "ringing"),
    );
    expect(loaded).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("thanks shown")).toBeInTheDocument();
    expect(button).not.toBeDisabled();
  });

  it("says so when the PDF maker cannot be loaded, and can be pressed again", async () => {
    vi.doMock("../utils/pdfGenerator", () => {
      throw new Error("Failed to fetch dynamically imported module");
    });
    const button = await renderButton();

    fireEvent.click(button);

    expect(
      await screen.findByText(
        "The PDF maker could not be loaded. Check your connection and try again.",
      ),
    ).toBeInTheDocument();
    expect(button).not.toBeDisabled();
    expect(screen.queryByText("thanks shown")).not.toBeInTheDocument();
  });

  it("shows the generator's own message when making the PDF fails", async () => {
    vi.doMock("../utils/pdfGenerator", () => ({
      generatePDF: () => {
        throw new Error("No details to print");
      },
    }));
    const button = await renderButton();

    fireEvent.click(button);

    expect(await screen.findByText("No details to print")).toBeInTheDocument();
  });
});
