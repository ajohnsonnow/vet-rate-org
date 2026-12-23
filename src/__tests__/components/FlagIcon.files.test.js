import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FLAG_CODE_MAP } from "../../components/FlagIcon";

const codes = [...new Set(Object.values(FLAG_CODE_MAP).filter(Boolean))];

describe("flags are served from this site", () => {
  it("has a country code to check", () => {
    expect(codes.length).toBeGreaterThan(20);
  });

  it.each(codes)("public/flags/4x3/%s.svg exists and is an SVG", (code) => {
    const file = resolve(process.cwd(), "public/flags/4x3", `${code}.svg`);
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, "utf8")).toContain("<svg");
  });

  it("the component source names no other host", () => {
    const source = readFileSync(
      resolve(process.cwd(), "src/components/FlagIcon.jsx"),
      "utf8",
    );
    expect(source).not.toMatch(/https?:\/\/(?!flagicons\.lipis\.dev)/);
  });
});
