import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { startShardWarmup } = vi.hoisted(() => ({ startShardWarmup: vi.fn() }));
vi.mock("../services/dkbShardWarmup", () => ({ startShardWarmup }));

import { useAIAssistant } from "./useAIAssistant";

beforeEach(() => {
  localStorage.clear();
  startShardWarmup.mockClear();
});

describe("useAIAssistant starts the shard warm-up on the veteran's own open", () => {
  it("opening the assistant starts it", () => {
    const { result } = renderHook(() => useAIAssistant());

    act(() => result.current.open("Home"));

    expect(startShardWarmup).toHaveBeenCalledTimes(1);
  });

  it("toggling it open starts it, toggling it closed does not", () => {
    const { result } = renderHook(() => useAIAssistant());

    act(() => result.current.toggle("Home"));
    expect(startShardWarmup).toHaveBeenCalledTimes(1);
    act(() => result.current.toggle("Home"));

    expect(startShardWarmup).toHaveBeenCalledTimes(1);
  });

  it("rendering alone starts nothing, even when the assistant comes up already open", () => {
    localStorage.setItem("vet_rate_ai_assistant_used", "true");

    const { result } = renderHook(() => useAIAssistant());

    expect(result.current.isOpen).toBe(true);
    expect(startShardWarmup).not.toHaveBeenCalled();
  });

  it("closing starts nothing", () => {
    const { result } = renderHook(() => useAIAssistant());

    act(() => result.current.close());

    expect(startShardWarmup).not.toHaveBeenCalled();
  });
});
