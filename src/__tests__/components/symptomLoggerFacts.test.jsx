/**
 * Symptom Logger facts: the migraine criteria come from the app's own rating
 * data (DC 8100), no type shows a percentage VA does not publish for it, no
 * rating is suggested on screen or in the PDF, and dates are the user's local
 * dates. All log values are invented.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import disabilityData from "../../data/disabilityData.json";

const pdf = vi.hoisted(() => ({ lines: [], saved: [] }));
vi.mock("jspdf", () => ({
  jsPDF: class {
    constructor() {
      this.internal = { pageSize: { getWidth: () => 210 } };
    }
    text(value) {
      pdf.lines.push(String(value));
    }
    splitTextToSize(value) {
      return [String(value)];
    }
    save(name) {
      pdf.saved.push(name);
    }
    addPage() {}
    setFontSize() {}
    setFont() {}
    setTextColor() {}
    setDrawColor() {}
    setFillColor() {}
    roundedRect() {}
  },
}));

const { default: SymptomLogger } =
  await import("../../components/SymptomLogger.jsx");

const KEY = "vetrate_symptom_logs";
const originalTZ = process.env.TZ;

const logFor = (type, date) => ({
  id: `${type}-${date}`,
  type,
  date,
  time: "08:15",
  severity: 6,
  duration: "1-4 hours",
  bodyLocation: "",
  painScale: 5,
  activityImpact: "",
  prostrating: true,
  medication: false,
  triggers: "",
  weather: "",
  stressLevel: 4,
  notes: "",
  createdAt: "2026-12-01T12:00:00.000Z",
});

function open() {
  return render(
    <LanguageProvider>
      <SymptomLogger onClose={() => {}} />
    </LanguageProvider>,
  );
}

const pickType = (label) =>
  fireEvent.click(screen.getByRole("button", { name: new RegExp(label) }));
const openTab = (name) =>
  fireEvent.click(screen.getByRole("button", { name: new RegExp(name) }));

beforeEach(() => {
  localStorage.clear();
  pdf.lines.length = 0;
  pdf.saved.length = 0;
  process.env.TZ = "America/Los_Angeles";
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  process.env.TZ = originalTZ;
});

describe("Symptom Logger migraine criteria", () => {
  const ratings = disabilityData.disabilities.find(
    (entry) => entry.diagnosticCode === "8100",
  ).ratingCriteria.ratings;

  it("shows the DC 8100 wording from the rating data for every level", () => {
    open();
    openTab("Stats & Export");
    for (const level of ["0", "10", "30", "50"]) {
      expect(screen.getByText(ratings[level])).toBeTruthy();
      expect(screen.getByText(`${level}%`)).toBeTruthy();
    }
  });

  it("says 30 percent is characteristic prostrating attacks about once a month", () => {
    open();
    openTab("Stats & Export");
    expect(
      screen.getByText(
        /characteristic prostrating attacks occurring on an average once a month over last several months/,
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        /very frequent completely prostrating and prolonged attacks productive of severe economic inadaptability/,
      ),
    ).toBeTruthy();
  });
});

describe("Symptom Logger types with no single matching code", () => {
  it.each([
    ["IBS Episode"],
    ["Pain Flare-Up"],
    ["Fatigue Episode"],
    ["Sleep Disorder"],
    ["Digestive Issue"],
    ["Mental Health Episode"],
    ["Body Issue/Symptom"],
  ])("%s shows no rating percentage on the stats tab", (label) => {
    open();
    pickType(label);
    openTab("Stats & Export");
    expect(document.body.textContent).not.toMatch(/\d%/);
  });
});

describe("Symptom Logger suggested rating", () => {
  it("shows no suggested rating on screen", () => {
    localStorage.setItem(
      KEY,
      JSON.stringify([
        logFor("migraine", "2026-12-10"),
        logFor("migraine", "2026-12-12"),
        logFor("migraine", "2026-12-15"),
      ]),
    );
    open();
    openTab("Stats & Export");
    expect(document.body.textContent).not.toMatch(/suggested/i);
    expect(document.body.textContent).not.toContain("Your Data");
  });

  it("writes no suggested rating into the PDF", () => {
    localStorage.setItem(
      KEY,
      JSON.stringify([logFor("migraine", "2026-12-10")]),
    );
    open();
    openTab("Stats & Export");
    fireEvent.click(screen.getByRole("button", { name: /Export PDF/ }));
    expect(pdf.lines.length).toBeGreaterThan(0);
    expect(pdf.lines.join("\n")).not.toMatch(/suggested/i);
  });

  it("lists no percentages in the PDF for a type with no single code", () => {
    localStorage.setItem(KEY, JSON.stringify([logFor("pain", "2026-12-10")]));
    open();
    pickType("Pain Flare-Up");
    openTab("Stats & Export");
    fireEvent.click(screen.getByRole("button", { name: /Export PDF/ }));
    expect(pdf.lines.join("\n")).not.toMatch(/\d%/);
  });
});

describe("Symptom Logger wording", () => {
  it("no longer says prostrating is key for higher ratings", () => {
    open();
    expect(document.body.textContent).not.toMatch(/KEY for/i);
    expect(document.body.textContent).toMatch(
      /Describe it as accurately as you can/,
    );
  });
});

describe("Symptom Logger local dates", () => {
  it("fills in today's local date at 8 pm in the evening", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-19T04:00:00.000Z"));
    open();
    expect(screen.getByLabelText("Date").value).toBe("2026-12-18");
  });

  it("shows a saved date as the same day, not the day before", () => {
    localStorage.setItem(
      KEY,
      JSON.stringify([logFor("migraine", "2026-12-19")]),
    );
    open();
    openTab("History");
    expect(screen.getByText(/Sat, Dec 19/)).toBeTruthy();
  });

  it("names the exported file with the local date", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-19T04:00:00.000Z"));
    localStorage.setItem(
      KEY,
      JSON.stringify([logFor("migraine", "2026-12-10")]),
    );
    open();
    openTab("Stats & Export");
    fireEvent.click(screen.getByRole("button", { name: /Export PDF/ }));
    expect(pdf.saved).toEqual(["migraine_log_2026-12-18.pdf"]);
  });
});

describe("Symptom Logger last 30 and 90 days count calendar days", () => {
  const boundaryLogs = () => [
    logFor("migraine", "2026-12-19"),
    logFor("migraine", "2026-11-20"),
    logFor("migraine", "2026-11-19"),
    logFor("migraine", "2026-09-21"),
    logFor("migraine", "2026-09-20"),
  ];
  const statValue = (labelPattern) => {
    const label = screen.getByText(labelPattern);
    return label.previousElementSibling.textContent;
  };

  it.each([
    ["just after midnight", 0, 5],
    ["midday", 12, 0],
    ["just before midnight", 23, 55],
  ])("gives the same counts %s", (_name, hour, minute) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Built here, not in the table: the table is read before TZ is set.
    vi.setSystemTime(new Date(2026, 11, 19, hour, minute));
    localStorage.setItem(KEY, JSON.stringify(boundaryLogs()));
    open();
    openTab("Stats & Export");
    // 30 days: Dec 19 back to Nov 20 is 2 logs; 90 days: Dec 19 back to
    // Sep 21 is 4 logs, an average of 1.3 a month.
    expect(statValue(/Last 30 Days/)).toBe("2");
    expect(statValue(/\(90-day\)/)).toBe("1.3");
  });
});
