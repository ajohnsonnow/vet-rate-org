/**
 * The knowledge base badge shows counts of public/data/diamond_knowledge.json.
 * It used to download that 8.6 MB file on every first visit to count it; the
 * counts now come from src/data/dkbStats.json, which
 * scripts/generate-dkb-stats.mjs writes. This recounts the file, so a changed
 * file with stale counts fails here until the script is run again.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { dkbStats } from "../../scripts/generate-dkb-stats.mjs";
import DKB_STATS from "../data/dkbStats.json";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");

describe("src/data/dkbStats.json", () => {
  it("matches a fresh count of public/data/diamond_knowledge.json", () => {
    const dkb = JSON.parse(read("public/data/diamond_knowledge.json"));
    expect(DKB_STATS).toEqual(dkbStats(dkb));
    expect(DKB_STATS.entryCount).toBe(dkb.entries.length);
  });

  it("is what the badge reads, and the badge no longer downloads the file", () => {
    const source = read("src/components/KnowledgeBaseStatus.jsx");
    expect(source).toContain('import DKB_STATS from "../data/dkbStats.json"');
    expect(source).not.toContain('fetch("/data/diamond_knowledge.json")');
  });

  it("is rebuilt by every build", () => {
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.scripts["generate-dkb-stats"]).toBe(
      "node scripts/generate-dkb-stats.mjs",
    );
    expect(pkg.scripts.build).toContain("npm run generate-dkb-stats");
  });
});
