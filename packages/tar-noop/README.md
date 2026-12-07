# tar-noop: a stand-in for the tar package

## What this is

`package.json` lists `"tar": "file:packages/tar-noop"` as a dependency and
`"tar": "$tar"` under `overrides`, so every request for `tar` anywhere in the
dependency tree resolves to this folder. The real `tar` package is not
installed.

The stand-in loads without error. Every function on it throws an error that
starts with `[tar-noop]`.

## Why

Only one package asks for `tar`: `onnxruntime-node` 1.21, which arrives through
`@huggingface/transformers` 3.x. Its install script loads `tar` on its first
lines and calls it in one place, to unpack CUDA binaries that it downloads on
Linux. [.npmrc](../../.npmrc) switches that download off
(`onnxruntime-node-install-cuda=skip`), because the download address returns
404 and nothing here uses the CUDA provider. With the download off, the script
exits before it reaches the call. No code in this project reads or unpacks an
archive with `tar`.

Between 2026-11-28 and 2026-12-07 `tar` published twelve releases. On
2026-12-07 `npm audit` listed nineteen advisories against the version pinned
here, the widest covering every version up to 8.0.1. That pin (7.5.21, made on
2026-12-01) kept the dependency gate green for less than three days. Versions
8 and later also need Node 22. Carrying a package that is
never executed, and re-pinning it every few days, adds risk and work for no
benefit, so it is not installed at all. The same approach is used for
[sharp](../sharp-noop/package.json) and [dompurify](../dompurify-noop/README.md).

## What depends on this staying true

- `.npmrc` keeps `onnxruntime-node-install-cuda=skip`. If that line goes, the
  install script tries the download on Linux x64. It then fails either on the
  404 or on the error this stand-in throws. Both are loud.
- [`src/__tests__/tarNoop.test.js`](../../src/__tests__/tarNoop.test.js) checks
  the two `package.json` entries, the `.npmrc` line and the error.

## When to remove it

`onnxruntime-node` 1.30 no longer depends on `tar`. It arrives with
`@huggingface/transformers` 4. After that upgrade, delete this folder, the
`tar` line under `dependencies`, the `tar` line under `overrides` and the test.
`npm ls tar` should then print an empty tree.

If a future dependency needs a working `tar`, do not edit this stand-in to
make calls succeed. Remove it and install a current `tar` release, on a Node
version that release supports.
