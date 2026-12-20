/**
 * Contrast of rendered text, for jsdom, which has no CSS. Reads the colour
 * classes off the page and resolves them the way the app's own styles do: the
 * Tailwind palette, `dark:` classes, and each theme's overrides of the plain
 * classes in src/index.css, which win over both.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import loadConfig from "tailwindcss/loadConfig";
import resolveConfig from "tailwindcss/resolveConfig";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const CSS = readFileSync(path.join(ROOT, "src/index.css"), "utf8");
const palette = resolveConfig(loadConfig(path.join(ROOT, "tailwind.config.js")))
  .theme.colors;

const paletteColour = (name) => {
  const [family, shade] = name.split("-");
  return shade ? palette[family]?.[shade] : palette[family];
};

// The first definition in the file is the light theme's.
const variable = (value) => {
  const name = value.match(/^var\((--[\w-]+)\)$/)?.[1];
  return name
    ? CSS.match(new RegExp(String.raw`${name}:\s*(#[0-9a-f]+)`, "i"))[1]
    : value;
};

const PROPERTY = { text: "color", bg: "background-color" };

const THEME_SELECTOR = { light: "html:not(.dark)", dark: "html.dark" };

function themeOverride(className, kind, theme) {
  for (const [, selectors, body] of CSS.matchAll(
    /^(html(?::not\(\.dark\)|\.dark) \.[^{]+)\{([^}]*)\}/gm,
  )) {
    const names = selectors.split(",").map((part) => part.trim());
    if (!names.includes(`${THEME_SELECTOR[theme]} .${className}`)) continue;
    const value = body.match(
      new RegExp(
        String.raw`(?:^|\s)${PROPERTY[kind]}:\s*(#[0-9a-f]+|var\([^)]*\))`,
        "i",
      ),
    )?.[1];
    if (value) return variable(value);
  }
  return null;
}

function colourSetOn(element, kind, theme) {
  const named = (prefix) =>
    [...element.classList]
      .filter((name) => name.startsWith(`${prefix}${kind}-`))
      .find((name) =>
        paletteColour(name.slice(prefix.length + kind.length + 1)),
      );
  const plain = named("");
  const override = plain ? themeOverride(plain, kind, theme) : null;
  if (override) return override;
  const isDark = theme === "dark" || element.closest(".dark") !== null;
  const dark = isDark ? named("dark:") : null;
  if (dark) return paletteColour(dark.slice(`dark:${kind}-`.length));
  return plain ? paletteColour(plain.slice(kind.length + 1)) : null;
}

export function colourOf(element, kind, theme) {
  for (let at = element; at; at = at.parentElement) {
    const colour = colourSetOn(at, kind, theme);
    if (colour) return colour;
  }
  throw new Error(`No ${kind} colour found for "${element.textContent}"`);
}

function luminance(hex) {
  const full =
    hex.length === 4
      ? hex.replace(/[0-9a-f]/gi, (digit) => digit + digit)
      : hex;
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(full.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** @param {"light"|"dark"} theme */
export function contrastOf(element, theme) {
  const [high, low] = ["text", "bg"]
    .map((kind) => luminance(colourOf(element, kind, theme)))
    .sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}
