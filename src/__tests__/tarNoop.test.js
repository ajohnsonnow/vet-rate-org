import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const root = process.cwd();
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const loadStub = () => require(join(root, "packages", "tar-noop"));

describe("tar is replaced by a stub that cannot read or unpack an archive", () => {
  it("points every tar request in the dependency tree at packages/tar-noop", () => {
    expect(pkg.dependencies.tar).toBe("file:packages/tar-noop");
    expect(pkg.overrides.tar).toBe("$tar");
  });

  it("loads without error, which is all the onnxruntime-node install script needs", () => {
    expect(loadStub).not.toThrow();
  });

  it.each([
    "t",
    "list",
    "x",
    "extract",
    "c",
    "create",
    "r",
    "u",
    "Parser",
    "Unpack",
    "Pack",
  ])("throws an error that names the stub when tar.%s is called", (name) => {
    expect(() => loadStub()[name]({})).toThrow(
      /^\[tar-noop\] tar is not installed/,
    );
  });

  it("throws the same error when the module itself is called", () => {
    expect(() => loadStub()({})).toThrow(/^\[tar-noop\] tar is not installed/);
  });

  it("has one dependent in the lockfile, the one whose use of tar is switched off", () => {
    const lock = JSON.parse(
      readFileSync(join(root, "package-lock.json"), "utf8"),
    );
    const kinds = ["dependencies", "optionalDependencies", "peerDependencies"];
    const dependents = Object.entries(lock.packages)
      .filter(([path, entry]) => path && kinds.some((kind) => entry[kind]?.tar))
      .map(([path]) => path);
    expect(dependents).toEqual(["node_modules/onnxruntime-node"]);
  });

  it("is not mistaken for a promise or an ES module wrapper", () => {
    const stub = loadStub();
    expect(stub.then).toBeUndefined();
    expect(stub.__esModule).toBeUndefined();
  });

  it("keeps the CUDA download switched off, the only code path that calls tar", () => {
    const npmrc = readFileSync(join(root, ".npmrc"), "utf8");
    expect(npmrc).toMatch(/^onnxruntime-node-install-cuda=skip\r?$/m);
  });
});
