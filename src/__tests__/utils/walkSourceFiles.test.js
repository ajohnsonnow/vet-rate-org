import { describe, it, expect } from "vitest";
import { stripComments } from "../helpers/walkSourceFiles.js";

describe("stripComments", () => {
  it("removes line and block comments and keeps line numbers", () => {
    const out = stripComments("a(); // note\n/* kicked out\nmore */\nb();");
    expect(out).not.toMatch(/note|kicked out|more/);
    expect(out.split("\n")).toHaveLength(4);
    expect(out).toMatch(/a\(\);/);
    expect(out).toMatch(/b\(\);/);
  });

  it.each([
    ["a /* inside a string", 'const a = "image/*";\nconst t = "kicked out";\n'],
    [
      "a /* and a markdown **/** rule inside a template literal",
      "const md = `files: image/* and **/**\nkicked out here`;\nx();",
    ],
    [
      "a // inside a URL string",
      'const u = "http://a.org/x"; const s = "kicked out";',
    ],
    ["a block comment that never closes", "a /* kicked out"],
    ["a regex holding a quote", "const r = /['\"]/g;\nconst t = 'kicked out';"],
    [
      "an apostrophe in JSX text",
      "<p>Don't wait</p>\n<p>kicked out</p>\n// gone",
    ],
    [
      "template text after a block inside a template expression",
      "const t = `a ${list.map((x) => { return x; })} // kicked out`;\nz(); // gone",
    ],
    [
      "text inside and after a template expression",
      "const t = `a ${x /* c */} kicked out ${y}`;",
    ],
  ])("keeps the text after %s", (_label, src) => {
    expect(stripComments(src)).toContain("kicked out");
    expect(stripComments(src)).not.toContain("gone");
    expect(stripComments(src)).not.toContain("/* c */");
  });
});
