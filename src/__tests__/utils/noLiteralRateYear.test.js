import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

// A rate label that names a year in its text goes stale on the next
// December 1. The year comes from the table's own effective date.
const FILES = [
  "src/i18n/translations.js",
  "src/components/TacticalCalculator.jsx",
  "src/components/TimeMachine.jsx",
  "src/components/RetroPayHunter.jsx",
  "src/components/WhatIfSandbox.jsx",
  "src/components/MillionDollarDashboard.jsx",
  "src/components/RiskAssessment.jsx",
  "src/components/UserManual.jsx",
  "src/components/RateTableNotice.jsx",
  "src/features/home-cta/HomeFeatureCards.jsx",
  "src/data/toolkitData.js",
  "src/utils/aiSystemPrompts.js",
  "src/hooks/useRiskAssessment.js",
];

const YEAR_LABELS = [
  /\b20[12]\d (?:VA )?(?:disability )?(?:rates?|pay|compensation)\b/i,
  /\b(?:rates?|pay) 20[12]\d\b/i,
  /rates20\d\d/i,
];

describe("no rate label names a year in its text", () => {
  it.each(FILES)("%s", (file) => {
    const source = fs.readFileSync(path.join(process.cwd(), file), "utf-8");
    const hits = source
      .split("\n")
      .map((line, i) => ({ line, n: i + 1 }))
      .filter(
        ({ line }) =>
          YEAR_LABELS.some((re) => re.test(line)) && !line.includes("${"),
      );
    expect(hits).toEqual([]);
  });
});
