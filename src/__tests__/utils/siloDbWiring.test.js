/**
 * Source scan: every place the app opens an IndexedDB database goes through
 * the per-veteran name (docs/VSO_SILOS_SPEC.md section 3.3), or is one of the
 * two databases the device deliberately shares. A new open site, or a new
 * idb-keyval importer, that skipped the silo name would put every veteran's
 * records in one database; this fails first.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const SHARED_OPEN_SITES = [
  "utils/dkbIndexedDB.js",
  "utils/dbqOfflineStorage.js",
];
const PER_VETERAN_OPEN_SITES = [
  "utils/autoBackup.js",
  "utils/bugReportStorage.js",
  "utils/featureRequestStorage.js",
  "utils/myPacketManager.js",
  "utils/pdfExtractor.js",
  "utils/userDocSemanticIndex.js",
  "utils/veteranKnowledgeBase.js",
];
// Opened for a named veteran rather than the active one.
const EXPLICIT_VETERAN_OPEN_SITES = [
  "utils/siloKeyval.js",
  "utils/siloSnapshot.js",
];
const KEYVAL_IMPORTERS = [
  "utils/aiAuditLog.js",
  "utils/logger.js",
  "utils/storage.js",
];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "__tests__") walk(full, out);
    } else if (/\.jsx?$/.test(entry.name) && !entry.name.includes(".test.")) {
      out.push(full);
    }
  }
  return out;
}

// Line comments only: enough to keep prose that mentions a call out of the
// scan, without a general-purpose parser.
function codeLines(file) {
  return fs
    .readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
    .join("\n");
}

const relative = (file) => path.relative(SRC, file).replaceAll("\\", "/");
const sources = walk(SRC).map((file) => [relative(file), codeLines(file)]);

function filesMatching(pattern) {
  return sources
    .filter(([, code]) => pattern.test(code))
    .map(([file]) => file)
    .sort();
}

describe("IndexedDB open sites", () => {
  it("are exactly the known per-veteran, explicit-veteran and shared sites", () => {
    expect(filesMatching(/indexedDB\.open\(/)).toEqual(
      [
        ...PER_VETERAN_OPEN_SITES,
        ...EXPLICIT_VETERAN_OPEN_SITES,
        ...SHARED_OPEN_SITES,
      ].sort(),
    );
  });

  it.each(PER_VETERAN_OPEN_SITES)(
    "%s opens its database only under the active veteran's name",
    (file) => {
      const code = sources.find(([name]) => name === file)[1];
      const opens = code.match(/indexedDB\.open\(\s*[\w.]+/g);
      expect(opens.length).toBeGreaterThan(0);
      for (const open of opens) {
        expect(open).toMatch(/indexedDB\.open\(\s*siloDbName$/);
      }
    },
  );

  it.each(EXPLICIT_VETERAN_OPEN_SITES)(
    "%s opens its database only under a named veteran's name",
    (file) => {
      const code = sources.find(([name]) => name === file)[1];
      const opens = code.match(/indexedDB\.open\(\s*[\w.]+/g);
      for (const open of opens) {
        expect(open).toMatch(/indexedDB\.open\(\s*dbNameForSilo$/);
      }
    },
  );

  it.each(SHARED_OPEN_SITES)(
    "%s is shared by the device and does not use a veteran's name",
    (file) => {
      const code = sources.find(([name]) => name === file)[1];
      expect(code).not.toMatch(/siloDbName|dbNameForSilo/);
    },
  );
});

describe("idb-keyval importers", () => {
  it("only siloKeyval.js imports idb-keyval itself", () => {
    expect(filesMatching(/["']idb-keyval["']/)).toEqual([
      "utils/siloKeyval.js",
    ]);
  });

  it("the three keyval users go through siloKeyval.js", () => {
    expect(filesMatching(/from\s+["']\.\/siloKeyval["']/)).toEqual(
      [...KEYVAL_IMPORTERS, "utils/siloSwitch.js"].sort(),
    );
  });
});

describe("localStorage.clear()", () => {
  // The write guard does not wrap clear(): the full data wipe must never be
  // droppable. That is only safe while the wipe is its sole caller.
  it("is called by the full data wipe and nowhere else", () => {
    expect(filesMatching(/localStorage\.clear\(\)/)).toEqual([
      "components/AtomicWipe.jsx",
    ]);
  });
});
