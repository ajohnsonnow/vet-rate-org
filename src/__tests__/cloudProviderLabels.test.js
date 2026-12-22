/**
 * The cloud screen is read by veterans on personal accounts. A HIPAA BAA, a
 * SOC report or FedRAMP authorization belongs to a provider's business or
 * government plans, so none of those may appear as a label on a personal
 * account's provider card or table.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getProviders } from "../utils/multiCloudStorage";

const screen = readFileSync(
  join(process.cwd(), "src/components/MultiCloudManager.jsx"),
  "utf8",
);

describe("cloud provider labels", () => {
  it.each([
    ["FedRAMP", /FedRAMP/i],
    ["SOC 2", /SOC\s?[123]/i],
    ["HIPAA Eligible", /HIPAA[ -]Eligible/i],
    ["ISO 27001", /ISO\s?27001/i],
  ])("does not label any provider %s", (_name, pattern) => {
    expect(screen).not.toMatch(pattern);
  });

  it("claims no certification or HIPAA compliance for any provider", () => {
    for (const { security } of getProviders()) {
      expect(security.hipaaCompliant).toBe(false);
      expect(security).not.toHaveProperty("certifications");
    }
  });

  it("says a HIPAA BAA is a business-plan feature, for all three providers", () => {
    expect(screen.match(/Business plans only/g)).toHaveLength(1);
    expect(screen).toContain('ProviderComparisonRow name="Google Drive"');
    expect(screen).toContain('ProviderComparisonRow name="Dropbox"');
    expect(screen).toContain('ProviderComparisonRow name="OneDrive"');
    expect(screen).toMatch(/never on personal\s+accounts/);
  });
});
