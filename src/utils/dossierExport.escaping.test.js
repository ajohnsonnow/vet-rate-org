/**
 * The dossier opens as a page on this site's own address, so one value printed
 * unescaped would run as script with access to everything the veteran saved.
 * Every field the dossier reads is filled with markup here, and the page has to
 * keep the same elements it has for harmless text.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { generateDossierHTML } from "./dossierExport";

const PAYLOADS = [
  `x"><script>document.title="MARKER"</script><i class="`,
  `x' onmouseover='document.title="MARKER"' y="`,
  `<img src=x onerror=document.title="MARKER">`,
  `</title></style></pre></textarea><script>MARKER</script>`,
];

const dataWith = (v) => ({
  vet_rate_veteran_profile: {
    fullName: v,
    branch: v,
    currentCombinedRating: v,
    mos: v,
    serviceStartDate: v,
    serviceEndDate: v,
    lastUpdated: v,
  },
  vet_rate_service_history: {
    deployments: [
      { location: v, startDate: v, endDate: v, combat: true },
      { theater: v, startDate: v },
    ],
  },
  vet_rate_saved_claims: [
    {
      id: "claim_a",
      conditionName: v,
      parentCondition: v,
      diagnosticCode: v,
      status: v,
      dateSaved: v,
    },
    { id: "claim_b", conditionName: v, dateUpdated: v },
  ],
  vet_rate_statements: {
    claim_a: {
      condition: v,
      primaryCondition: v,
      statement: v,
      answers: { [v]: v },
      savedDate: v,
    },
    claim_b: { statement: `Begins [${v}] here.`, generatedDate: v },
  },
  vet_rate_my_ratings: [
    { condition: v, rating: v, diagnosticCode: v, status: v },
    { name: v, percentage: v, dc: v },
  ],
  vet_rate_saved_forms: [
    { formName: v, description: v, data: { [v]: v }, savedAt: v },
    { name: v, createdAt: v },
    { id: v },
  ],
});

function dossierFor(value) {
  for (const [key, item] of Object.entries(dataWith(value))) {
    localStorage.setItem(key, JSON.stringify(item));
  }
  const html = generateDossierHTML();
  return {
    html,
    page: new DOMParser().parseFromString(html, "text/html"),
  };
}

const outline = (page) =>
  Array.from(page.querySelectorAll("*"), (el) => [
    el.tagName,
    ...Array.from(el.attributes, (a) => `${a.name}=${a.value}`),
  ]);

describe("dossier escapes every value it prints", () => {
  beforeEach(() => localStorage.clear());

  it.each(PAYLOADS)("stays the same page when every field holds %s", (bad) => {
    const harmless = outline(dossierFor("plain text").page);
    localStorage.clear();
    const { page } = dossierFor(bad);
    expect(page.querySelectorAll("script, img, [onmouseover]")).toHaveLength(0);
    expect(outline(page)).toEqual(harmless);
  });

  it("still shows the text, numbers and dates as written", () => {
    localStorage.setItem(
      "vet_rate_my_ratings",
      JSON.stringify([{ name: 'Bob\'s <knee> & "back"', rating: 30 }]),
    );
    localStorage.setItem(
      "vet_rate_veteran_profile",
      JSON.stringify({ fullName: "Pat Example", currentCombinedRating: 30 }),
    );
    const page = new DOMParser().parseFromString(
      generateDossierHTML(),
      "text/html",
    );
    const cells = Array.from(
      page.querySelectorAll(".ratings-table tbody td"),
      (cell) => cell.textContent,
    );
    expect(cells[0]).toBe('Bob\'s <knee> & "back"');
    expect(cells[1]).toBe("30%");
    expect(page.querySelector(".profile-grid").textContent).toContain("30%");
  });

  it("prints an object where text was expected instead of failing", () => {
    localStorage.setItem(
      "vet_rate_saved_claims",
      JSON.stringify([
        { conditionName: { toString: "x" }, status: { a: "<b>" } },
      ]),
    );
    expect(() => generateDossierHTML()).not.toThrow();
  });

  it("tells the browser to run no scripts in the page at all", () => {
    expect(dossierFor("plain").html).toContain(
      `content="default-src 'none'; style-src 'unsafe-inline'"`,
    );
  });
});
