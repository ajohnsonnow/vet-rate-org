/**
 * scripts/check-bundle-budget.mjs sizes what the first screen fetches from
 * the build itself: index.html's links, the manifest's static imports and
 * the app root that src/main.jsx always loads. These cases build small fake
 * dist folders, so they run without a real build.
 */
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  APP_ROOT_SOURCE,
  LOCALE_SOURCE_DIR,
  checkFirstScreen,
  checkWorstCaseFirstScreen,
  htmlStartFiles,
} from "../../scripts/check-bundle-budget.mjs";

const SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../scripts/check-bundle-budget.mjs",
);

const made = [];

// Random bytes do not compress, so a file's gzipped size is close to `size`.
function fakeDist({ html, manifest, files }) {
  const dist = mkdtempSync(path.join(tmpdir(), "bundle-budget-"));
  made.push(dist);
  mkdirSync(path.join(dist, ".vite"), { recursive: true });
  mkdirSync(path.join(dist, "assets"), { recursive: true });
  mkdirSync(path.join(dist, "images"), { recursive: true });
  writeFileSync(path.join(dist, "index.html"), html);
  writeFileSync(
    path.join(dist, ".vite", "manifest.json"),
    JSON.stringify(manifest),
  );
  for (const [file, size] of Object.entries(files)) {
    writeFileSync(path.join(dist, file), randomBytes(size));
  }
  return dist;
}

const HTML = `<!doctype html><html><head>
<link rel="icon" href="/favicon.ico" />
<link rel="preload" as="image" type="image/webp" imagesrcset="/images/logo-96.webp 96w, /images/logo-288.webp 288w" imagesizes="96px" />
<link rel="manifest" href="/manifest.json" />
<script type="module" crossorigin src="/assets/index-a.js"></script>
<link rel="stylesheet" crossorigin href="/assets/index-a.css">
</head><body></body></html>`;

function manifest({ appRootImports = ["_vendor-a.js"] } = {}) {
  return {
    "index.html": {
      file: "assets/index-a.js",
      isEntry: true,
      css: ["assets/index-a.css"],
      dynamicImports: [APP_ROOT_SOURCE, "src/tools/Heavy.jsx"],
    },
    [APP_ROOT_SOURCE]: {
      file: "assets/appRoot-a.js",
      isDynamicEntry: true,
      imports: appRootImports,
      css: ["assets/appRoot-a.css"],
    },
    "_vendor-a.js": { file: "assets/vendor-a.js" },
    "src/tools/Heavy.jsx": {
      file: "assets/Heavy-a.js",
      isDynamicEntry: true,
      imports: ["_heavy-lib-a.js"],
    },
    "_heavy-lib-a.js": { file: "assets/heavy-lib-a.js" },
    [`${LOCALE_SOURCE_DIR}es.json`]: {
      file: "assets/es-a.js",
      isDynamicEntry: true,
    },
    [`${LOCALE_SOURCE_DIR}ko.json`]: {
      file: "assets/ko-a.js",
      isDynamicEntry: true,
      imports: ["_vendor-a.js", "_ko-extra-a.js"],
    },
    "_ko-extra-a.js": { file: "assets/ko-extra-a.js" },
  };
}

const FILES = {
  "assets/index-a.js": 20_000,
  "assets/index-a.css": 30_000,
  "assets/appRoot-a.js": 200_000,
  "assets/appRoot-a.css": 2_000,
  "assets/vendor-a.js": 40_000,
  "assets/Heavy-a.js": 50_000,
  "assets/heavy-lib-a.js": 400_000,
  "images/logo-96.webp": 3_000,
  "images/logo-288.webp": 12_000,
  "assets/es-a.js": 30_000,
  "assets/ko-a.js": 40_000,
  "assets/ko-extra-a.js": 5_000,
};

// The budget script as CI runs it, with STRICT_BUNDLE unset.
function runScript(dist) {
  const env = { ...process.env, BUNDLE_DIST: dist };
  delete env.STRICT_BUNDLE;
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT], {
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { status: 0, stdout, stderr: "" };
  } catch (error) {
    return { status: error.status, stdout: error.stdout, stderr: error.stderr };
  }
}

afterEach(() => {
  while (made.length) rmSync(made.pop(), { recursive: true, force: true });
});

describe("the first-screen budget", () => {
  it("reads the script, stylesheet and preloaded image from index.html, and not icons or the manifest", () => {
    expect(htmlStartFiles(HTML)).toEqual([
      "assets/index-a.js",
      "images/logo-288.webp",
      "assets/index-a.css",
    ]);
  });

  it("counts the entry, the app root and their static imports, not lazy tools", () => {
    const dist = fakeDist({ html: HTML, manifest: manifest(), files: FILES });
    const result = checkFirstScreen(dist);
    expect(result.files.map((f) => f.file).sort()).toEqual(
      [
        "assets/appRoot-a.css",
        "assets/appRoot-a.js",
        "assets/index-a.css",
        "assets/index-a.js",
        "assets/vendor-a.js",
        "images/logo-288.webp",
      ].sort(),
    );
    expect(result.totalGz).toBeGreaterThan(300_000);
    expect(result.totalGz).toBeLessThan(600_000);
    expect(result.breach).toBeNull();
  });

  it("fails when the app root imports a heavy chunk statically", () => {
    const dist = fakeDist({
      html: HTML,
      manifest: manifest({
        appRootImports: ["_vendor-a.js", "_heavy-lib-a.js"],
      }),
      files: FILES,
    });
    const result = checkFirstScreen(dist);
    expect(result.files.map((f) => f.file)).toContain("assets/heavy-lib-a.js");
    expect(result.breach).toMatch(/^First screen = .* \(budget 600\.0 kB\)/);
    expect(result.breach).toContain("assets/heavy-lib-a.js");
  });

  it("refuses to guess when the entry no longer loads the app root", () => {
    const broken = manifest();
    broken["index.html"].dynamicImports = ["src/tools/Heavy.jsx"];
    // A fake dist built in a temp folder from fixed test strings; nothing is rendered.
    // nosemgrep: javascript.lang.security.audit.unknown-value-with-script-tag.unknown-value-with-script-tag
    const dist = fakeDist({ html: HTML, manifest: broken, files: FILES });
    expect(() => checkFirstScreen(dist)).toThrow(/no longer imports/);
  });

  it("refuses to run without the build manifest", () => {
    const dist = fakeDist({ html: HTML, manifest: manifest(), files: FILES });
    rmSync(path.join(dist, ".vite"), { recursive: true });
    expect(() => checkFirstScreen(dist)).toThrow(/build\.manifest/);
  });
});

describe("the worst-case first screen", () => {
  it("adds the largest language file and what it imports beyond the first screen", () => {
    const dist = fakeDist({ html: HTML, manifest: manifest(), files: FILES });
    const firstScreen = checkFirstScreen(dist);
    const worst = checkWorstCaseFirstScreen(dist, firstScreen);
    expect(worst.language).toBe("ko");
    expect(worst.files.sort()).toEqual(
      ["assets/ko-a.js", "assets/ko-extra-a.js"].sort(),
    );
    expect(worst.totalGz).toBe(firstScreen.totalGz + worst.gzBytes);
    expect(worst.gzBytes).toBeGreaterThan(44_000);
    expect(worst.breach).toBeNull();
  });

  it("is over the budget when the first screen plus that file is", () => {
    const dist = fakeDist({
      html: HTML,
      manifest: manifest(),
      files: { ...FILES, "assets/ko-a.js": 300_000 },
    });
    expect(checkFirstScreen(dist).breach).toBeNull();
    expect(checkWorstCaseFirstScreen(dist).breach).toMatch(
      /^Worst-case first screen = .* \(budget 600\.0 kB\), with the ko language file/,
    );
  });

  it("refuses to guess when the build has no language files", () => {
    const noLocales = manifest();
    for (const key of Object.keys(noLocales)) {
      if (key.startsWith(LOCALE_SOURCE_DIR)) delete noLocales[key];
    }
    // A fake dist built in a temp folder from fixed test strings; nothing is rendered.
    // nosemgrep: javascript.lang.security.audit.unknown-value-with-script-tag.unknown-value-with-script-tag
    const dist = fakeDist({ html: HTML, manifest: noLocales, files: FILES });
    expect(() => checkWorstCaseFirstScreen(dist)).toThrow(/LOCALE_SOURCE_DIR/);
  });
});

describe("the script's exit code, without STRICT_BUNDLE", () => {
  it("is 0 when the first screen is within budget", () => {
    const dist = fakeDist({ html: HTML, manifest: manifest(), files: FILES });
    const run = runScript(dist);
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toMatch(/worst case, a non-English visitor .*\(ko, /);
  });

  it("is 1 when the first screen is over 600 kB", () => {
    const dist = fakeDist({
      html: HTML,
      manifest: manifest({
        appRootImports: ["_vendor-a.js", "_heavy-lib-a.js"],
      }),
      files: FILES,
    });
    const run = runScript(dist);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("the first screen is over its budget");
  });

  it("is 1 when only the worst case is over 600 kB", () => {
    const dist = fakeDist({
      html: HTML,
      manifest: manifest(),
      files: { ...FILES, "assets/ko-a.js": 300_000 },
    });
    const run = runScript(dist);
    expect(run.status).toBe(1);
    expect(run.stdout).toContain("Worst-case first screen =");
  });
});

describe("where the script runs", () => {
  const ROOT = path.resolve(path.dirname(SCRIPT), "..");

  it("blocks CI: the ci.yml budget step has no continue-on-error", () => {
    const ci = readFileSync(
      path.join(ROOT, ".github/workflows/ci.yml"),
      "utf8",
    );
    const step = ci
      .split("\n      - name: ")
      .find((s) => s.includes("npm run check-bundle-budget"));
    expect(step).toBeDefined();
    expect(step).not.toMatch(/continue-on-error/);
  });

  it("blocks preflight: a non-zero exit fails the check", () => {
    const preflight = readFileSync(
      path.join(ROOT, "scripts/preflight.js"),
      "utf8",
    );
    const fn = preflight.slice(
      preflight.indexOf("function checkBundleBudget"),
      preflight.indexOf(
        "\n}\n",
        preflight.indexOf("function checkBundleBudget"),
      ),
    );
    expect(fn.replace(/\s+/g, " ")).toContain("if (!r.ok) { throw new Error");
  });
});

describe("preflight when the build was skipped", () => {
  // preflight.js runs the whole pipeline on import, so its source is read.
  const preflight = readFileSync(
    path.resolve(path.dirname(SCRIPT), "preflight.js"),
    "utf8",
  ).replace(/\s+/g, " ");

  it("does not size an old dist/, and says why it skipped", () => {
    const call = preflight.match(
      /await check\( ?results, "Bundle budget",.*?\);/,
    )?.[0];
    expect(call).toContain('checkBundleBudget, SKIP_BUILD && "build skipped');
    expect(preflight).toContain("if (skip) { const reason =");
    expect(preflight).toContain("(${shown})");
  });
});
