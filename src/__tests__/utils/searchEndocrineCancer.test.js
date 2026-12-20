/**
 * VA rates thyroid, parathyroid and adrenal cancer under code 7914, whose
 * name does not say "thyroid". The search must still find it.
 */
import { describe, it, expect } from "vitest";
import disabilityData from "../../data/disabilityData.json";
import { searchDisabilityData } from "../../utils/searchUtils";

describe("searching for cancer of an endocrine gland", () => {
  it.each([
    "thyroid cancer",
    "cancer of the thyroid",
    "thyroid carcinoma",
    "adrenal cancer",
    "parathyroid cancer",
  ])("finds code 7914 first for %s", (term) => {
    const found = searchDisabilityData(term, disabilityData);
    expect(found[0]?.diagnosticCode).toBe("7914");
  });

  it("still finds hypothyroidism for hypothyroidism", () => {
    const found = searchDisabilityData("hypothyroidism", disabilityData);
    expect(found[0].diagnosticCode).toBe("7903");
  });
});
