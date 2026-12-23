import { describe, it, expect, vi } from "vitest";

const recognize = vi.fn();

vi.mock("tesseract.js", () => {
  const createWorker = vi.fn(async () => ({
    recognize,
    terminate: vi.fn(async () => {}),
  }));
  return { default: { createWorker }, createWorker };
});

const { performOCR } = await import("../visionSimulator.js");

describe("performOCR line and word counts", () => {
  it("asks for block output and counts lines and words from it", async () => {
    recognize.mockResolvedValue({
      data: {
        text: "DD 214\nCERTIFICATE OF RELEASE",
        confidence: 91,
        blocks: [
          {
            paragraphs: [
              {
                lines: [
                  { words: [{ text: "DD" }, { text: "214" }] },
                  {
                    words: [
                      { text: "CERTIFICATE" },
                      { text: "OF" },
                      { text: "RELEASE" },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    });

    const result = await performOCR(new Blob(["x"]));

    expect(recognize).toHaveBeenCalledWith(
      expect.anything(),
      {},
      expect.objectContaining({ blocks: true }),
    );
    expect(result).toMatchObject({ lines: 2, words: 5, confidence: 91 });
  });

  it("returns zero counts when no blocks come back", async () => {
    recognize.mockResolvedValue({ data: { text: "", confidence: 0 } });
    const result = await performOCR(new Blob(["x"]));
    expect(result).toMatchObject({ lines: 0, words: 0 });
  });
});
