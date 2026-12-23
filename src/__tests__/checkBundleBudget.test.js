/**
 * scripts/check-bundle-budget.mjs sizes what the first screen fetches from
 * the build itself: index.html's links, the manifest's static imports and
 * the app root that src/main.jsx always loads. These cases build small fake
 * dist folders, so they run without a real build.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  APP_ROOT_SOURCE,
  checkFirstScreen,
  htmlStartFiles,
} from "../../scripts/check-bundle-budget.mjs";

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
};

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
    const dist = fakeDist({ html: HTML, manifest: broken, files: FILES });
    expect(() => checkFirstScreen(dist)).toThrow(/no longer imports/);
  });

  it("refuses to run without the build manifest", () => {
    const dist = fakeDist({ html: HTML, manifest: manifest(), files: FILES });
    rmSync(path.join(dist, ".vite"), { recursive: true });
    expect(() => checkFirstScreen(dist)).toThrow(/build\.manifest/);
  });
});
