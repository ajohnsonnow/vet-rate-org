import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { join, resolve } from "node:path";

/**
 * A production build for the specs that need one (the service worker only
 * registers in a production build).
 *
 * A spec that served whatever `dist/` happened to hold would pass or fail on
 * code other than the code under test. So the build is kept under a key made
 * from the sources it is built from: the same sources reuse it, and any other
 * state of them builds again. Nothing here reads or writes `dist/`.
 *
 * `productionBuild()` resolves the directory to serve, building it first when
 * it has to (about a minute), and throws with the reason when the build fails.
 */

const ROOT = resolve(".");
const CACHE = join(ROOT, "node_modules", ".cache", "vetrate-e2e-build");
// What the bundle is made from. Read in full.
const SOURCES = [
  "src",
  "index.html",
  "vite.config.js",
  "package.json",
  "tailwind.config.js",
  "postcss.config.js",
  ".env.production",
];
// Copied into the build as it is. It holds a few hundred megabytes of PDFs
// and indexes, so a large file stands in with its size and time.
const COPIED = "public";
const READ_IN_FULL_BELOW = 256 * 1024;
const NOT_BUILT =
  /(?:^|[\\/])__tests__(?:[\\/]|$)|\.(?:test|spec)\.[cm]?[jt]sx?$/;
const LOCK_STALE_MS = 15 * 60_000;
const WAIT_FOR_OTHER_BUILD_MS = 12 * 60_000;

function filesUnder(path: string, found: string[] = []): string[] {
  if (!existsSync(path)) return found;
  if (!statSync(path).isDirectory()) {
    found.push(path);
    return found;
  }
  for (const name of readdirSync(path).sort()) {
    const child = join(path, name);
    if (!NOT_BUILT.test(child)) filesUnder(child, found);
  }
  return found;
}

function fingerprint(): string {
  const hash = createHash("sha256");
  for (const source of SOURCES) {
    for (const file of filesUnder(join(ROOT, source))) {
      hash.update(`${file.slice(ROOT.length)}\0`);
      hash.update(readFileSync(file));
    }
  }
  for (const file of filesUnder(join(ROOT, COPIED))) {
    const { size, mtimeMs } = statSync(file);
    hash.update(`${file.slice(ROOT.length)}\0${size}\0`);
    if (size < READ_IN_FULL_BELOW) hash.update(readFileSync(file));
    else hash.update(`${Math.round(mtimeMs)}\0`);
  }
  // Build-time settings arrive through VITE_* variables as well as files.
  for (const name of Object.keys(process.env).sort()) {
    if (name.startsWith("VITE_")) hash.update(`${name}=${process.env[name]}\0`);
  }
  return hash.digest("hex").slice(0, 20);
}

function build(outDir: string): Promise<void> {
  return new Promise((done, failed) => {
    // The command is this Node binary, the arguments are vite's own script,
    // fixed flags and a cache path built here from a hash; no shell is used.
    // nosemgrep: local.detect-child-process-strict,javascript.lang.security.detect-child-process.detect-child-process
    const child = spawn(
      process.execPath,
      [
        join(ROOT, "node_modules", "vite", "bin", "vite.js"),
        "build",
        "--outDir",
        outDir,
        "--emptyOutDir",
      ],
      { cwd: ROOT, env: process.env },
    );
    let output = "";
    child.stdout.on("data", (chunk) => (output += String(chunk)));
    child.stderr.on("data", (chunk) => (output += String(chunk)));
    child.on("error", failed);
    child.on("close", (code) => {
      if (code === 0) {
        done();
        return;
      }
      failed(
        new Error(
          `The production build this spec needs failed (vite build exited with ${code}). ` +
            "Run `npx vite build` to see it in full. Its last output was:\n" +
            output.slice(-1500),
        ),
      );
    });
  });
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

// One build at a time: the spec runs once per browser project, in separate
// workers, and two builds of the same sources would only fight for memory.
// Resolves true with the lock held, or false when the build turned up while
// waiting for it.
async function takeLock(
  lock: string,
  isBuilt: () => boolean,
): Promise<boolean> {
  const giveUpAt = Date.now() + WAIT_FOR_OTHER_BUILD_MS;
  for (;;) {
    if (isBuilt()) return false;
    try {
      mkdirSync(lock);
      return true;
    } catch {
      // Another worker holds it, unless that worker died with it.
      const age =
        Date.now() -
        (statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      if (age > LOCK_STALE_MS) {
        rmSync(lock, { recursive: true, force: true });
      } else if (Date.now() > giveUpAt) {
        throw new Error(
          `Gave up waiting for another worker's production build. If none is running, delete ${lock} and run again.`,
        );
      } else {
        await pause(1000);
      }
    }
  }
}

function removeOtherBuilds(keep: string): void {
  for (const name of readdirSync(CACHE)) {
    const path = join(CACHE, name);
    if (name !== keep && existsSync(join(path, "index.html"))) {
      rmSync(path, { recursive: true, force: true });
    }
  }
}

export async function productionBuild(): Promise<string> {
  const key = fingerprint();
  const dir = join(CACHE, key);
  const isBuilt = () => existsSync(join(dir, "index.html"));
  if (isBuilt()) return dir;

  mkdirSync(CACHE, { recursive: true });
  const lock = `${dir}.lock`;
  if (!(await takeLock(lock, isBuilt))) return dir;
  try {
    const unfinished = `${dir}.building`;
    rmSync(unfinished, { recursive: true, force: true });
    process.stdout.write(
      `[production-build] building the current sources (${key})\n`,
    );
    await build(unfinished);
    renameSync(unfinished, dir);
    removeOtherBuilds(key);
    return dir;
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}
