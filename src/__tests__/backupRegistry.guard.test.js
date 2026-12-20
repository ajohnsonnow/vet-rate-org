/**
 * Every storage key and database the app writes must be in the shared backup
 * list or in its explained "not backed up" list (src/utils/backupRegistry.js).
 * If this fails for a key you added, add the key to one of the two.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  BACKUP_ENTRIES,
  BACKUP_STORES,
  NOT_BACKED_UP,
  NOT_BACKED_UP_DATABASES,
  NOT_BACKED_UP_PREFIXES,
  NOT_BACKED_UP_REASONS,
  excludedReason,
  findBackupEntry,
} from "../utils/backupRegistry";
import { PER_VETERAN_DB_BASES } from "../utils/siloDb";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Text that starts like one of our keys but never names a storage item.
const NOT_STORAGE_KEYS = new Set([
  "vetrate_", // file name start in persistentStorage.js
  "vetrate_backup", // file name start in cloudEncryption.js
  "vetrate_backup_", // file name start in cloudSync.js
  "vetrate_salt_2024", // admin password salt
  "vet_rate_keystore_rotation", // Web Lock name
  "vetrate_restore", // Web Lock name
  "vet_rate_theme", // read by bugReportUtils.js, never written
  "vet_rate_itf_filed", // alternate names useClaimProgress.js reads
  "vet_rate_nexus",
  "vet_rate_secondary",
  "vet_rate_service_events",
  "vet_rate_symptoms",
]);

const DYNAMIC_KEYS = [
  /^\$\{MILESTONE_KEYS\.PHASE_ADVANCED\}_unreadable_copy$/,
  /^vetrate_backup_[\d_]+(?:\.enc)?\.json$/, // file names of cloud backups
];

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return ["__tests__", "test-fixtures"].includes(entry.name)
        ? []
        : sourceFiles(full);
    }
    return /\.(?:js|jsx|ts|tsx)$/.test(entry.name) &&
      !entry.name.includes(".test.") &&
      entry.name !== "backupRegistry.js"
      ? [full]
      : [];
  });
}

const withoutComments = (source) =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");

const PREFIXED_LITERAL = /["'`]((?:vet_rate|vetrate)_[A-Za-z0-9_-]*)["'`$]/g;
const LOCAL_WRITE =
  /\b(?:localStorage|nativeLocal)\??\.setItem\(\s*(?:(["'`])([^"'`]+)\1|([A-Za-z_$][\w$]*)(?:\.([\w$]+))?)/g;

function namedValue(code, name, property) {
  const scope = property
    ? (code.match(
        new RegExp(String.raw`\b${name}\s*=\s*\{([\s\S]*?)\n\s*\}`),
      )?.[1] ?? "")
    : code;
  const wanted = property
    ? new RegExp(String.raw`\b${property}:\s*["'\`]([^"'\`$]+)["'\`]`)
    : new RegExp(String.raw`\b${name}\s*=\s*["'\`]([^"'\`$]+)["'\`]`);
  return scope.match(wanted)?.[1] ?? null;
}

// A key made from another one, like `${COPY_KEY}_${Date.now()}`.
const DERIVED_KEY = /`\$\{([A-Za-z_$][\w$]*)(?:\.([\w$]+))?\}([^`]+)`/g;

function derivedKeys(code) {
  return Array.from(code.matchAll(DERIVED_KEY), ([, name, property, rest]) => {
    const base = namedValue(code, name, property);
    return /^vet_?rate_/.test(base ?? "")
      ? base + rest.replace(/\$\{[^}]*\}/g, "1")
      : null;
  }).filter(Boolean);
}

// Keys named like ours anywhere in the file, plus any key written to
// localStorage directly or through a constant of the same file.
export function keysUsedIn(source) {
  const code = withoutComments(source);
  const keys = new Set(
    Array.from(code.matchAll(PREFIXED_LITERAL), (match) => match[1]),
  );
  for (const [, , literal, name, property] of code.matchAll(LOCAL_WRITE)) {
    const key = literal ?? namedValue(code, name, property);
    if (key) keys.add(key);
  }
  for (const key of derivedKeys(code)) keys.add(key);
  return [...keys];
}

const isExplained = (key) =>
  findBackupEntry(key) !== null ||
  excludedReason(key) !== null ||
  NOT_STORAGE_KEYS.has(key) ||
  DYNAMIC_KEYS.some((pattern) => pattern.test(key));

const unexplainedKeys = (source) =>
  keysUsedIn(source).filter((key) => !isExplained(key));

describe("the shared backup list covers every storage key", () => {
  it("has a place for each key the app uses", () => {
    const unexplained = sourceFiles(SRC).flatMap((file) =>
      unexplainedKeys(fs.readFileSync(file, "utf8")).map(
        (key) => `${key} (${path.relative(SRC, file).replaceAll("\\", "/")})`,
      ),
    );
    expect(unexplained).toEqual([]);
  });

  it.each([
    [`localStorage.setItem("vet_rate_new_tool", "1")`, "vet_rate_new_tool"],
    [`const KEY = "vetrate_new_tool";`, "vetrate_new_tool"],
    [`const K = "otherName"; localStorage.setItem(K, x)`, "otherName"],
    [
      "const KEYS = {\n  A: `plainName`,\n};\nlocalStorage.setItem(KEYS.A, x)",
      "plainName",
    ],
    [
      'const BASE = "vet_rate_symptoms";\nset(`${BASE}_${Date.now()}`, x)',
      "vet_rate_symptoms_1",
    ],
  ])("notices a new key in %s", (source, key) => {
    expect(unexplainedKeys(source)).toEqual([key]);
  });

  it("puts no key in both lists", () => {
    const both = BACKUP_ENTRIES.filter((entry) => excludedReason(entry.key));
    expect(both).toEqual([]);
    const keys = BACKUP_ENTRIES.map((entry) => entry.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("gives a reason for everything left out", () => {
    const used = [
      ...Object.values(NOT_BACKED_UP),
      ...Object.values(NOT_BACKED_UP_PREFIXES),
    ];
    for (const reason of used) {
      expect(NOT_BACKED_UP_REASONS[reason]).toBeTruthy();
    }
  });

  it("covers every per-veteran database", () => {
    const covered = [
      ...BACKUP_STORES.map((entry) => entry.database),
      ...Object.keys(NOT_BACKED_UP_DATABASES),
    ];
    expect([...new Set(covered)].sort()).toEqual(
      [...PER_VETERAN_DB_BASES].sort(),
    );
  });
});
