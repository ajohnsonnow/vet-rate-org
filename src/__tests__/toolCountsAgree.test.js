// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

import { TOOLKIT_CATEGORIES, getTotalToolCount } from "../data/toolkitData";

// The tool registry is src/data/toolkitData.js: the total is the sum of
// TOOLKIT_CATEGORIES[].tools.length. Pages that cannot read it at runtime
// (the HTML shell, the manifest, the build config, static pages) state no total,
// because the typed numbers had drifted to 39, 42 and 44 while the registry
// said 45. Pages that do state a total must state the registry's.

const read = (path) => readFileSync(path, "utf8");
const TOTAL = getTotalToolCount();

describe("the tool registry", () => {
  it("counts each tool once", () => {
    const names = TOOLKIT_CATEGORIES.flatMap((c) => c.tools.map((t) => t.name));
    expect(names).toHaveLength(TOTAL);
    expect(new Set(names).size).toBe(TOTAL);
  });

  it.each([
    ["Muster Call", "evidenceBuilding"],
    ["Publications Library", "supportResources"],
    ["Knowledge Base Timeline", "supportResources"],
  ])("lists %s, which opens from the app's own buttons", (name, category) => {
    const { tools } = TOOLKIT_CATEGORIES.find((c) => c.id === category);
    expect(tools.map((t) => t.name)).toContain(name);
  });
});

describe("pages that cannot read the registry state no total", () => {
  const TYPED_TOTAL =
    /\b\d+\+?\s*(Pro Tools|professional(-grade)? tools|free tools|tools on Vet-Rate)|all \d+ tools|\(\d+ tools\):/i;

  it.each([
    "index.html",
    "vite.config.js",
    "public/manifest.json",
    "public/support.html",
    "AGENTS.md",
    "docs/AI_ASSISTANT_NAVIGATOR.md",
    "scripts/pre-deploy-check.js",
  ])("%s", (page) => {
    expect(read(page)).not.toMatch(TYPED_TOTAL);
  });

  it("the FAQ states no total, only per-category counts", () => {
    expect(read("public/faq.html")).not.toMatch(
      /\b\d+\+?\s*(Pro Tools|professional(-grade)? tools|free tools)/i,
    );
  });
});

describe("pages that state a total state the registry's", () => {
  const STATED =
    /\b(\d+)\+?\s*(professional-grade tools|professional tools|specialized tools|production tools|major tools|Professional Tools)/gi;

  it.each(["README.md", "docs/index.md", "AGENTIC_VALUE_PROPOSITION.md"])(
    "%s",
    (page) => {
      const stated = [...read(page).matchAll(STATED)].map((m) => Number(m[1]));
      expect(stated.length).toBeGreaterThan(0);
      expect(stated.filter((n) => n !== TOTAL)).toEqual([]);
    },
  );
});

describe("the category counts and lists in the README and the FAQ match the registry", () => {
  it.each(["README.md", "public/faq.html"])("%s", (page) => {
    const text = read(page);
    for (const { title, tools } of TOOLKIT_CATEGORIES) {
      const line = text
        .split("\n")
        .find((l) => l.includes(title) && /\(\d+ tools\)/.test(l));
      expect(line, title).toBeTruthy();
      expect(line, title).toContain(`(${tools.length} tools)`);
      const listed = line
        .slice(line.indexOf("tools):") + 7)
        .replace(/<\/?[a-z]+>/g, "")
        .split(",")
        .map((name) => name.trim());
      expect(listed, title).toEqual(tools.map((t) => t.name));
    }
  });
});
