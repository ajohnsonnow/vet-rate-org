/**
 * The shard warm-up fetches what the chosen backend will query: the on-device
 * backends leave the CAVC and Federal Circuit shards out of every answer
 * (DKB_BUDGET_BY_MODE), so downloading them for those veterans is wasted.
 */
import { describe, it, expect, beforeEach } from "vitest";
import {
  getDKBShardIdsInUse,
  setAIMode,
  AI_MODES,
} from "../../utils/unifiedAIService";
import { DKB_SHARD_IDS, dkbShardIdsFor } from "../../utils/aiSystemPrompts";

const COURT = ["cavc", "fedcir"];

beforeEach(() => {
  localStorage.clear();
});

describe("dkbShardIdsFor", () => {
  it("lists every grounding shard, and without the court shards when they are excluded", () => {
    expect(dkbShardIdsFor()).toEqual([...DKB_SHARD_IDS]);
    expect(dkbShardIdsFor({ excludeCourtDecisions: true })).toEqual(
      DKB_SHARD_IDS.filter((id) => !COURT.includes(id)),
    );
  });
});

describe("getDKBShardIdsInUse", () => {
  it.each([AI_MODES.CLOUD, AI_MODES.LOCAL_SERVER])(
    "%s queries every grounding shard",
    async (mode) => {
      setAIMode(mode);

      expect(await getDKBShardIdsInUse()).toEqual([...DKB_SHARD_IDS]);
    },
  );

  it.each([AI_MODES.SWARM, AI_MODES.WLLAMA, AI_MODES.LOCAL])(
    "%s leaves the court shards out",
    async (mode) => {
      setAIMode(mode);

      const ids = await getDKBShardIdsInUse();

      expect(ids).toEqual(DKB_SHARD_IDS.filter((id) => !COURT.includes(id)));
      for (const court of COURT) expect(ids).not.toContain(court);
    },
  );

  it("a veteran who never chose a mode gets the default, the on-device Warrant Council", async () => {
    const ids = await getDKBShardIdsInUse();

    expect(ids).not.toContain("cavc");
    expect(ids).toContain("ecfr");
  });
});
