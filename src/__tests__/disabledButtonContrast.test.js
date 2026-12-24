/**
 * White text on the pale grays used for turned-off buttons is 1.47 to 1 (300)
 * or 2.54 to 1 (400), so the label fades out. Each such button must use the
 * readable set of turned-off colors.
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
        /["'`][^"'`]*disabled:bg-gray-[34]00[^"'`]*["'`]/g,
      ),
    ].map(([text]) => ({ file, names: text.slice(1, -1).split(/\s+/) })),
  );

const DARK_PAIRS = [
  ["dark:disabled:bg-gray-600", "dark:disabled:text-white"],
  ["dark:disabled:bg-gray-800", "dark:disabled:text-gray-300"],
];

const unreadable = ({ names }) =>
  names.includes("text-white") &&
  !(
    names.includes("disabled:bg-gray-300") &&
    names.includes("disabled:text-gray-800") &&
    DARK_PAIRS.some((pair) => pair.every((name) => names.includes(name)))
  );

const looksTurnedOn = ({ names }) =>
  names.includes("bg-gray-600") && names.includes("dark:disabled:bg-gray-600");

describe("turned-off buttons on pale gray", () => {
  it("finds the buttons it is meant to check", () => {
    expect(classLists.length).toBeGreaterThan(10);
  });

  it("have a readable label in both themes", () => {
    expect(classLists.filter(unreadable).map(({ file }) => file)).toEqual([]);
  });

  it("do not look the same turned off as turned on", () => {
    expect(classLists.filter(looksTurnedOn).map(({ file }) => file)).toEqual(
      [],
    );
  });
});
