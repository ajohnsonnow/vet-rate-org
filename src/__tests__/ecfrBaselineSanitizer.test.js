import { describe, it, expect } from "vitest";
import { sanitizeLegalHtml } from "../../scripts/legal-ingestion/sanitize-html.mjs";

// scripts/legal-ingestion/.ecfr-part4-hashes.json stores hashes of this
// function's output, one per section. A change to that output makes the weekly
// freshness check report every section it touches as changed, whether or not
// the regulation did.
describe("the sanitized text the eCFR Part 4 baseline is hashed from", () => {
  it("is unchanged (if this changes on purpose, refresh scripts/legal-ingestion/.ecfr-part4-hashes.json in the same change)", () => {
    const html =
      '<div class="section"><h4>§ 4.0 Example.</h4>' +
      "<p>First   paragraph &amp;\n text.</p><p>Second paragraph. </p>" +
      '<p>See <a href="https://www.va.gov/disability/">https://www.va.gov/disability/</a> ' +
      "and https://example.com/page for more.</p>" +
      "<table><caption>Table I</caption>" +
      "<tr><th>Rating</th><th>Criteria</th></tr>" +
      "<tr><td>10</td><td>Mild | moderate</td></tr></table></div>";

    expect(sanitizeLegalHtml(html)).toBe(
      "§ 4.0 Example.\n\nFirst paragraph & text.\n\nSecond paragraph.\n\n" +
        "See https://www.va.gov/disability/ and [external-link] for more.\n\n" +
        "| Table I |\n| Rating | Criteria |\n| --- | --- |\n| 10 | Mild \\| moderate |",
    );
  });
});
