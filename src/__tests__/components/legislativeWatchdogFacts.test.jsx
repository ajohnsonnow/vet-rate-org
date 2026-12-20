/**
 * Legislative Watchdog shows only alerts that come from a Federal Register
 * record, works out "open for comment" from the deadline and today's date,
 * and never shows the rescinded 38 CFR 4.10 medication rule as in force.
 * All people and dates other than the real rescission are invented.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import LegislativeWatchdog from "../../components/LegislativeWatchdog";

const TODAY = "2026-12-19T12:00:00";
const RESCISSION_LINK =
  "https://www.govinfo.gov/content/pkg/FR-2026-02-27/html/2026-03940.htm";

const alert = (over) => ({
  id: "2099-00001",
  title: "A test rule",
  type: "proposed_rule",
  status: "comment_period",
  publicationDate: "2026-11-01",
  commentDeadline: "2027-01-19",
  summary: "A test summary.",
  link: "https://www.federalregister.gov/d/2099-00001",
  source: "Federal Register",
  urgency: "low",
  ...over,
});

const MEDICATION_RULE = alert({
  id: "2026-03068",
  title: "Evaluative Rating: Impact of Medication",
  type: "final_rule",
  publicationDate: "2026-02-17",
  commentDeadline: "2026-04-20",
  summary: "VA amends 38 CFR 4.10 so medication effects are not considered.",
  link: "https://www.federalregister.gov/documents/2026/02/17/2026-03068/evaluative-rating-impact-of-medication",
  urgency: "high",
});

function stubSnapshot(alerts) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        generatedAt: new Date().toISOString(),
        alerts,
      }),
    })),
  );
}

async function open(alerts) {
  stubSnapshot(alerts);
  render(<LegislativeWatchdog onClose={() => {}} />);
  await waitFor(() =>
    expect(screen.queryByText(/Scanning Federal Register/)).toBeNull(),
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(TODAY));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("curated cards without a primary source", () => {
  it("shows none of them when the snapshot has no alerts", async () => {
    await open([]);
    const page = document.body.textContent;
    expect(page).not.toMatch(/FILE NOW/);
    expect(page).not.toMatch(/PROTECT YOUR RATING/);
    expect(page).not.toMatch(/Mental Health Rating Criteria/);
    expect(page).not.toMatch(/Sleep Apnea Rating Criteria Discussion/);
    expect(page).not.toMatch(/Tinnitus Rating Evaluation/);
    expect(screen.getByText(/No updates match your filters/)).toBeTruthy();
  });

  it("shows no urgent or open-for-comment badge for an empty list", async () => {
    await open([]);
    expect(screen.queryByText(/Open for Comment/)).toBeNull();
    expect(screen.queryByText(/Urgent Alert/)).toBeNull();
  });
});

describe("status worked out from the deadline", () => {
  it("does not show a past deadline as open for comment", async () => {
    await open([
      alert({
        id: "2099-00002",
        title: "Past rule",
        commentDeadline: "2026-03-15",
      }),
    ]);
    expect(screen.getByText("Past rule")).toBeTruthy();
    expect(screen.queryByText("COMMENT PERIOD")).toBeNull();
    expect(screen.queryByText(/Open for Comment/)).toBeNull();
    expect(screen.getByText("COMMENT CLOSED")).toBeTruthy();
  });

  it("shows a future deadline as open and counts it", async () => {
    await open([alert({ title: "Future rule" })]);
    expect(screen.getByText("COMMENT PERIOD")).toBeTruthy();
    expect(screen.getByText(/1 Open for Comment/)).toBeTruthy();
  });

  it("still shows the deadline day itself as open", async () => {
    await open([alert({ title: "Today rule", commentDeadline: "2026-12-19" })]);
    expect(screen.getByText("COMMENT PERIOD")).toBeTruthy();
  });

  it("shows the day after the deadline as closed", async () => {
    await open([
      alert({ title: "Yesterday rule", commentDeadline: "2026-12-18" }),
    ]);
    expect(screen.queryByText("COMMENT PERIOD")).toBeNull();
    expect(screen.getByText("COMMENT CLOSED")).toBeTruthy();
  });

  it("shows the deadline on the calendar day it names in a US time zone", async () => {
    const originalTZ = process.env.TZ;
    process.env.TZ = "America/Los_Angeles";
    try {
      await open([
        alert({ title: "Zone rule", commentDeadline: "2027-01-19" }),
      ]);
      const due = screen.getByText(/Comments Due/);
      expect(due.textContent).toMatch(/1\/19\/2027/);
    } finally {
      process.env.TZ = originalTZ;
    }
  });
});

describe("the rescinded 38 CFR 4.10 medication rule", () => {
  it("is shown as rescinded effective February 27, 2026, with the notice link", async () => {
    await open([MEDICATION_RULE]);
    expect(screen.getByText("RESCINDED")).toBeTruthy();
    const page = document.body.textContent;
    expect(page).toMatch(/rescinded[^.]*February 27, 2026/i);
    expect(page).toMatch(/restored the earlier text/i);
    const links = [...document.querySelectorAll("a")].map((a) =>
      a.getAttribute("href"),
    );
    expect(links).toContain(RESCISSION_LINK);
    expect(links.some((href) => /2026-03068/.test(href || ""))).toBe(false);
  });

  it("is not open for comment, not urgent and not labelled a final rule", async () => {
    await open([MEDICATION_RULE]);
    expect(screen.queryByText("COMMENT PERIOD")).toBeNull();
    expect(screen.queryByText(/Open for Comment/)).toBeNull();
    expect(screen.queryByText(/URGENT/)).toBeNull();
    expect(screen.queryByText("FINAL RULE")).toBeNull();
  });

  it("is still shown as rescinded when the weekly snapshot is missing and the live feed returns it", async () => {
    const calls = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) => {
        calls.push(String(url));
        if (String(url).startsWith("/data/")) return { ok: false, status: 404 };
        return {
          ok: true,
          status: 200,
          json: async () => ({
            results: [
              {
                document_number: "2026-03068",
                title: "Evaluative Rating: Impact of Medication",
                abstract: "Amends 38 CFR 4.10, VASRD, disability rating.",
                publication_date: "2026-02-17",
                type: "Rule",
                html_url: "https://www.federalregister.gov/d/2026-03068",
                comments_close_on: "2026-04-20",
              },
            ],
          }),
        };
      }),
    );
    render(<LegislativeWatchdog onClose={() => {}} />);
    await screen.findByText("RESCINDED");
    expect(calls.some((c) => c.includes("federalregister.gov/api"))).toBe(true);
    expect(screen.queryByText("COMMENT PERIOD")).toBeNull();
  });
});

describe("the snapshot file itself", () => {
  it("no longer lists the medication rule as open for comment", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const file = JSON.parse(
      readFileSync(
        join(process.cwd(), "public", "data", "legislative-alerts.json"),
        "utf8",
      ),
    );
    const rule = file.alerts.find((a) => a.id === "2026-03068");
    expect(rule.status).toBe("rescinded");
    expect(rule.link).toBe(RESCISSION_LINK);
    expect(rule.commentDeadline).toBeNull();
    expect(rule.summary).toMatch(/rescinded/i);
  });
});

describe("urgent badge and count", () => {
  it("does not show URGENT or count a card whose deadline has passed", async () => {
    await open([
      alert({
        id: "2099-00003",
        title: "Old urgent rule",
        type: "final_rule",
        commentDeadline: "2026-03-15",
        urgency: "high",
      }),
    ]);
    expect(screen.getByText("Old urgent rule")).toBeTruthy();
    expect(screen.queryByText(/URGENT/)).toBeNull();
    expect(screen.queryByText(/Urgent Alert/)).toBeNull();
  });

  it("does not show URGENT or count a rescinded rule", async () => {
    await open([MEDICATION_RULE]);
    expect(screen.queryByText(/URGENT/)).toBeNull();
    expect(screen.queryByText(/Urgent Alert/)).toBeNull();
  });

  it("still shows URGENT for a high-urgency card whose deadline is ahead", async () => {
    await open([alert({ title: "Open urgent rule", urgency: "high" })]);
    expect(screen.getByText(/🚨 URGENT/)).toBeTruthy();
    expect(screen.getByText(/1 Urgent Alert/)).toBeTruthy();
  });
});

describe("a comment period whose deadline cannot be read", () => {
  it.each([
    ["null", null],
    ["a timestamp", "2027-01-19T00:00:00Z"],
    ["unreadable text", "next spring"],
    ["a day that is not on the calendar", "2027-02-30"],
    ["a month that does not exist", "2027-13-01"],
  ])("is not shown as open when the deadline is %s", async (_name, value) => {
    await open([
      alert({ title: "Unknown deadline rule", commentDeadline: value }),
    ]);
    expect(screen.getByText("Unknown deadline rule")).toBeTruthy();
    expect(screen.queryByText("COMMENT PERIOD")).toBeNull();
    expect(screen.queryByText(/Open for Comment/)).toBeNull();
    expect(screen.getByText(/deadline is unknown/i)).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Read More/ }).getAttribute("href"),
    ).toBe("https://www.federalregister.gov/d/2099-00001");
  });
});

describe("a comment period with an unknown deadline is not urgent", () => {
  it.each([
    ["null", null],
    ["unreadable text", "next spring"],
    ["a day that is not on the calendar", "2027-02-30"],
  ])(
    "shows no URGENT badge or count when the deadline is %s",
    async (_n, value) => {
      await open([
        alert({
          title: "Unknown deadline urgent rule",
          commentDeadline: value,
          urgency: "high",
        }),
      ]);
      expect(screen.getByText("Unknown deadline urgent rule")).toBeTruthy();
      expect(screen.queryByText(/URGENT/)).toBeNull();
      expect(screen.queryByText(/Urgent Alert/)).toBeNull();
    },
  );
});

describe("dates that cannot be read", () => {
  it("does not print Invalid Date for a bad publication date", async () => {
    await open([alert({ publicationDate: "not a date" })]);
    expect(document.body.textContent).not.toMatch(/Invalid Date/);
    expect(screen.getByText(/Published: date unavailable/)).toBeTruthy();
  });

  it("does not turn a day that is not on the calendar into another date", async () => {
    await open([alert({ publicationDate: "2027-02-30" })]);
    expect(screen.getByText(/Published: date unavailable/)).toBeTruthy();
  });

  it("still reads a real leap day", async () => {
    await open([alert({ commentDeadline: "2028-02-29" })]);
    expect(screen.getByText(/Comments Due:/)).toBeTruthy();
    expect(screen.queryByText(/deadline is unknown/i)).toBeNull();
  });
});
