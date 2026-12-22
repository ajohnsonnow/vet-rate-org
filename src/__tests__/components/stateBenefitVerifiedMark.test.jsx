/**
 * A benefit shows the verified mark only when its own record is verified (S3-3).
 *
 * A state file is "verified" when at least one of its benefits is, so a
 * verified state can hold benefits whose own record says "unverified". Every
 * card must carry either a verified mark (with the record's date and an https
 * source) or the pending-verification notice, and the state-level "Verified
 * Data" banner may show only when every card above it is verified.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import StateBenefitHunter from "../../components/StateBenefitHunter.jsx";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import { figuresInDom } from "../helpers/figureScan.js";

const STATES_DIR = path.join(process.cwd(), "src/data/states");
const stateFiles = fs
  .readdirSync(STATES_DIR)
  .filter((f) => /^[a-z]{2}\.json$/.test(f))
  .map((f) => JSON.parse(fs.readFileSync(path.join(STATES_DIR, f), "utf-8")));

const recordsNamed = (file, name) =>
  file.benefits.filter((b) => (b.name ?? b.benefitName) === name);

async function searchState(code, label) {
  fireEvent.change(screen.getByLabelText("Your State"), {
    target: { value: code },
  });
  fireEvent.change(screen.getByLabelText("Combined VA Rating"), {
    target: { value: "100-PT" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: /Find My State Benefits/ }),
  );
  await waitFor(() =>
    expect(screen.getAllByTestId("benefit-card").length).toBeGreaterThan(0),
  );
  expect(label).toBeTruthy();
}

beforeEach(() => {
  localStorage.clear();
});

describe("State Benefit Hunter verified mark", () => {
  it("finds the 11 benefits whose own record is unverified in verified state files", () => {
    const unverified = stateFiles.flatMap((f) =>
      f.benefits
        .filter((b) => b.verificationStatus !== "verified")
        .map((b) => `${f.stateCode}:${b.id}`),
    );
    expect(unverified).toHaveLength(11);
  });

  it("shows each card as verified only when its record is, and as pending otherwise", async () => {
    render(
      <LanguageProvider>
        <StateBenefitHunter onClose={() => {}} />
      </LanguageProvider>,
    );

    let verifiedMarks = 0;
    let pendingMarks = 0;

    for (const file of stateFiles) {
      await searchState(file.stateCode, file.state);
      const cards = screen.getAllByTestId("benefit-card");
      expect(cards).toHaveLength(file.benefits.length);

      let pendingInState = 0;
      for (const card of cards) {
        const name = within(card).getByRole("heading", {
          level: 4,
        }).textContent;
        const records = recordsNamed(file, name);
        expect(records.length, `${file.stateCode} ${name}`).toBeGreaterThan(0);

        const mark = card.querySelector("[data-verification]");
        expect(mark, `${file.stateCode} ${name} has a mark`).not.toBeNull();

        if (mark.dataset.verification === "verified") {
          verifiedMarks += 1;
          expect(
            records.every((r) => r.verificationStatus === "verified"),
            `${file.stateCode} ${name} shown verified`,
          ).toBe(true);
          expect(mark.textContent).toMatch(
            /Verified [A-Z][a-z]+ \d{1,2}, \d{4}/,
          );
          expect(mark.querySelector('a[href^="https://"]')).not.toBeNull();
        } else {
          pendingMarks += 1;
          pendingInState += 1;
          expect(mark.textContent).toContain(
            "Pending verification: we couldn't confirm every detail of this benefit with the state. Check with the state veterans agency before relying on it.",
          );
          expect(mark.textContent).not.toContain("Template-Generated");
        }
      }

      const bannerText = document.body.textContent;
      if (pendingInState > 0) {
        expect(bannerText, `${file.stateCode} banner`).not.toContain(
          "✓ Verified Data",
        );
        expect(bannerText, `${file.stateCode} banner`).not.toContain(
          "Template-Generated",
        );
      } else {
        expect(bannerText, `${file.stateCode} banner`).toContain(
          "✓ Verified Data",
        );
      }
    }

    expect(pendingMarks).toBe(11);
    expect(verifiedMarks).toBe(
      stateFiles.reduce((n, f) => n + f.benefits.length, 0) - 11,
    );
  }, 120000);

  it("quotes no processing time, success rate or dollar total before a search", () => {
    render(
      <LanguageProvider>
        <StateBenefitHunter onClose={() => {}} />
      </LanguageProvider>,
    );
    expect(
      figuresInDom(document.body).map((f) => `${f.text}: ${f.sentence}`),
    ).toEqual([]);
  });
});
