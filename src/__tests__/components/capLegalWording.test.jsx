/**
 * Plain legal wording the S3-3 source check settled for the C&P simulator
 * terminology screen, so the wrong versions cannot come back: Higher-Level
 * Review (38 CFR 3.2601), review options (38 CFR 3.2500), Board dockets
 * (38 CFR 20.301-20.303), remand (38 CFR 20.802), the CAVC deadline
 * (38 U.S.C. 7266(a)) and rating protection (38 CFR 3.344, 3.951(b)).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import CAPSimulator from "../../components/CAPSimulator.jsx";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import { domText } from "../helpers/figureScan.js";

function glossaryText() {
  render(
    <LanguageProvider>
      <CAPSimulator onClose={vi.fn()} onSendToCalculator={vi.fn()} />
    </LanguageProvider>,
  );
  fireEvent.click(screen.getByText("Learn Terminology"));
  fireEvent.click(screen.getByRole("button", { name: /Expand All/ }));
  return domText(document.body);
}

describe("C&P simulator terminology legal wording", () => {
  it("does not bring back the wording the source check rejected", () => {
    const text = glossaryText();
    for (const wrong of [
      /essentially permanent/i,
      /not a denial/i,
      /mails its decision/i,
      /almost no exceptions/i,
      /senior VA employee/i,
      /clear and obvious errors/i,
      /you have 1 year to choose/i,
      /extend that deadline/i,
    ]) {
      expect(text).not.toMatch(wrong);
    }
  });

  it("states the rules as the source check settled them", () => {
    const text = glossaryText();
    expect(text).toMatch(
      /experienced reviewer who didn't take part in the earlier decision.*difference of opinion.*won't consider new evidence/,
    );
    expect(text).toMatch(
      /Within 1 year of the decision you can ask for a Higher-Level Review or appeal to the Board\. You can file a Supplemental Claim at any time, but filing within 1 year keeps your original date\./,
    );
    expect(text).toMatch(
      /decides on the record as it stood when VA made its decision: no new evidence and no hearing/,
    );
    expect(text).toMatch(
      /A remand sends the appeal back to VA to correct an error made before its decision; VA then makes a new decision\./,
    );
    expect(text).toMatch(
      /120 days after the date notice of the Board's decision is issued.*File within 120 days; don't count on the court accepting a late appeal\./,
    );
    expect(text).toMatch(
      /A rating held at or above a level for 20 years or more can't be lowered below that level except for fraud\. For a rating held 5 years or more, VA must have evidence that clearly shows sustained improvement before lowering it \(this doesn't cover conditions that are still expected to improve\)\./,
    );
  });
});
