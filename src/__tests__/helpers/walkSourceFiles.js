import fs from "node:fs";
import path from "node:path";

const SKIPPED_DIRS = new Set(["__tests__", "node_modules"]);
const SOURCE_FILE = /\.(jsx?|json)$/;

function stripLineComment(line) {
  if (line.trimStart().startsWith("//")) return "";
  const at = line.search(/\s\/\/\s/);
  return at === -1 ? line : line.slice(0, at);
}

/**
 * The user-facing text of every .js, .jsx and .json file under `root`, minus
 * tests and comments. Comments are removed by pattern, not by a parser: block
 * comments, whole-line // comments and trailing " // " comments. That is
 * enough to keep a code comment from tripping a wording guard, and a miss only
 * ever leaves text in, never hides it.
 */
export function walkSourceFiles(root) {
  const found = [];
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRS.has(entry.name)) visit(full);
      } else if (SOURCE_FILE.test(entry.name)) {
        let text = fs.readFileSync(full, "utf-8");
        if (!entry.name.endsWith(".json")) {
          text = text
            .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
            .split("\n")
            .map(stripLineComment)
            .join("\n");
        }
        found.push({ file: path.relative(root, full), text });
      }
    }
  };
  visit(root);
  return found;
}
