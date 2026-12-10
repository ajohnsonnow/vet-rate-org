import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import {
  EXIT_ALL_FETCHERS_FAILED,
  fetchPhaseExitCode,
} from "../../scripts/legal-ingestion/run-all.mjs";

const read = (p) => readFileSync(join(process.cwd(), p), "utf8");

/**
 * When every source fetch failed, run-all used to exit 0. The weekly workflow
 * reads 0 as "nothing changed", so a source that stayed down left a green run
 * and no issue. The exit code is now one the workflow files an issue for.
 */
describe("run-all: every source fetch failed", () => {
  it("ends the run with its own exit code", () => {
    expect(fetchPhaseExitCode(1, 0)).toBe(EXIT_ALL_FETCHERS_FAILED);
    expect(fetchPhaseExitCode(3, 0)).toBe(EXIT_ALL_FETCHERS_FAILED);
  });

  it("lets the run go on when at least one source was fetched", () => {
    expect(fetchPhaseExitCode(1, 1)).toBeNull();
    expect(fetchPhaseExitCode(3, 1)).toBeNull();
  });

  it("lets the run go on when every fetcher was skipped on purpose", () => {
    expect(fetchPhaseExitCode(0, 0)).toBeNull();
  });

  it("uses a code of its own: not 0 (no change), 1 (pipeline failure) or 2 (changes found)", () => {
    expect(Number.isInteger(EXIT_ALL_FETCHERS_FAILED)).toBe(true);
    expect([0, 1, 2]).not.toContain(EXIT_ALL_FETCHERS_FAILED);
  });
});

describe("legal-ingestion workflow: a failed run is reported once", () => {
  const workflow = read(".github/workflows/legal-ingestion.yml");
  const issueStep = workflow.slice(
    workflow.indexOf("- name: File stale-source issue on failure"),
    workflow.indexOf("- name: Upload diff artifact"),
  );

  it("files the issue for every exit code other than 0 and 2", () => {
    expect(issueStep).toContain(
      "if: steps.ingest.outputs.exitcode != '0' && steps.ingest.outputs.exitcode != '2'",
    );
  });

  it("files no second issue while one is open", () => {
    const check = issueStep.indexOf(
      "gh issue list --label legal-ingestion-stale --state open",
    );
    const create = issueStep.indexOf("gh issue create");
    expect(check).toBeGreaterThan(-1);
    expect(create).toBeGreaterThan(check);
  });

  it("never fails the ingest step itself, so an outage does not turn the run red", () => {
    const ingestStep = workflow.slice(
      workflow.indexOf("- name: Run ingestion pipeline"),
      workflow.indexOf("- name: Eval regression gate"),
    );
    expect(ingestStep).toContain("continue-on-error: true");
    expect(ingestStep).toMatch(/exit 0\s+# Never fail the step itself/);
  });
});
