import { describe, it, expect } from "vitest";
import { clampPopoverTop } from "./tourPlacement";

describe("clampPopoverTop", () => {
  it("leaves a popover that is already clear where it is", () => {
    expect(clampPopoverTop(120, 300, 64, 800)).toBe(120);
  });

  it("moves a popover pinned to the top of the screen below the gutter", () => {
    expect(clampPopoverTop(20, 396, 64, 836)).toBe(64);
    expect(clampPopoverTop(-29, 484, 64, 836)).toBe(64);
  });

  it("moves a popover that runs off the bottom up, but never above the gutter", () => {
    expect(clampPopoverTop(600, 400, 64, 836)).toBe(436);
    expect(clampPopoverTop(60, 900, 64, 836)).toBe(64);
  });
});
