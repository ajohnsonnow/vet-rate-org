import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import { jsPDF } from "jspdf";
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

const TITLE_WIDTH_MM = 160;
const PT_PER_MM = 72 / 25.4;

// The condition name is the only 18 pt text; its box is the last filled and
// outlined path before it.
function titleBox(pdf) {
  const start = pdf.indexOf("BT\n/F2 18 Tf");
  const path = pdf.slice(0, start).trimEnd().split("\nw\n").at(-1);
  const corners = path.split("\n").filter((l) => / [lm]$/.test(l));
  const ys = corners.slice(-5).map((l) => Number(l.split(" ").at(-2)));
  const blocks = lowestLines(pdf.slice(start));
  return {
    lines: blocks[0].block
      .split("\n")
      .filter((l) => l.endsWith(") Tj"))
      .map((l) => l.slice(l.indexOf("(") + 1, -4).replace(/\\(.)/g, "$1")),
    below: blocks[2].y,
    boxBottom: Math.min(...ys),
    height: (Math.max(...ys) - Math.min(...ys)) / PT_PER_MM,
  };
}

describe("PDF with the full regulation text", () => {
  it.each([
    "5216",
    "6066",
    "6600",
    "7117",
    "7346",
    "7502",
    "8045",
    "8100",
    "8515",
  ])("keeps every long block of %s on the page", (code) => {
    const tooLow = lowestLines(pdfFor(code)).filter(
      (b) => b.lines > 0 && b.y < FOOTER_TOP_PT,
    );
    expect(tooLow.map((b) => b.block.slice(0, 160))).toEqual([]);
  });

  it("writes 'at least' signs as characters the PDF font has", () => {
    const pdf = pdfFor("7502");
    expect(pdf).toContain(">=30 mg");
  });

  it("keeps every condition name inside the title box", () => {
    const measure = new jsPDF();
    measure.setFontSize(18).setFont(undefined, "bold");
    const tooWide = [];
    const longNames = data.disabilities.filter(
      (d) => d.conditionName.length > 40,
    );
    for (const { diagnosticCode, conditionName } of longNames) {
      write.mockClear();
      const { lines, below, boxBottom } = titleBox(pdfFor(diagnosticCode));
      expect(lines.join(" "), diagnosticCode).toBe(conditionName);
      for (const line of lines)
        if (measure.getTextWidth(line) > TITLE_WIDTH_MM)
          tooWide.push(`${diagnosticCode}: ${line}`);
      expect(below, diagnosticCode).toBeGreaterThan(boxBottom);
    }
    expect(longNames.length).toBeGreaterThan(50);
    expect(tooWide).toEqual([]);
  });

  it("leaves the title box of a short name as it was", () => {
    const { lines, height } = titleBox(pdfFor("5276"));
    expect(lines).toEqual(["Flatfoot, acquired"]);
    expect(height).toBeCloseTo(28, 1);
  });
});
