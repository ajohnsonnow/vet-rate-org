import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import {
  assertCoverageFloor,
  fetchSectionHtml,
  fetchSectionRecords,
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

  it.each(["abc", "-0.1", "5", "NaN", "Infinity", "1", "0x1"])(
    "refuses an unusable ECFR_MAX_FAIL_RATE (%s) instead of disabling the floor",
    (raw) => {
      expect(() => resolveMaxFailRate({ ECFR_MAX_FAIL_RATE: raw })).toThrow(
        /ECFR_MAX_FAIL_RATE/,
      );
    },
  );
});

const sec = { date: "2026-12-06", part: "3", section: "3.114" };
const res = (status, body = "") => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => body,
});

describe("eCFR section fetch: transient failures are retried", () => {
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

  it.each([429, 500, 502, 504])("retries HTTP %i", async (status) => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(res(status))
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

  it("retries when a 200 response fails while its body is read", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => {
          throw new TypeError("terminated");
        },
      })
      .mockResolvedValueOnce(res(200, "ok"));
    const sleep = vi.fn().mockResolvedValue();

    await expect(fetchSectionHtml(sec, { fetchImpl, sleep })).resolves.toBe(
      "ok",
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("retries a 200 with a blank body", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(res(200, " \n"))
      .mockResolvedValueOnce(res(200, "<p>body</p>"));
    const sleep = vi.fn().mockResolvedValue();

    await expect(fetchSectionHtml(sec, { fetchImpl, sleep })).resolves.toBe(
      "<p>body</p>",
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe("eCFR section fetch: where retrying stops", () => {
  it("fails after exactly three calls when every attempt is a 503", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(res(503));
    const sleep = vi.fn().mockResolvedValue();

    await expect(fetchSectionHtml(sec, { fetchImpl, sleep })).rejects.toThrow(
      /HTTP 503/,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("reports the network error after three rejected fetches", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    const sleep = vi.fn().mockResolvedValue();

    await expect(fetchSectionHtml(sec, { fetchImpl, sleep })).rejects.toThrow(
      /fetch failed/,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("fails after three blank bodies", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(res(200, ""));
    const sleep = vi.fn().mockResolvedValue();

    await expect(fetchSectionHtml(sec, { fetchImpl, sleep })).rejects.toThrow(
      /empty body/,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it.each([400, 403, 404, 428, 451, 499])(
    "does not retry HTTP %i",
    async (status) => {
      const fetchImpl = vi.fn().mockResolvedValue(res(status));
      const sleep = vi.fn().mockResolvedValue();

      await expect(fetchSectionHtml(sec, { fetchImpl, sleep })).rejects.toThrow(
        new RegExp(`HTTP ${status}`),
      );
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect(sleep).not.toHaveBeenCalled();
    },
  );
});

describe("eCFR section loop", () => {
  const sections = ["4.1", "4.2", "4.3", "4.4"].map((section) => ({
    part: "4",
    section,
    label: `§ ${section} Example.`,
  }));
  const bodyFor = ({ section }) => `<p>Text of ${section}.</p>`;
  const losing = (lost) =>
    vi.fn(async (s) => {
      if (s.section === lost) throw new Error("section … → HTTP 503");
      return bodyFor(s);
    });
  const run = (fetchSection, maxFailRate = 0) =>
    fetchSectionRecords(sections, {
      date: "2026-12-06",
      maxFailRate,
      fetchSection,
      throttle: async () => {},
    });

  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns one record per section, in order", async () => {
    const fetchSection = vi.fn(async (s) => bodyFor(s));

    const records = await run(fetchSection);

    expect(fetchSection).toHaveBeenNthCalledWith(1, {
      date: "2026-12-06",
      part: "4",
      section: "4.1",
    });
    expect(records.map((r) => r.citation)).toEqual([
      "38 CFR § 4.1",
      "38 CFR § 4.2",
      "38 CFR § 4.3",
      "38 CFR § 4.4",
    ]);
    expect(records[1].body).toBe("Text of 4.2.");
    expect(records[1].source_url).toMatch(/part-4\/section-4\.2$/);
  });

  it("stops at the first lost section and never requests the ones after it", async () => {
    const fetchSection = losing("4.2");

    await expect(run(fetchSection)).rejects.toThrow(
      /coverage floor breached: 1\/4/,
    );
    expect(fetchSection.mock.calls.map(([s]) => s.section)).toEqual([
      "4.1",
      "4.2",
    ]);
  });

  it("carries on past a lost section while the override allows it", async () => {
    const records = await run(losing("4.2"), 0.5);

    expect(records.map((r) => r.citation)).toEqual([
      "38 CFR § 4.1",
      "38 CFR § 4.3",
      "38 CFR § 4.4",
    ]);
  });

  it("counts a section with no text after sanitizing as lost", async () => {
    const fetchSection = vi.fn(async (s) =>
      s.section === "4.3" ? "<div><script>x()</script></div>" : bodyFor(s),
    );

    await expect(run(fetchSection)).rejects.toThrow(
      /coverage floor breached: 1\/4/,
    );
    expect(fetchSection).toHaveBeenCalledTimes(3);
  });
});
