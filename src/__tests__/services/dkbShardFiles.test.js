import { describe, it, expect } from "vitest";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { partUrls } from "../../services/dkbShardRegistry";
import { DKB_SHARD_IDS } from "../../utils/aiSystemPrompts";

// The static host serves the repository's files as they are committed and
// does not resolve Git LFS (docs/adr/ADR-013). A shard the assistant queries
// must therefore be real data in every checkout, CI included.
const LFS_POINTER_PREFIX = "version https://git-lfs.github.com/spec/";

const publicFile = (url) => join(process.cwd(), "public", url);

const registry = JSON.parse(
  readFileSync(publicFile("/dkb-index/registry.json"), "utf8"),
);
const queried = registry.shards.filter((s) => DKB_SHARD_IDS.includes(s.id));
const parts = queried.flatMap((shard) =>
  shard.parts.map((part) => ({
    id: shard.id,
    count: part.count,
    bytes: part.bytes,
    urls: partUrls(shard, part),
  })),
);

describe("shards the assistant queries are real files in the repository", () => {
  it("lists every queried shard in the registry", () => {
    expect(queried.map((s) => s.id).sort()).toEqual([...DKB_SHARD_IDS].sort());
  });

  it.each(parts)(
    "$id: $urls.vectors has the byte count the registry records",
    ({ urls, bytes }) => {
      expect(statSync(publicFile(urls.vectors)).size).toBe(bytes);
    },
  );

  it.each(parts)(
    "$id: $urls.chunks is one JSON record per registry entry, not a Git LFS pointer",
    ({ urls, count }) => {
      const text = readFileSync(publicFile(urls.chunks), "utf8");
      expect(text.startsWith(LFS_POINTER_PREFIX)).toBe(false);
      const lines = text.split("\n").filter(Boolean);
      expect(lines).toHaveLength(count);
      expect(typeof JSON.parse(lines[0]).text).toBe("string");
      expect(typeof JSON.parse(lines[lines.length - 1]).text).toBe("string");
    },
  );
});
