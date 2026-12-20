/**
 * Clear All Data and Atomic Wipe both end in wipeAllLocalData, which clears
 * localStorage: the "Search VA's full source library" switch must be off after
 * them, and the key must not survive in any other form.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../utils/dataWipeChannel", () => ({
  broadcastDataWipe: vi.fn(),
  broadcastWipePending: vi.fn(),
}));

import { wipeAllLocalData } from "./AtomicWipe";
import {
  FULL_DKB_GROUNDING_KEY,
  isFullDKBGroundingEnabled,
  setFullDKBGroundingEnabled,
} from "../utils/dkbGroundingFlag";

beforeEach(() => {
  localStorage.clear();
});

describe("the wipe and the Settings switch", () => {
  it("resets the switch to off and removes the stored key", async () => {
    setFullDKBGroundingEnabled(true);
    expect(isFullDKBGroundingEnabled()).toBe(true);

    await wipeAllLocalData([]);

    expect(isFullDKBGroundingEnabled()).toBe(false);
    expect(localStorage.getItem(FULL_DKB_GROUNDING_KEY)).toBeNull();
  });
});
