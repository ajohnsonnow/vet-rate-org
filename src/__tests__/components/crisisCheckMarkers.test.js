/**
 * `data-crisis-check` takes a box out of the shared crisis check, so each use
 * must be one the check does not need: "own" on a box whose <CrisisWatch>
 * reads the same text, "secret" on a key or PIN field that is shown as text
 * only when the veteran asks.
 */
import { readFileSync, readdirSync } from "node:fs";
import { describe, it, expect } from "vitest";

const SOURCES = readdirSync("src", { recursive: true, encoding: "utf-8" })
  .filter((file) => /\.jsx?$/.test(file) && !/(\.test\.|__tests__)/.test(file))
  .map((file) => ({
    file,
    code: readFileSync(`src/${file}`, "utf-8"),
  }));

/** The opening tag of each element that carries the marker with `value`. */
function markedTags(value) {
  return SOURCES.flatMap(({ file, code }) =>
    [...code.matchAll(new RegExp(`data-crisis-check="${value}"`, "g"))].map(
      ({ index }) => {
        const start = Math.max(
          code.lastIndexOf("<input", index),
          code.lastIndexOf("<textarea", index),
        );
        const end = code.indexOf("/>", index);
        return { file, code, tag: code.slice(start, end) };
      },
    ),
  );
}

describe("data-crisis-check", () => {
  it('"own" is only on a box whose <CrisisWatch> reads its text', () => {
    const tags = markedTags("own");
    expect(tags.length).toBeGreaterThan(0);
    for (const { file, code, tag } of tags) {
      const value = tag.match(/\svalue=\{([^}]+)\}/)?.[1];
      expect(value, `${file}: the box's value`).toBeTruthy();
      const watched = [...code.matchAll(/<CrisisWatch\b[^>]*>/g)].some(
        ([watch]) => watch.includes(`text={${value}}`),
      );
      expect(watched, `${file}: <CrisisWatch text={${value}}>`).toBe(true);
    }
  });

  it('"secret" is only on a password field that can be shown as text', () => {
    const tags = markedTags("secret");
    expect(tags.length).toBeGreaterThan(0);
    for (const { file, tag } of tags) {
      expect(tag, file).toMatch(/\stype=\{\w+ \? "text" : "password"\}/);
    }
  });

  it("has no other value, and none worked out in code", () => {
    const others = SOURCES.flatMap(({ file, code }) =>
      [...code.matchAll(/data-crisis-check=(\{|"[^"]*")/g)]
        .map(([, value]) => value)
        .filter((value) => !['"own"', '"secret"'].includes(value))
        .map((value) => `${file}: ${value}`),
    );
    expect(others).toEqual([]);
  });
});
