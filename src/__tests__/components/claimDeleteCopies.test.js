/** Deleting claims must not promise more than it does: copies can remain. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { AUTOMATIC_COPY_NOTE } from "../../utils/autoBackup";

const source = (name) =>
  readFileSync(`src/components/${name}.jsx`, "utf8").replaceAll(/\s+/g, " ");

it("says what may remain and where to delete it", () => {
  expect(AUTOMATIC_COPY_NOTE).toMatch(/automatic copy may stay/i);
  expect(AUTOMATIC_COPY_NOTE).toMatch(/The Bunker/);
});

it.each([
  ["MyPacket", "remove this claim from your packet?"],
  ["MyPacket", "clear all saved claims?"],
  ["ClaimNavigator", "delete this claim?"],
])("%s: the question to %s carries the note", (file, question) => {
  expect(source(file)).toContain(`${question} \${AUTOMATIC_COPY_NOTE}`);
});
