import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SCRIPT = path.join(ROOT, "scripts/legal-ingestion/apply-smc-rates.mjs");
const SMC_FILE = path.join(ROOT, "src/data/vaSmcRatesHistorical.js");

function runScript() {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { status: 0, output: stdout };
  } catch (error) {
    return {
      status: error.status,
      output: `${error.stderr ?? ""}${error.stdout ?? ""}`,
    };
  }
}

describe("apply-smc-rates.mjs is retired", () => {
  it("exits non-zero, points to the generator and leaves the SMC table untouched", () => {
    const before = readFileSync(SMC_FILE);
    const run = runScript();
    expect(run.status).not.toBe(0);
    expect(run.output).toContain("node scripts/generate-va-rates.mjs");
    expect(readFileSync(SMC_FILE).equals(before)).toBe(true);
  });
});
