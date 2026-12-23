/**
 * Source scan of what main.jsx loads before the pre-boot has finished.
 *
 * docs/VSO_SILOS_SPEC.md section 3.4: the app graph is loaded with a dynamic
 * import() only after unpark, so no app module can read storage before the
 * active veteran's keys are in place. That holds only while main.jsx's STATIC
 * import graph stays the short list below. A static import of an app module
 * added to main.jsx, or to anything on the list, breaks it silently; this
 * fails instead, and whoever adds to the list has to check the new module
 * reads no veteran storage when it is evaluated.
 *
 * The same list is why the panic key is live early: safetyRedirect.js is on
 * it, so it installs while this graph is evaluated rather than after the app
 * chunk has been fetched.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const PREBOOT_GRAPH = [
  "main.jsx",
  "vsoPreboot.js",
  // One constant, the contact address. No storage, no imports.
  "config/feedbackAddress.js",
  "config/vaAuth.js",
  "generated/palette-themes.css",
  "index.css",
  "utils/autoBackup.js",
  // The list of what a backup holds: data and pure functions, no storage.
  "utils/backupRegistry.js",
  "utils/beforeUnloadGuard.js",
  "utils/dataWipeChannel.js",
  "utils/importProgressMarker.js",
  "utils/nativeStorage.js",
  // Drops a save from a page that loaded before a restore. Reads one number,
  // and only once the app has started watching for restores.
  "utils/restoreGuard.js",
  "utils/safetyRedirect.js",
  "utils/serviceWorkerRegistration.js",
  // The takeover rules: a closure over three flags, no storage, no imports.
  "utils/serviceWorkerTakeover.js",
  "utils/siloDb.js",
  "utils/siloKeyval.js",
  "utils/siloScope.js",
  "utils/siloSnapshot.js",
  "utils/siloSwitch.js",
  // Reads one key from each storage area to see whether storage throws. It
  // is a key nothing writes, so there is no veteran's value for it to see.
  "utils/storageAvailability.js",
  "utils/systemCapabilityCheck.js",
  "utils/vsoLabel.js",
  "utils/vsoRegistry.js",
  "utils/webVitals.js",
];

function stripComments(source) {
  let result = "";
  let index = 0;
  for (;;) {
    const start = source.indexOf("/*", index);
    if (start === -1) {
      result += source.slice(index);
      break;
    }
    result += source.slice(index, start);
    const end = source.indexOf("*/", start + 2);
    index = end === -1 ? source.length : end + 2;
  }
  return result
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");
}

// `import x from "./y"`, `export ... from "./y"` and the side-effect form
// `import "./y"`. A dynamic import("./y") is not matched: that is the point.
const STATIC_IMPORT = /(?:\bfrom\s*|\bimport\s+)["'](\.[^"']+)["']/g;

function staticImports(file) {
  if (!/\.jsx?$/.test(file)) return [];
  const source = stripComments(fs.readFileSync(file, "utf8"));
  return Array.from(source.matchAll(STATIC_IMPORT), (match) => match[1]);
}

function resolve(fromFile, specifier) {
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [base, `${base}.js`, `${base}.jsx`];
  const found = candidates.find(
    (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
  );
  if (!found) throw new Error(`Cannot resolve ${specifier} from ${fromFile}`);
  return found;
}

function staticGraph(entry) {
  const seen = new Set();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const specifier of staticImports(file)) {
      queue.push(resolve(file, specifier));
    }
  }
  return [...seen]
    .map((file) => path.relative(SRC, file).replaceAll("\\", "/"))
    .sort();
}

const mainSource = stripComments(
  fs.readFileSync(path.join(SRC, "main.jsx"), "utf8"),
);
const prebootSource = stripComments(
  fs.readFileSync(path.join(SRC, "vsoPreboot.js"), "utf8"),
);
const firstImport = (source) => /\bimport\b[^;]*?["']([^"']+)["']/.exec(source);
const dynamicImports = (source) =>
  Array.from(
    source.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g),
    (match) => match[1],
  );

describe("what loads before the pre-boot has finished", () => {
  it("is exactly the pre-boot graph", () => {
    expect(staticGraph(path.join(SRC, "main.jsx"))).toEqual(
      [...PREBOOT_GRAPH].sort(),
    );
  });

  it("main.jsx imports the pre-boot first", () => {
    expect(firstImport(mainSource)[1]).toBe("./vsoPreboot");
  });

  it("the pre-boot captures the native storage methods first, then installs the panic key", () => {
    const imports = Array.from(
      prebootSource.matchAll(STATIC_IMPORT),
      (match) => match[1],
    );
    expect(imports.slice(0, 2)).toEqual([
      "./utils/nativeStorage",
      "./utils/safetyRedirect",
    ]);
  });

  it("nativeStorage.js has no imports of its own", () => {
    expect(staticImports(path.join(SRC, "utils/nativeStorage.js"))).toEqual([]);
  });

  it("main.jsx reaches the app only through one dynamic import, after the pre-boot", () => {
    expect(dynamicImports(mainSource)).toContain("./appRoot");
    expect(mainSource.split('import("./appRoot")')).toHaveLength(2);
    expect(mainSource.indexOf("await prebootReady")).toBeGreaterThan(-1);
    expect(mainSource.indexOf("await prebootReady")).toBeLessThan(
      mainSource.indexOf('import("./appRoot")'),
    );
  });

  it("main.jsx notes which data this page starts with before the app reads any", () => {
    const start = mainSource.indexOf("await prebootReady;");
    expect(
      mainSource.slice(start, mainSource.indexOf('import("./appRoot")')),
    ).toContain("watchForRestores();");
  });

  // In the production bundle a chunk group also takes in the dependencies of
  // its modules. Without a group of their own, the pre-boot modules that the
  // app shares (siloDb.js and others) land in an app chunk, the entry chunk
  // imports that chunk statically, and megabytes of app code run before the
  // pre-boot does. The "$initial" group in vite.config.js prevents that; the
  // deprecated manualChunks option cannot express it and would be ignored
  // alongside it.
  it("the build keeps the pre-boot graph out of the app's chunks", () => {
    const config = stripComments(
      fs.readFileSync(path.join(SRC, "../vite.config.js"), "utf8"),
    );
    expect(config).toContain(
      '{ name: "preboot", tags: ["$initial"], priority: 1 }',
    );
    expect(config).toContain("codeSplitting: CODE_SPLITTING");
    expect(config).not.toContain("manualChunks:");
  });

  // The page may only say the panic key works once it does. The sentence
  // ships hidden, inside #root so the app's first render removes it, and
  // vsoPreboot.js shows it after safetyRedirect.js has installed the key.
  it("index.html ships the loading line with the panic-key sentence hidden", () => {
    const html = fs.readFileSync(path.join(SRC, "../index.html"), "utf8");
    const start = html.indexOf('<div id="root">');
    // A text search of index.html for where #root ends; no markup is built.
    // nosemgrep: javascript.lang.security.audit.unknown-value-with-script-tag.unknown-value-with-script-tag
    const root = html.slice(start, html.indexOf("<script", start));
    expect(start).toBeGreaterThan(-1);
    expect(root).toContain('<p id="boot-status-text">');
    expect(root).toContain('<p id="boot-exit-hint" hidden>');
    expect(prebootSource).toContain(
      'getElementById("boot-exit-hint")?.removeAttribute("hidden")',
    );
  });

  it("the app root itself is not in the pre-boot graph", () => {
    const graph = staticGraph(path.join(SRC, "main.jsx"));
    for (const file of ["appRoot.jsx", "App.jsx"]) {
      expect(graph).not.toContain(file);
    }
    expect(graph.filter((file) => file.startsWith("contexts/"))).toEqual([]);
    expect(graph.filter((file) => file.startsWith("components/"))).toEqual([]);
  });
});

// With site storage blocked the app cannot start, and main.jsx shows a notice
// instead. The notice is React, so it has a root of its own behind a second
// dynamic import: none of it may ride in the entry chunk, where it would be
// fetched and evaluated ahead of the panic key on every page load.
describe("the storage-blocked notice", () => {
  const BLOCKED_ROOT_ONLY = [
    "components/QuickExitButton.jsx",
    "components/StorageBlockedNotice.jsx",
    "storageBlockedRoot.jsx",
  ];

  it("main.jsx has two dynamic imports and no others: the app and this notice", () => {
    expect(dynamicImports(mainSource).sort()).toEqual([
      "./appRoot",
      "./storageBlockedRoot",
    ]);
  });

  it("loads only itself on top of what the pre-boot has already loaded", () => {
    const graph = staticGraph(path.join(SRC, "storageBlockedRoot.jsx"));
    expect(graph.filter((file) => !PREBOOT_GRAPH.includes(file))).toEqual(
      BLOCKED_ROOT_ONLY,
    );
    expect(graph).not.toContain("appRoot.jsx");
    expect(graph).not.toContain("App.jsx");
    expect(graph.filter((file) => file.startsWith("contexts/"))).toEqual([]);
  });

  it("nothing main.jsx loads statically imports React or a React component", () => {
    const usesReact = PREBOOT_GRAPH.filter((file) => /\.jsx?$/.test(file))
      .filter((file) =>
        /["']react(?:-dom)?(?:\/[^"']*)?["']/.test(
          stripComments(fs.readFileSync(path.join(SRC, file), "utf8")),
        ),
      )
      .sort();
    expect(usesReact).toEqual([]);
    expect(mainSource).not.toContain("StorageBlockedNotice");
  });

  it("the storage probe runs after the capability check and before the app is asked for", () => {
    const capability = mainSource.indexOf("checkSystemCapabilities()");
    const probe = mainSource.indexOf("isStorageBlocked()");
    const app = mainSource.lastIndexOf("loadApp(");
    expect(capability).toBeGreaterThan(-1);
    expect(probe).toBeGreaterThan(capability);
    expect(app).toBeGreaterThan(probe);
  });

  // The pre-boot's import of safetyRedirect.js has installed the panic key
  // before any of main.jsx's own code runs. A second call here would be the
  // only reason for main.jsx to name it.
  it("main.jsx does not install the panic key a second time", () => {
    expect(mainSource).not.toContain("initializePanicKey");
    expect(mainSource).not.toContain("safetyRedirect");
  });
});
