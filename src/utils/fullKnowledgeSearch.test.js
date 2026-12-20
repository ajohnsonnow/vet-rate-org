/**
 * The download size shown next to the "Search VA's full source library"
 * switch. The numbers are constants, so these tests are what keep them true:
 * they read the shipped shard files and the registry, and fail when a file
 * has changed by more than 10 percent or the set of shards the assistant
 * queries is no longer the set the text describes.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  FULL_SEARCH_ONDEVICE_SHARDS,
  FULL_SEARCH_COURT_SHARDS,
  FULL_SEARCH_SHARD_BYTES,
  FULL_SEARCH_EMBEDDER_MODEL,
  FULL_SEARCH_EMBEDDER_BYTES,
  fullSearchDownloadBytes,
  fullSearchDownloadMB,
} from "./fullKnowledgeSearch";
import { DKB_SHARD_IDS, dkbShardIdsFor } from "./aiSystemPrompts";
import { EMBED_MODEL } from "../services/legalRag";
import { partUrls } from "../services/dkbShardRegistry";

const root = process.cwd();
const registry = JSON.parse(
  readFileSync(join(root, "public/dkb-index/registry.json"), "utf8"),
);
const shardOnDisk = (id) => registry.shards.find((s) => s.id === id);

function bytesOnDisk(id) {
  const shard = shardOnDisk(id);
  return shard.parts.reduce((total, part) => {
    const urls = partUrls(shard, part);
    return (
      total +
      statSync(join(root, "public", urls.chunks)).size +
      statSync(join(root, "public", urls.vectors)).size
    );
  }, 0);
}

describe("which shards the text describes", () => {
  it("names exactly the shards the assistant queries, split the way the AI modes split them", () => {
    expect([...FULL_SEARCH_ONDEVICE_SHARDS].sort()).toEqual(
      dkbShardIdsFor({ excludeCourtDecisions: true }).slice().sort(),
    );
    expect(
      [...FULL_SEARCH_ONDEVICE_SHARDS, ...FULL_SEARCH_COURT_SHARDS].sort(),
    ).toEqual([...DKB_SHARD_IDS].sort());
    expect(Object.keys(FULL_SEARCH_SHARD_BYTES).sort()).toEqual(
      [...DKB_SHARD_IDS].sort(),
    );
  });

  it("never counts the Board decisions or the placeholder manual", () => {
    for (const id of ["bva", "m21_4"]) {
      expect(FULL_SEARCH_SHARD_BYTES).not.toHaveProperty(id);
    }
  });
});

describe("size guard: the constants against the files that ship", () => {
  for (const id of ["ecfr", "m21_1", "m21_5", "ogc", "cavc", "fedcir"]) {
    it(`${id} is within 10 percent of its chunk and vector files`, () => {
      const real = bytesOnDisk(id);
      const stated = FULL_SEARCH_SHARD_BYTES[id];
      expect(real).toBeGreaterThan(100_000);
      expect(Math.abs(stated - real) / real).toBeLessThan(0.1);
    });
  }

  it("the files are real data, not pointer text (a pointer would make every figure meaningless)", () => {
    for (const id of DKB_SHARD_IDS) {
      expect(bytesOnDisk(id), id).toBeGreaterThan(100_000);
    }
  });

  it("the total with court decisions is within 10 percent of every file together", () => {
    const real = DKB_SHARD_IDS.reduce((n, id) => n + bytesOnDisk(id), 0);
    const stated =
      fullSearchDownloadBytes({ courts: true }) - FULL_SEARCH_EMBEDDER_BYTES;
    expect(Math.abs(stated - real) / real).toBeLessThan(0.1);
  });
});

describe("the search model", () => {
  it("is the model the registry and the embedder name, so a new model forces a new measurement", () => {
    expect(FULL_SEARCH_EMBEDDER_MODEL).toBe(registry.embedding_model);
    expect(FULL_SEARCH_EMBEDDER_MODEL).toBe(EMBED_MODEL);
  });

  it("is counted once in every size", () => {
    expect(fullSearchDownloadBytes({ courts: false })).toBe(
      FULL_SEARCH_ONDEVICE_SHARDS.reduce(
        (n, id) => n + FULL_SEARCH_SHARD_BYTES[id],
        FULL_SEARCH_EMBEDDER_BYTES,
      ),
    );
    expect(fullSearchDownloadBytes({ courts: true })).toBe(
      fullSearchDownloadBytes({ courts: false }) +
        FULL_SEARCH_COURT_SHARDS.reduce(
          (n, id) => n + FULL_SEARCH_SHARD_BYTES[id],
          0,
        ),
    );
  });
});

describe("the size in megabytes", () => {
  it("is whole decimal megabytes, larger with court decisions", () => {
    const device = fullSearchDownloadMB({ courts: false });
    const courts = fullSearchDownloadMB({ courts: true });
    expect(Number.isInteger(device)).toBe(true);
    expect(Number.isInteger(courts)).toBe(true);
    expect(device).toBe(
      Math.round(fullSearchDownloadBytes({ courts: false }) / 1_000_000),
    );
    expect(courts).toBeGreaterThan(device);
  });
});
