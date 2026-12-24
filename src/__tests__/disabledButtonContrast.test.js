/**
 * White text on the pale gray used for turned-off buttons is 1.47 to 1, so the
 * label disappears. Each such button must also set its turned-off text color.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.join(process.cwd(), "src");

const classLists = readdirSync(SRC, { recursive: true })
  .map(String)
  .filter((file) => /\.jsx?$/.test(file) && !file.includes("__tests__"))
  .flatMap((file) =>
    [
      ...readFileSync(path.join(SRC, file), "utf8").matchAll(
        /["'`][^"'`]*disabled:bg-gray-300[^"'`]*["'`]/g,
      ),
    ].map(([text]) => ({ file, names: text.slice(1, -1).split(/\s+/) })),
  );

const unreadable = ({ names }) =>
  names.includes("text-white") &&
  !(
    names.includes("disabled:text-gray-800") &&
    names.includes("dark:disabled:bg-gray-600") &&
    names.includes("dark:disabled:text-white")
  );

describe("turned-off buttons on pale gray", () => {
  it("finds the buttons it is meant to check", () => {
    expect(classLists.length).toBeGreaterThan(10);
  });

  it("have a readable label in both themes", () => {
    expect(classLists.filter(unreadable).map(({ file }) => file)).toEqual([]);
  });
});
