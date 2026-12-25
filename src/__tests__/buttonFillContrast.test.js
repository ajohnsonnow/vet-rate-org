/**
 * White labels on buttons that can be turned off need 4.5 to 1 while the
 * button is on. Flat fills go through the `.text-white` rules in index.css; a
 * gradient has no such rule, so each of its colors must be dark enough.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import loadConfig from "tailwindcss/loadConfig";
import resolveConfig from "tailwindcss/resolveConfig";

const ROOT = process.cwd();
const SRC = path.join(ROOT, "src");
const CSS = readFileSync(path.join(SRC, "index.css"), "utf8");
const palette = resolveConfig(loadConfig(path.join(ROOT, "tailwind.config.js")))
  .theme.colors;

const darkened = new Map(
  [
    ...CSS.matchAll(
      /^\.text-white(:is\([^)]*\)|\.bg-[\w-]+) \{\s*background-color: (#[0-9a-f]{6})/gm,
    ),
  ].flatMap(([, selector, color]) =>
    [...selector.matchAll(/\.(bg-[\w-]+)/g)].map(([, name]) => [name, color]),
  ),
);

// The brand blues are CSS variables, not hex, and are checked elsewhere.
const fillOf = (name) => {
  const [, family, shade] = name.match(/^(?:bg|from|via|to)-([a-z]+)-(\d+)$/);
  const color = darkened.get(name) ?? palette[family]?.[shade];
  return color?.startsWith("#") ? color : null;
};

const onWhite = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
};

const fills = readdirSync(SRC, { recursive: true })
  .map(String)
  .filter((file) => /\.jsx?$/.test(file) && !file.includes("__tests__"))
  .flatMap((file) =>
    [
      ...readFileSync(path.join(SRC, file), "utf8").matchAll(
        /"([^"\n]*)"|`([^`]*)`/g,
      ),
    ]
      .map(([, quoted, template]) => (quoted ?? template).split(/\s+/))
      .filter(
        (names) =>
          names.includes("text-white") &&
          names.some((name) => /^(disabled:|btn-off$)/.test(name)),
      )
      .flatMap((names) =>
        names
          .filter((name) => /^(bg|from|via|to)-[a-z]+-\d+$/.test(name))
          .map((name) => ({ file: path.basename(file), name })),
      ),
  );

describe("white labels on buttons that can be turned off", () => {
  it("finds the buttons it is meant to check", () => {
    expect(fills.length).toBeGreaterThan(60);
  });

  it("reach 4.5 to 1 on every color of the fill", () => {
    const tooPale = fills
      .filter(({ name }) => fillOf(name) && onWhite(fillOf(name)) < 4.5)
      .map(({ file, name }) => `${file} ${name}`);
    expect(tooPale).toEqual([]);
  });
});

// The brand ramp (blue, cyan, indigo) reaches 4.5 to 1 at step 600.
const isPale = (name) => {
  const color = fillOf(name);
  if (color) return onWhite(color) < 4.5;
  const [, family, shade] = name.split("-");
  return /^(blue|cyan|indigo)$/.test(family) && Number(shade) < 600;
};

describe("white labels while the pointer is over them", () => {
  const steps = readdirSync(SRC, { recursive: true })
    .map(String)
    .filter((file) => /\.jsx?$/.test(file) && !file.includes("__tests__"))
    .flatMap((file) =>
      [
        ...readFileSync(path.join(SRC, file), "utf8").matchAll(/"([^"\n]*)"/g),
      ].map(([, text]) => ({
        file: path.basename(file),
        names: text.split(/\s+/),
      })),
    )
    .filter(({ names }) => names.includes("text-white"))
    .map(({ file, names }) => ({
      file,
      rest: names.filter((n) => /^(bg|from|via|to)-[a-z]+-\d+$/.test(n)),
      hover: names
        .filter((n) => /^hover:(bg|from|via|to)-[a-z]+-\d+$/.test(n))
        .map((n) => n.slice("hover:".length)),
    }))
    .filter(({ rest, hover }) => rest.length > 0 && hover.length > 0);

  it("stay readable wherever the resting button is readable", () => {
    const tooPale = steps
      .filter(({ rest }) => !rest.some(isPale))
      .flatMap(({ file, hover }) =>
        hover
          .filter(
            (name) =>
              !CSS.includes(`.hover\\:${name}:hover`) &&
              !CSS.includes(`.hover\\:${name},`) &&
              !CSS.includes(`.hover\\:${name})`) &&
              isPale(name),
          )
          .map((name) => `${file} ${name}`),
      );
    expect(steps.length).toBeGreaterThan(60);
    expect(tooPale).toEqual([]);
  });
});

describe("gradient buttons with a white label", () => {
  it("use only colors that are dark enough, at rest and on hover", () => {
    const steps = readdirSync(SRC, { recursive: true })
      .map(String)
      .filter((file) => file.endsWith(".jsx") && !file.includes("__tests__"))
      .flatMap((file) =>
        readFileSync(path.join(SRC, file), "utf8")
          .split("<button")
          .slice(1)
          .map((part) => part.split("</button>")[0])
          .flatMap((part) => [...part.matchAll(/"([^"\n]*)"/g)])
          .map(([, text]) => text.split(/\s+/))
          .filter(
            (names) =>
              names.includes("text-white") &&
              names.some((name) => name.startsWith("bg-gradient-to-")),
          )
          .flat()
          .filter((name) => /^(hover:)?(from|via|to)-[a-z]+-\d+$/.test(name))
          .map((name) => ({ file: path.basename(file), name })),
      );
    const tooPale = steps
      .filter(({ name }) => isPale(name.replace("hover:", "")))
      .map(({ file, name }) => `${file} ${name}`);
    expect(steps.length).toBeGreaterThan(100);
    expect(tooPale).toEqual([]);
  });
});
