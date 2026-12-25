/**
 * A filled button that is turned off uses `btn-off` from index.css: one solid
 * gray with a readable label in every theme. Fading it (`disabled:opacity-*`)
 * or graying it with utilities washes the label out, and the hover and
 * accessibility-theme rules override those utilities.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.join(process.cwd(), "src");
const CSS = readFileSync(path.join(SRC, "index.css"), "utf8");

const inSelectTag = (before) =>
  before.slice(before.lastIndexOf("<")).startsWith("<select");

const classLists = readdirSync(SRC, { recursive: true })
  .map(String)
  .filter((file) => /\.jsx?$/.test(file) && !file.includes("__tests__"))
  .flatMap((file) =>
    [
      ...readFileSync(path.join(SRC, file), "utf8").matchAll(
        /"([^"\n]*)"|`([^`]*)`/g,
      ),
    ]
      .filter(({ index, input }) => !inSelectTag(input.slice(0, index)))
      .map(([, quoted, template]) => ({
        file: path.basename(file),
        names: (quoted ?? template).split(/\s+/),
      })),
  );

const has = (names, pattern) => names.some((name) => pattern.test(name));

const isFilled = (names) =>
  has(names, /^(bg|from)-(?!white|transparent|gradient)/);

const washedOut = ({ names }) =>
  has(names, /^disabled:bg-gray-[34]00$/) ||
  (isFilled(names) && has(names, /^disabled:opacity-/)) ||
  (names.includes("bg-gray-400") && names.includes("cursor-not-allowed"));

const luminance = (hex) => {
  const full = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, "$&$&") : hex;
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(full.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (one, two) => {
  const [low, high] = [luminance(one), luminance(two)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
};

const colorIn = (body, property) =>
  body
    .split(";")
    .map((line) => line.trim())
    .find((line) => line.startsWith(`${property}:`))
    ?.match(/#[0-9a-f]+/i)?.[0];

const offColors = CSS.replaceAll(/\/\*[^*]*\*\//g, "")
  .split("}")
  .map((rule) => rule.split("{"))
  .filter(([selector]) => selector.includes(".btn-off"))
  .map(([selector, body]) => ({
    selector: selector.trim(),
    fill: colorIn(body, "background-color"),
    text: colorIn(body, "color"),
  }))
  .filter(({ fill }) => fill);

describe("filled buttons that are turned off", () => {
  it("use btn-off, not a fade or a gray utility", () => {
    expect(
      classLists.filter(washedOut).map(({ file, names }) => {
        return `${file} ${names.join(" ").slice(0, 60)}`;
      }),
    ).toEqual([]);
  });

  it("are found by this test", () => {
    const users = classLists.filter(({ names }) => names.includes("btn-off"));
    expect(users.length).toBeGreaterThan(100);
  });

  it("have a readable label in every theme", () => {
    expect(offColors.length).toBeGreaterThanOrEqual(5);
    for (const { selector, fill, text } of offColors) {
      expect(contrast(fill, text), selector).toBeGreaterThanOrEqual(4.5);
    }
  });
});
