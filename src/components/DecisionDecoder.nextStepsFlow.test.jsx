/**
 * The whole Decision Decoder, start to finish: a pasted letter is decoded,
 * the result ends with "What to do next", and its button closes the decoder
 * and opens the Appeals Lane Advisor.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";

globalThis.DOMMatrix ??= class DOMMatrix {};
globalThis.Path2D ??= class Path2D {};
globalThis.ImageData ??= class ImageData {};

vi.mock("../utils/aiStatementHelper", () => ({
  decodeDecision: vi.fn().mockResolvedValue({
    success: true,
    data: {
      decision_type: "Full Denial",
      plain_english: "Your tinnitus claim was denied.",
    },
  }),
  isAIAvailable: () => true,
}));
vi.mock("../utils/unifiedAIService", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, getAIStatus: () => ({ anyAvailable: true }) };
});

const { default: DecisionDecoder } = await import("./DecisionDecoder.jsx");

describe("DecisionDecoder: a decoded denial leads to the Appeals Lane Advisor", () => {
  it("closes the decoder and opens the advisor from What to do next", async () => {
    const onClose = vi.fn();
    const opened = vi.fn();
    window.addEventListener("openAppealsLaneAdvisor", opened);
    render(<DecisionDecoder onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: /Paste Text/i }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: {
        value:
          "SYNTHETIC TEST DENIAL LETTER. Service connection for tinnitus is denied.",
      },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Decode This Decision/i }),
    );
    await screen.findByText(/Your tinnitus claim was denied/i);

    const next = screen.getByRole("region", { name: "What to do next" });
    fireEvent.click(
      within(next).getByRole("button", { name: /Appeals Lane Advisor/ }),
    );

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(opened).toHaveBeenCalledTimes(1);
    window.removeEventListener("openAppealsLaneAdvisor", opened);
  });
});
