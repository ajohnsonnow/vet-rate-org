import { describe, it, expect } from "vitest";
import { readdirSync } from "node:fs";
import { join } from "node:path";

// Everything in public/ is served. The knowledge scripts write dated backups
// into public/data, and old copies keep outdated legal text online.
describe("public/ holds no backup copies", () => {
  it("has no file or folder named as a backup", () => {
    const entries = readdirSync(join(process.cwd(), "public"), {
      recursive: true,
    }).map((entry) => String(entry).replaceAll("\\", "/"));
    expect(entries).toContain("data/diamond_knowledge.json");
    expect(
      entries.filter((entry) =>
        /backup|pre_separation|(?:\.bak$)/i.test(entry),
      ),
    ).toEqual([]);
  });
});
