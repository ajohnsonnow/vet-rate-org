import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { VA_GLOSSARY } from "../../utils/vaGlossary";

const manualText = readFileSync(
  join(process.cwd(), "src", "components", "UserManual.jsx"),
  "utf8",
);

describe("Camp Lejeune wording", () => {
  it("the glossary does not say the PACT Act created the presumptions", () => {
    const entry = VA_GLOSSARY["Camp Lejeune"];
    expect(entry).toBeDefined();
    expect(entry).not.toMatch(/established by PACT Act/i);
    expect(entry).toMatch(/38 CFR 3\.309\(f\)/);
    expect(entry).toMatch(/2017/);
  });

  it("the User Manual does not say the PACT Act created the presumptions", () => {
    const line = manualText
      .split("\n")
      .find((l) => l.startsWith("- **Camp Lejeune**"));
    expect(line).toBeDefined();
    expect(line).not.toMatch(/established by PACT Act/i);
    expect(line).toMatch(/38 CFR 3\.309\(f\)/);
    expect(line).toMatch(/2017/);
    expect(line).toMatch(/right to sue|lawsuit/i);
  });
});
