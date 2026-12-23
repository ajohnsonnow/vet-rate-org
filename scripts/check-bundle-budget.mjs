#!/usr/bin/env node
/**
 * check-bundle-budget.mjs — Sprint 5 / performance-engineering gate.
 *
 * Parses `dist/` after a `vite build` and asserts it against budgets.
 * Runs zero-deps (no rollup-plugin-visualizer).
 *
 * First screen (always enforced, exit 1 on a breach):
 *   everything fetched before the home screen can render  ≤  600 kB gzipped
 *
 *   The set is worked out from the build, not from a list: the scripts,
 *   module preloads, stylesheets and preloaded images or fonts that
 *   dist/index.html links, then every chunk those import statically
 *   (dist/.vite/manifest.json), plus the app root. src/main.jsx loads the app
 *   root (src/appRoot.jsx) with a dynamic import() on every start, once the
 *   pre-boot has finished (see src/vsoPreboot.js), so it and its static
 *   imports are part of the first screen too. Chunks the app loads lazily,
 *   when a tool opens, are not.
 *
 *   The worst case adds the largest language file (src/generated/i18n/lang/),
 *   which any visitor whose saved or browser language it is waits for before the
 *   splash's Enter button. It is reported, and fails only over the same budget.
 *
 * Per chunk (informational unless STRICT_BUNDLE=true):
 *   initial JS / CSS bundle  ≤  300 KB gz
 *   lazy chunks (per chunk)  ≤  900 KB gz  (relaxed for WebLLM/PDF/AI heavies)
 *   total dist/ JS           ≤   16 MB raw
 *
 * Exit:
 *   0 — the first-screen budget is met, and the per-chunk budgets are met
 *       or STRICT_BUNDLE is not "true"
 *   1 — the first-screen budget, or its worst case, is breached or cannot be
 *       worked out, or a per-chunk budget is breached and STRICT_BUNDLE=true
 *
 * Usage:
 *   node scripts/check-bundle-budget.mjs          # reads ./dist
 *   BUNDLE_DIST=/path/to/build node scripts/check-bundle-budget.mjs
 *   STRICT_BUNDLE=true node scripts/check-bundle-budget.mjs
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import path from "node:path";
import { pathToFileURL } from "node:url";

const KB = 1024;
const MB = 1024 * KB;

export const FIRST_SCREEN_LIMIT_BYTES = 600 * 1000;
export const APP_ROOT_SOURCE = "src/appRoot.jsx";
export const LOCALE_SOURCE_DIR = "src/generated/i18n/lang/";

const BUDGET = {
  initialJsGz: 300 * KB, // entry chunk + critical CSS
  lazyChunkGz: 900 * KB, // any single lazy-loaded chunk
  totalJsRaw: 16 * MB, // total dist JS (uncompressed) — guards against bundle bloat
};

const fmt = (b) =>
  b >= MB ? `${(b / MB).toFixed(2)} MB` : `${(b / KB).toFixed(1)} KB`;
const kB = (b) => `${(b / 1000).toFixed(1)} kB`;

function attributes(tag) {
  const found = {};
  // eslint-disable-next-line sonarjs/super-linear-regex -- reads one tag of the project's own built index.html, never attacker-controlled
  for (const match of tag.matchAll(/([\w-]+)="([^"]*)"/g)) {
    found[match[1].toLowerCase()] = match[2];
  }
  return found;
}

// The largest candidate of a srcset: the browser fetches one of them, and the
// budget assumes the biggest.
function largestCandidate(srcset) {
  const candidates = srcset.split(",").map((entry) => {
    const [url, descriptor = "1x"] = entry.trim().split(/\s+/);
    return { url, weight: Number.parseFloat(descriptor) || 0 };
  });
  return candidates.sort((a, b) => b.weight - a.weight)[0].url;
}

const isOwnFile = (url) => url.startsWith("/") && !url.startsWith("//");

// This script's console output is its interface; there is no logger to use.
// nosemgrep: semgrep.no-console-log-production
const report = (...lines) => console.log(...lines);

/** The files dist/index.html makes the browser fetch before any script runs. */
export function htmlStartFiles(html) {
  const files = [];
  for (const [tag] of html.matchAll(/<script\b[^>]*>/gi)) {
    const { src } = attributes(tag);
    if (src && isOwnFile(src)) files.push(src);
  }
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const attrs = attributes(tag);
    const rel = (attrs.rel || "").toLowerCase().split(/\s+/);
    let url;
    if (rel.includes("modulepreload") || rel.includes("stylesheet")) {
      url = attrs.href;
    } else if (rel.includes("preload")) {
      url = attrs.imagesrcset
        ? largestCandidate(attrs.imagesrcset)
        : attrs.href;
    }
    if (url && isOwnFile(url)) files.push(url);
  }
  return [...new Set(files.map((url) => url.replace(/^\//, "")))];
}

/**
 * Every file on the first screen, with the reason it is there. Throws when
 * the start path cannot be worked out, so a changed build fails loudly
 * instead of passing with a short list.
 */
function readManifest(dist) {
  const manifestPath = path.join(dist, ".vite", "manifest.json");
  if (!existsSync(manifestPath)) {
    throw new Error(
      `${manifestPath} not found: vite.config.js must set build.manifest`,
    );
  }
  return JSON.parse(readFileSync(manifestPath, "utf8"));
}

const sizes = (bytes) => ({
  rawBytes: bytes.length,
  gzBytes: gzipSync(bytes).length,
  brBytes: brotliCompressSync(bytes, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 4 },
  }).length,
});

export function firstScreenFiles(dist) {
  const htmlPath = path.join(dist, "index.html");
  if (!existsSync(htmlPath)) throw new Error(`${htmlPath} not found`);
  const manifest = readManifest(dist);
  const byFile = new Map(
    Object.entries(manifest).map(([key, chunk]) => [chunk.file, key]),
  );
  const found = new Map();
  const add = (file, why) => {
    if (!found.has(file)) found.set(file, why);
  };
  const walk = (key, why) => {
    const chunk = manifest[key];
    if (!chunk || found.has(chunk.file)) return;
    add(chunk.file, why);
    for (const css of chunk.css ?? []) add(css, `stylesheet of ${chunk.file}`);
    for (const imported of chunk.imports ?? []) {
      walk(imported, `imported by ${chunk.file}`);
    }
  };

  const htmlFiles = htmlStartFiles(readFileSync(htmlPath, "utf8"));
  const entries = [];
  for (const file of htmlFiles) {
    const key = byFile.get(file);
    if (key) {
      if (manifest[key].isEntry) entries.push(key);
      walk(key, "linked from index.html");
    } else {
      add(file, "linked from index.html");
    }
  }
  if (entries.length === 0) {
    throw new Error("index.html links no entry chunk from the manifest");
  }
  if (
    !entries.some((key) =>
      manifest[key].dynamicImports?.includes(APP_ROOT_SOURCE),
    )
  ) {
    throw new Error(
      `the entry chunk no longer imports ${APP_ROOT_SOURCE}; the start path has changed, so update APP_ROOT_SOURCE in this script`,
    );
  }
  walk(
    APP_ROOT_SOURCE,
    "the app root, which src/main.jsx loads on every start",
  );

  return [...found].map(([file, why]) => {
    const full = path.join(dist, file);
    if (!existsSync(full))
      throw new Error(`${file} is linked but not in dist/`);
    return { file, why, bytes: readFileSync(full) };
  });
}

/** Sizes the first screen; `breach` is set when it is over the limit. */
export function checkFirstScreen(dist, limit = FIRST_SCREEN_LIMIT_BYTES) {
  const files = firstScreenFiles(dist).map(({ file, why, bytes }) => ({
    file,
    why,
    ...sizes(bytes),
  }));
  files.sort((a, b) => b.gzBytes - a.gzBytes);
  const sum = (key) => files.reduce((total, f) => total + f[key], 0);
  const totalGz = sum("gzBytes");
  return {
    files,
    totalGz,
    totalBr: sum("brBytes"),
    breach:
      totalGz > limit
        ? `First screen = ${kB(totalGz)} gzipped (budget ${kB(limit)}); largest: ${files
            .slice(0, 3)
            .map((f) => `${f.file} ${kB(f.gzBytes)}`)
            .join(", ")}`
        : null,
  };
}

/**
 * The first screen plus the largest language file and anything it imports
 * that the first screen does not already fetch. Throws when the build has no
 * language files, so a changed build fails loudly instead of passing.
 */
export function checkWorstCaseFirstScreen(
  dist,
  firstScreen = checkFirstScreen(dist),
  limit = FIRST_SCREEN_LIMIT_BYTES,
) {
  const manifest = readManifest(dist);
  const counted = new Set(firstScreen.files.map((f) => f.file));
  const extraFiles = (key, seen = new Set()) => {
    const chunk = manifest[key];
    if (!chunk || seen.has(chunk.file) || counted.has(chunk.file)) return seen;
    seen.add(chunk.file);
    for (const imported of chunk.imports ?? []) extraFiles(imported, seen);
    return seen;
  };
  const locales = Object.keys(manifest)
    .filter((key) => key.startsWith(LOCALE_SOURCE_DIR))
    .map((key) => {
      const files = [...extraFiles(key)];
      const gzBytes = files.reduce(
        (total, file) =>
          total + sizes(readFileSync(path.join(dist, file))).gzBytes,
        0,
      );
      return { language: path.basename(key, ".json"), files, gzBytes };
    });
  if (locales.length === 0) {
    throw new Error(
      `the manifest has no ${LOCALE_SOURCE_DIR} chunk; the language files have moved, so update LOCALE_SOURCE_DIR in this script`,
    );
  }
  const largest = locales.sort((a, b) => b.gzBytes - a.gzBytes)[0];
  const totalGz = firstScreen.totalGz + largest.gzBytes;
  return {
    ...largest,
    totalGz,
    breach:
      totalGz > limit
        ? `Worst-case first screen = ${kB(totalGz)} gzipped (budget ${kB(limit)}), with the ${largest.language} language file ${kB(largest.gzBytes)}`
        : null,
  };
}

function chunkBreaches(assets) {
  const stats = readdirSync(assets)
    .filter((f) => /\.(js|css)$/.test(f))
    .map((f) => {
      const raw = readFileSync(path.join(assets, f));
      return {
        name: f,
        rawBytes: raw.length,
        gzBytes: gzipSync(raw).length,
        isCss: f.endsWith(".css"),
        isEntry: /^index-/.test(f), // Vite default entry chunk prefix
      };
    })
    .sort((a, b) => b.gzBytes - a.gzBytes);

  report("Bundle budget report:\n");
  report(
    "  chunk".padEnd(48) + "    raw".padStart(12) + "       gz".padStart(12),
  );
  report("  " + "-".repeat(70));
  for (const s of stats) {
    report(
      "  " +
        s.name.padEnd(46) +
        "  " +
        fmt(s.rawBytes).padStart(12) +
        "  " +
        fmt(s.gzBytes).padStart(12),
    );
  }

  const breaches = [];
  const entry = stats.find((s) => s.isEntry && !s.isCss);
  if (entry && entry.gzBytes > BUDGET.initialJsGz) {
    breaches.push(
      `Initial JS chunk ${entry.name} = ${fmt(entry.gzBytes)} gz (budget ${fmt(BUDGET.initialJsGz)})`,
    );
  }
  for (const s of stats.filter((c) => !c.isEntry && !c.isCss)) {
    if (s.gzBytes > BUDGET.lazyChunkGz) {
      breaches.push(
        `Lazy chunk ${s.name} = ${fmt(s.gzBytes)} gz (budget ${fmt(BUDGET.lazyChunkGz)})`,
      );
    }
  }
  const totalRaw = stats
    .filter((s) => !s.isCss)
    .reduce((sum, s) => sum + s.rawBytes, 0);
  if (totalRaw > BUDGET.totalJsRaw) {
    breaches.push(
      `Total dist JS = ${fmt(totalRaw)} raw (budget ${fmt(BUDGET.totalJsRaw)})`,
    );
  }
  return breaches;
}

function main() {
  const dist = path.resolve(
    process.env.BUNDLE_DIST || path.join(process.cwd(), "dist"),
  );
  const strict = process.env.STRICT_BUNDLE === "true";
  if (!existsSync(dist)) {
    console.error(
      `[bundle-budget] ${dist} not found — run \`npx vite build\` first`,
    );
    process.exit(1);
  }

  const breaches = chunkBreaches(path.join(dist, "assets"));

  let firstScreen;
  let worstCase;
  try {
    firstScreen = checkFirstScreen(dist);
    worstCase = checkWorstCaseFirstScreen(dist, firstScreen);
  } catch (error) {
    console.error(
      `\n[bundle-budget] FAIL — cannot work out the first screen: ${error.message}`,
    );
    process.exit(1);
  }
  report("\nFirst screen (fetched before the home screen renders):\n");
  for (const f of firstScreen.files) {
    report(`  ${f.file.padEnd(52)} ${kB(f.gzBytes).padStart(10)} gz  ${f.why}`);
  }
  report(
    `\n  total ${kB(firstScreen.totalGz)} gzipped, ${kB(firstScreen.totalBr)} brotli (quality 4), ${firstScreen.files.length} files; budget ${kB(FIRST_SCREEN_LIMIT_BYTES)} gzipped`,
  );
  report(
    `  worst case, a non-English visitor waiting for the largest language file (${worstCase.language}, ${worstCase.files.join(", ")} ${kB(worstCase.gzBytes)}): ${kB(worstCase.totalGz)} gzipped`,
  );

  const firstScreenBreaches = [firstScreen.breach, worstCase.breach].filter(
    Boolean,
  );
  report("");
  if (firstScreenBreaches.length > 0) {
    report(
      `[bundle-budget] ${breaches.length + firstScreenBreaches.length} budget breach(es):`,
    );
    for (const b of [...firstScreenBreaches, ...breaches]) {
      report("  - " + b);
    }
    console.error(
      "\n[bundle-budget] FAIL — the first screen is over its budget",
    );
    process.exit(1);
  }
  if (breaches.length === 0) {
    report("[bundle-budget] PASS — all budgets met");
    process.exit(0);
  }
  report(`[bundle-budget] ${breaches.length} budget breach(es):`);
  for (const b of breaches) report("  - " + b);
  if (strict) {
    console.error(
      "\n[bundle-budget] FAIL — STRICT_BUNDLE=true and at least one breach",
    );
    process.exit(1);
  }
  report(
    "\n[bundle-budget] INFORMATIONAL — the first screen is within budget; set STRICT_BUNDLE=true to make the per-chunk budgets blocking",
  );
  process.exit(0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
