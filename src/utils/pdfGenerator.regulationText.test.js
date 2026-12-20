import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import { generatePDF } from "./pdfGenerator";
import data from "../data/disabilityData.json";

let write;
beforeEach(() => {
  write = vi.spyOn(fs, "writeFileSync").mockImplementation(() => {});
});
afterEach(() => write.mockRestore());

const FOOTER_TOP_PT = 60;

function pdfFor(code) {
  const entry = data.disabilities.find((d) => d.diagnosticCode === code);
  generatePDF(entry, code);
  return Buffer.from(write.mock.calls[0][1]).toString("latin1");
}

// Lowest baseline of each text block: the start height minus one line height
// for every following line.
function lowestLines(pdf) {
  return [...pdf.matchAll(/BT\n([\s\S]*?)\nET/g)].map(([, block]) => {
    const operands = (operator) =>
      block
        .split("\n")
        .find((line) => line.endsWith(` ${operator}`))
        .split(" ");
    const leading = Number(operands("TL")[0]);
    const y = Number(operands("Td")[1]);
    const lines = (block.match(/T\*/g) || []).length;
    return { y: y - lines * leading, lines, block };
  });
}

describe("PDF with the full regulation text", () => {
  it.each(["6066", "7117", "7346", "7502", "8045", "8100", "9411"])(
    "keeps every long block of %s on the page",
    (code) => {
      const tooLow = lowestLines(pdfFor(code)).filter(
        (b) => b.lines > 0 && b.y < FOOTER_TOP_PT,
      );
      expect(tooLow.map((b) => b.block.slice(0, 160))).toEqual([]);
    },
  );

  it("writes 'at least' signs as characters the PDF font has", () => {
    const pdf = pdfFor("7502");
    expect(pdf).toContain(">=30 mg");
  });
});
