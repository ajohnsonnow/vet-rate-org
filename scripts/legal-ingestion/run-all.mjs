#!/usr/bin/env node
/**
 * run-all.mjs — orchestrate the full legal-ingestion pipeline end-to-end.
 *
 * Steps:
 *   1. Fetch every source → .work/{source}.jsonl
 *   2. Chunk every .work/*.jsonl → public/legal-index/{version}/chunks/
 *   3. Embed every chunk → public/legal-index/{version}/vectors/
 *   4. Diff against previous version → write changelog to stdout
 *
 * The weekly cron action (.github/workflows/legal-ingestion.yml) calls
 * this script, captures the diff output, and opens a PR titled
 * `chore(legal): refresh index → v{x.y.z}` when changes are detected.
 *
 * Usage:
 *   node scripts/legal-ingestion/run-all.mjs                  # auto-version
 *   node scripts/legal-ingestion/run-all.mjs --version v0.2.0
 *   node scripts/legal-ingestion/run-all.mjs --skip-fedcir    # partial run
 */

import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");
const INDEX_ROOT = path.join(ROOT, "public", "legal-index");

// These fetchers feed the eCFR legal-index MONOLITH (public/legal-index/) that
// "Ask the Regs" queries. M21-1 (S31), CAVC and Federal Circuit (S33) are
// deliberately NOT here: each lands in its OWN shard under public/dkb-index/
// (m21_1/ procedural, cavc/ judicial, fedcir/ judicial_federal_circuit) via its
// fetch-*.mjs → build-*-shard.mjs → build-registry.mjs pipeline, so
// procedural-manual and case-law content never dilute the statutory eCFR
// retrieval S29 keeps regression-free. Run those shard pipelines with
// `npm run refresh:m21-1-shard` / `refresh:cavc-shard` / `refresh:fedcir-shard`.
const FETCHERS = [{ name: "ecfr", script: "fetch-ecfr.mjs" }];

// The weekly workflow (.github/workflows/legal-ingestion.yml) reads 0 as "no
// change" and 2 as "changes found", and files a `legal-ingestion-stale` issue
// for any other code. This one is kept apart from 1, a pipeline failure.
export const EXIT_ALL_FETCHERS_FAILED = 3;

export function fetchPhaseExitCode(attempted, fetched) {
  return attempted > 0 && fetched === 0 ? EXIT_ALL_FETCHERS_FAILED : null;
}

function parseArgs(argv) {
  const out = { skip: new Set() };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--version") out.version = argv[++i];
    else if (a.startsWith("--version=")) out.version = a.split("=")[1];
    else if (a.startsWith("--skip-")) out.skip.add(a.replace("--skip-", ""));
  }
  return out;
}

function autoVersion() {
  // v0.<minor>.0 where minor = count of existing v* versions
  if (!existsSync(INDEX_ROOT)) return "v0.1.0";
  const existing = readdirSync(INDEX_ROOT)
    .filter((d) => /^v\d+\.\d+\.\d+$/.test(d))
    .sort();
  if (existing.length === 0) return "v0.1.0";
  const latest = existing[existing.length - 1];
  const m = /^v(\d+)\.(\d+)\.(\d+)$/.exec(latest);
  if (!m) return "v0.1.0";
  return `v${m[1]}.${Number.parseInt(m[2], 10) + 1}.0`;
}

function runStep(label, scriptPath, args = []) {
  return new Promise((resolve, reject) => {
    console.log(`\n========== ${label} ==========`);
    // nosemgrep: local.detect-child-process-strict
    const child = spawn(process.execPath, [scriptPath, ...args], {
      stdio: "inherit",
      cwd: ROOT,
    });
    child.on("close", (code) => {
      if (code === 0 || code === 2) resolve(code);
      else reject(new Error(`${label} exited ${code}`));
    });
    child.on("error", reject);
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const version = args.version || autoVersion();

  console.log(`[run-all] target index version: ${version}`);

  // 1. Fetchers
  let fetched = 0;
  let attempted = 0;
  for (const f of FETCHERS) {
    if (args.skip.has(f.name)) {
      console.log(`[run-all] SKIP fetcher ${f.name}`);
      continue;
    }
    attempted += 1;
    try {
      await runStep(`FETCH ${f.name}`, path.join(__dirname, f.script));
      fetched += 1;
    } catch (e) {
      console.error(`[run-all] fetcher ${f.name} failed: ${e.message}`);
      // Continue with other sources — the workflow opens a 'stale' issue.
    }
  }

  // Scraping live .gov sources is inherently flaky: a transient outage or a
  // moved URL is an upstream problem, not a pipeline regression. If EVERY
  // source failed there is nothing fresh to rebuild — leave the existing index
  // untouched. The weekly cron must not go red on an external outage (that
  // desensitizes the owner to real failures), and it must not pass in silence
  // either: a source that stays down would leave the index stale with no
  // trace. The workflow step never fails on this exit code and files one
  // tracking issue for it. A partial result (>=1 source) still rebuilds below.
  // See best-practices lessons-learned CI-21.
  const fetchExit = fetchPhaseExitCode(attempted, fetched);
  if (fetchExit !== null) {
    console.warn(
      `[run-all] WARNING: all ${attempted} source fetchers failed — likely an upstream outage or a moved URL. ` +
        `Skipping rebuild and leaving the existing index in place. Re-run after verifying the source endpoints.`,
    );
    process.exit(fetchExit);
  }

  // 2. Chunk
  await runStep("CHUNK", path.join(__dirname, "chunk.mjs"), [version]);

  // 3. Embed
  await runStep("EMBED", path.join(__dirname, "embed.mjs"), [version]);

  // 4. Diff against the previous version (if any)
  const exit = await runStep("DIFF", path.join(__dirname, "diff.mjs"), [
    `--to=${version}`,
  ]);

  // This script's console output is its interface; there is no logger to use.
  // nosemgrep: semgrep.no-console-log-production
  console.log(
    `\n[run-all] DONE — index ${version} ready under public/legal-index/`,
  );
  // Bubble the diff exit code so CI can branch on "no-op vs changes".
  process.exit(exit);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(`[run-all] FAILED: ${e.message}`);
    process.exit(1);
  });
}
