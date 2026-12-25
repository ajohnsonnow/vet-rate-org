/**
 * Buttons that are turned on must stay readable in the accessibility themes.
 * Each theme repaints fills or labels, so the pair it ends up with is checked
 * here, from the rules in index.css.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.join(process.cwd(), "src");
const CSS = readFileSync(path.join(SRC, "index.css"), "utf8").replaceAll(
  /\/\*[^*]*\*\//g,
  "",
);

const rules = CSS.split("}")
  .map((rule) => rule.split("{"))
  .filter((parts) => parts.length === 2)
  .map(([selector, body]) => ({
    selector: selector.replaceAll(/\s+/g, " ").trim(),
    body,
  }));

const colorIn = (body, property) =>
  body
    .split(";")
    .map((line) => line.trim())
    .find((line) => line.startsWith(`${property}:`))
    ?.match(/#[0-9a-f]+/i)?.[0];

// The last rule wins, as it does in the browser for equal selectors.
const colorOf = (theme, className, property) =>
  rules
    .filter(
      ({ selector, body }) =>
        selector.startsWith(`html.${theme}`) &&
        !selector.includes("btn-off") &&
        selector
          .split(/[\s,():]+/)
          .some((part) => part.split(/(?=\.)/).includes(`.${className}`)) &&
        colorIn(body, property),
    )
    .map(({ body }) => colorIn(body, property))
    .at(-1);

const luminance = (hex) => {
  const full = hex.length === 4 ? hex.replaceAll(/[0-9a-f]/gi, "$&$&") : hex;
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

const buttonFills = new Set(
  readdirSync(SRC, { recursive: true })
    .map(String)
    .filter((file) => file.endsWith(".jsx") && !file.includes("__tests__"))
    .flatMap((file) =>
      [
        ...readFileSync(path.join(SRC, file), "utf8").matchAll(/"([^"\n]*)"/g),
      ].map(([, text]) => text.split(/\s+/)),
    )
    .filter(
      (names) => names.includes("text-white") && names.includes("btn-off"),
    )
    .flatMap((names) => names.filter((name) => /^bg-[a-z]+-\d+$/.test(name))),
);

describe("buttons that are on, in the accessibility themes", () => {
  it("TBI Comfort: every white-label fill gets a warm, darker color", () => {
    const label = colorOf("tbi-comfort", "text-white", "color");
    expect(buttonFills.size).toBeGreaterThan(10);
    for (const name of [...buttonFills, "from-blue-600", "from-red-600"]) {
      const fill = colorOf("tbi-comfort", name, "background-color");
      expect(fill, name).toBeDefined();
      expect(contrast(fill, label), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("TBI Comfort: pale gray buttons set their label with their fill", () => {
    const fill = colorOf("tbi-comfort", "bg-gray-200", "background-color");
    const label = colorOf("tbi-comfort", "bg-gray-200", "color");
    expect(contrast(fill, label)).toBeGreaterThanOrEqual(4.5);
  });

  it("TBI Comfort: white buttons, which turn dark, get a light label", () => {
    const fill = colorOf("tbi-comfort", "bg-white", "background-color");
    const label = colorOf("tbi-comfort", "bg-white", "color");
    expect(label).toBeDefined();
    expect(contrast(fill, label)).toBeGreaterThanOrEqual(4.5);
  });

  it("Tritanopia: the teal that replaces blue holds a white label", () => {
    const brand = rules.find(
      ({ selector }) => selector === "html.cb-tritanopia",
    );
    expect(contrast(colorIn(brand.body, "--va-blue"), "#fff")).toBeGreaterThan(
      7,
    );
    for (const name of ["bg-blue-600", "from-va-blue"]) {
      const fill = colorOf("cb-tritanopia", name, "background-color");
      expect(fill, name).toBeDefined();
      expect(contrast(fill, "#ffffff"), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("Protanopia: the purple that replaces red reads on pale red", () => {
    const text = colorOf("cb-protanopia", "text-red-600", "color");
    expect(contrast(text ?? "#fee2e2", "#fee2e2")).toBeGreaterThanOrEqual(4.5);
  });

  it("Tritanopia: link buttons and the skip link stay readable", () => {
    const link = colorOf("cb-tritanopia", "text-blue-600", "color");
    const skip = colorOf("cb-tritanopia", "skip-link", "background-color");
    expect(contrast(link, "#f3f4f0")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(skip ?? "#009688", "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("High Contrast", () => {
  it("a gradient turns black and lightens its text", () => {
    const rule = rules.find(
      ({ selector }) =>
        selector.startsWith("html.cb-high-contrast:not(.dark)") &&
        selector.includes(":not(.bg-clip-text"),
    );
    expect(colorIn(rule?.body ?? "", "background-color")).toBe("#000");
    for (const name of ["--hc-ink", "--hc-muted"]) {
      const text = colorIn(rule?.body ?? "", name) ?? "#000000";
      expect(contrast(text, "#000"), name).toBeGreaterThanOrEqual(7);
    }
  });

  it("every pale gradient in the app turns white", () => {
    const rule = rules.find(
      ({ selector }) =>
        selector.startsWith("html.cb-high-contrast:not(.dark)") &&
        selector.includes(":where( .from-"),
    );
    expect(colorIn(rule?.body ?? "", "background-color")).toBe("#fff");
    const used = readdirSync(SRC, { recursive: true })
      .map(String)
      .filter((file) => file.endsWith(".jsx") && !file.includes("__tests__"))
      .flatMap((file) =>
        [
          ...readFileSync(path.join(SRC, file), "utf8").matchAll(
            /(?<![\w:-])from-[a-z]+-(?:50|100|200)(?![\w/])/g,
          ),
        ].map(([name]) => name),
      );
    const listed = (rule?.selector ?? "").match(/from-[a-z]+-\d+/g);
    expect(new Set(used).size).toBeGreaterThan(10);
    expect(listed).toEqual(expect.arrayContaining([...new Set(used)]));
  });

  it("gray links turn light on the dark footer", () => {
    const rule = rules.find(
      ({ selector, body }) =>
        selector.startsWith("html.cb-high-contrast:not(.dark)") &&
        selector.includes(".bg-gray-900") &&
        body.includes("--hc-muted"),
    );
    const text = colorIn(rule?.body ?? "", "--hc-muted") ?? "#333333";
    expect(contrast(text, "#111827")).toBeGreaterThanOrEqual(7);
  });

  it("the language button names its white label", () => {
    const source = readFileSync(
      path.join(SRC, "components", "LanguageSelector.jsx"),
      "utf8",
    );
    const button = source.slice(source.indexOf("const CompactToggleButton"));
    expect(button.match(/className="([^"]*)"/)?.[1]).toMatch(/\btext-white\b/);
  });

  it("text painted with a gradient gets a solid color", () => {
    const rule = rules.find(({ selector }) =>
      selector.startsWith("html.cb-high-contrast .bg-clip-text"),
    );
    expect(rule?.body).toContain("color: var(--hc-ink)");
  });
});
