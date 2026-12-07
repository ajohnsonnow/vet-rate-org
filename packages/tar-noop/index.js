// Stand-in for the `tar` package. See README.md in this folder.
//
// onnxruntime-node loads `tar` at the top of its install script and calls it
// only to unpack CUDA binaries, a download that .npmrc switches off. Every
// call throws, so anything that starts using tar fails loudly instead of
// running without the real package.

const ERR =
  "[tar-noop] tar is not installed in this project. packages/tar-noop stands " +
  "in for it because nothing here reads or unpacks an archive. If you need " +
  "tar, read packages/tar-noop/README.md before removing the stub.";

function unavailable() {
  throw new Error(ERR);
}

module.exports = new Proxy(
  {},
  {
    get(_target, prop) {
      if (typeof prop === "symbol" || prop === "then" || prop === "__esModule")
        return undefined;
      return unavailable;
    },
  },
);
