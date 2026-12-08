import { describe, it, expect, vi } from "vitest";
import {
  assertCoverageFloor,
  fetchSectionHtml,
  resolveMaxFailRate,
} from "../../scripts/legal-ingestion/fetch-ecfr.mjs";

/**
 * C-H01: fetch-ecfr swallowed every per-section HTTP failure and only guarded
 * against "zero records" — a transient eCFR outage that dropped 40% of Part 4
 * still published the surviving 60% as the new canonical RAG index. The fetch
 * now refuses to publish once the failure rate clears a floor.
 */
describe("eCFR coverage floor (C-H01)", () => {
  it("passes when no sections failed", () => {
    expect(assertCoverageFloor(0, 100, 0.05)).toBe(0);
  });

  it("passes at exactly the threshold", () => {
    expect(assertCoverageFloor(5, 100, 0.05)).toBeCloseTo(0.05);
  });

  it("throws when the failure rate exceeds the floor", () => {
    expect(() => assertCoverageFloor(6, 100, 0.05)).toThrow(
      /coverage floor breached/i,
    );
  });

  it("names the counts when a large slice fails", () => {
    expect(() => assertCoverageFloor(40, 100, 0.05)).toThrow(/40\/100/);
  });

  it("treats an empty section list as non-failing", () => {
    expect(assertCoverageFloor(0, 0, 0.05)).toBe(0);
  });

  it("rejects a single failed section by default", () => {
    expect(() => assertCoverageFloor(1, 564)).toThrow(/1\/564/);
  });

  it("resolves a zero-tolerance floor when the override is unset", () => {
    expect(resolveMaxFailRate({})).toBe(0);
  });

  it("lets ECFR_MAX_FAIL_RATE allow a deliberate partial run", () => {
    const rate = resolveMaxFailRate({ ECFR_MAX_FAIL_RATE: "0.05" });
    expect(rate).toBeCloseTo(0.05);
    expect(assertCoverageFloor(16, 564, rate)).toBeCloseTo(16 / 564);
    expect(() => assertCoverageFloor(29, 564, rate)).toThrow(
      /coverage floor breached/i,
    );
  });

  it.each(["abc", "-0.1", "5", "NaN"])(
    "refuses an unusable ECFR_MAX_FAIL_RATE (%s) instead of disabling the floor",
    (raw) => {
      expect(() => resolveMaxFailRate({ ECFR_MAX_FAIL_RATE: raw })).toThrow(
        /ECFR_MAX_FAIL_RATE/,
      );
    },
  );
});

describe("eCFR section fetch retry", () => {
  const sec = { date: "2026-12-06", part: "3", section: "3.114" };
  const res = (status, body = "") => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
  });

  it("returns the body after two 503s then a 200", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(res(503))
      .mockResolvedValueOnce(res(503))
      .mockResolvedValueOnce(res(200, "<p>body</p>"));
    const sleep = vi.fn().mockResolvedValue();

    await expect(fetchSectionHtml(sec, { fetchImpl, sleep })).resolves.toBe(
      "<p>body</p>",
    );
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([2000, 6000]);
  });

  it("fails after exactly three calls when every attempt is a 503", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(res(503));
    const sleep = vi.fn().mockResolvedValue();

    await expect(fetchSectionHtml(sec, { fetchImpl, sleep })).rejects.toThrow(
      /HTTP 503/,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("does not retry a 404", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(res(404));
    const sleep = vi.fn().mockResolvedValue();

    await expect(fetchSectionHtml(sec, { fetchImpl, sleep })).rejects.toThrow(
      /HTTP 404/,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries HTTP 429", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(res(429))
      .mockResolvedValueOnce(res(200, "ok"));
    const sleep = vi.fn().mockResolvedValue();

    await expect(fetchSectionHtml(sec, { fetchImpl, sleep })).resolves.toBe(
      "ok",
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("retries a rejected fetch (network error)", async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(res(200, "ok"));
    const sleep = vi.fn().mockResolvedValue();

    await expect(fetchSectionHtml(sec, { fetchImpl, sleep })).resolves.toBe(
      "ok",
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("reports the network error after three rejected fetches", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    const sleep = vi.fn().mockResolvedValue();

    await expect(fetchSectionHtml(sec, { fetchImpl, sleep })).rejects.toThrow(
      /fetch failed/,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
});
