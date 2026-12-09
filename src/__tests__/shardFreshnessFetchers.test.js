import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { SOURCES } from "../../scripts/dkb-sharding/check-shard-freshness.mjs";

const REPO_ROOT = path.resolve(__dirname, "..", "..");

describe("dkb-freshness workflow provisions every fetcher's dependencies", () => {
  const workflow = readFileSync(
    path.join(REPO_ROOT, ".github", "workflows", "dkb-freshness.yml"),
    "utf8",
  );
  const lines = workflow.split(/\r?\n/);
  const installLine = lines.findIndex((l) => /^\s*run:\s*npm ci\b/.test(l));
  const shardLine = lines.findIndex((l) =>
    l.includes("check-shard-freshness.mjs"),
  );

  const thirdPartyImports = (file) => {
    const src = readFileSync(path.join(REPO_ROOT, file), "utf8");
    return [...src.matchAll(/^import\s[^;]*?from\s+["']([^"']+)["']/gm)]
      .map((m) => m[1])
      .filter((spec) => !spec.startsWith(".") && !spec.startsWith("node:"));
  };

  const needsInstall = SOURCES.filter((s) => s.kind === "live-fetch").filter(
    (s) => thirdPartyImports(s.fetcher).length > 0,
  );

  it("has live fetchers that import npm packages (so the install matters)", () => {
    expect(needsInstall.map((s) => s.id)).toEqual(
      expect.arrayContaining(["rate-tables", "fedcir", "ogc"]),
    );
  });

  it("installs dependencies, from the lockfile, before the shard check runs", () => {
    expect(shardLine).toBeGreaterThan(-1);
    expect(installLine).toBeGreaterThan(-1);
    expect(installLine).toBeLessThan(shardLine);
  });

  it("installs without running package lifecycle scripts", () => {
    expect(lines[installLine]).toMatch(/--ignore-scripts/);
  });
});
