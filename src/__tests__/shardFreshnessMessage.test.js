import { describe, it, expect, afterAll } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { checkLiveFetcher } from "../../scripts/dkb-sharding/check-shard-freshness.mjs";

const scratch = mkdtempSync(path.join(tmpdir(), "shard-freshness-"));

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

function fakeFetcher(name, body) {
  const file = path.join(scratch, name);
  writeFileSync(file, body);
  return { id: name, kind: "live-fetch", fetcher: file };
}

describe("checkLiveFetcher failure message", () => {
  it("reports the fetcher's own error text, not just its exit code", () => {
    const source = fakeFetcher(
      "fails-with-message.mjs",
      `console.error("[demo] FAILED: demo https://example.invalid/feed → HTTP 403"); process.exit(1);`,
    );
    const result = checkLiveFetcher(source, false);
    expect(result.status).toBe("failure");
    expect(result.message).toContain("exited with code 1");
    expect(result.message).toContain("HTTP 403");
  });

  it("reports a missing-package crash with the package name", () => {
    const source = fakeFetcher(
      "missing-package.mjs",
      `import "this-package-is-not-installed-anywhere";`,
    );
    const result = checkLiveFetcher(source, false);
    expect(result.status).toBe("failure");
    expect(result.message).toContain("this-package-is-not-installed-anywhere");
  });

  it("reports one line of a multi-line error", () => {
    const source = fakeFetcher(
      "multi-line.mjs",
      "console.error('[demo] FAILED: line one\\nline two'); process.exit(1);",
    );
    const result = checkLiveFetcher(source, false);
    expect(result.message).not.toMatch(/[\r\n]/);
    expect(result.message).toContain("line one");
    expect(result.message).not.toContain("line two");
  });

  describe("when the reported line itself is hostile", () => {
    const hostile = fakeFetcher(
      "hostile.mjs",
      'process.stderr.write("[demo] FAILED: a `b` c\\x1b[31m d\\te \\u202e\\u2066\\u200b\\ufeff " + "x".repeat(2000) + "\\n"); process.exit(1);',
    );
    const reasonOf = (message) => /`([^`]*)`/.exec(message)?.[1];

    it("leaves only the two backticks of its own code span", () => {
      const { message } = checkLiveFetcher(hostile, false);
      expect(message.match(/`/g)).toHaveLength(2);
    });

    it("strips control characters and invisible format characters", () => {
      const { message } = checkLiveFetcher(hostile, false);
      expect(message).not.toMatch(/[\p{Cc}\p{Cf}]/u);
      expect(message).toContain("a b c");
    });

    it("cuts the reason at 300 characters", () => {
      const { message } = checkLiveFetcher(hostile, false);
      expect(reasonOf(message)).toHaveLength(300);
    });
  });

  it("is a plain success when the fetcher exits 0", () => {
    const source = fakeFetcher("ok.mjs", `console.log("fine");`);
    expect(checkLiveFetcher(source, false)).toEqual({
      status: "ok",
      message: "fetcher succeeded",
    });
  });
});
