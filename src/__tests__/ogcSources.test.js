/**
 * Every VA General Counsel precedent opinion the app holds must be backed by
 * VA's own text. Earlier generators wrote, under real opinion numbers, a
 * subject and a "HELD (BINDING INTERPRETATION)" holding nobody had read in the
 * opinion (27-97 was shown as Gulf War illness; VA's 27-97 is about service off
 * Vietnam), and placeholders for the rest. An entry may stay only if its
 * number is on VA's index and it says no more than VA's title for it.
 *
 * The official titles are in scripts/legal-ingestion/ogc-official-titles.json,
 * read from VA's yearly index pages on 2026-12-19.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import {
  loadOgcOfficialTitles,
  ogcFetchedBodyReason,
  ogcKey,
  ogcUnsupportedReason,
} from "../../scripts/legal-ingestion/ogc-citation.mjs";
import { WEB_DATABASE_COUNT } from "../utils/dkbIndexedDB";

const ROOT = process.cwd();
const readText = (rel) => readFileSync(join(ROOT, rel), "utf8");
const readJson = (rel) => JSON.parse(readText(rel));

const official = loadOgcOfficialTitles();
const listFile = readJson("scripts/legal-ingestion/ogc-official-titles.json");

const OGC_CITATION = /VAOPGCPREC\s*(\d{1,3})\s*-\s*(\d{2,4})/gi;

function unsupported(entries) {
  return entries
    .map((e) => ({ id: e.id, reason: ogcUnsupportedReason(e, official) }))
    .filter((r) => r.reason);
}

describe("the checked-in list of official VA titles", () => {
  it("has number, year, title, VA address and retrieval date on every row", () => {
    expect(listFile.retrieved).toBe("2026-12-19");
    expect(official.size).toBe(listFile.opinions.length);
    for (const o of listFile.opinions) {
      expect(Number.isInteger(o.number) && o.number > 0).toBe(true);
      expect(o.year).toBeGreaterThanOrEqual(1987);
      expect(o.title.trim().length).toBeGreaterThan(10);
      expect(o.url).toMatch(
        new RegExp(`^https://www\\.va\\.gov/ogc/docs/${o.year}/`, "i"),
      );
      expect(o.retrieved).toBe("2026-12-19");
    }
  });

  it("gives the subjects that earlier entries got wrong", () => {
    const title = (key) => official.get(key).title;
    expect(title("27-1997")).toMatch(/Republic of Vietnam/);
    expect(title("27-1997")).not.toMatch(/Gulf War/i);
    expect(title("3-1997")).toMatch(/Offset of Benefits/);
    expect(title("12-1999")).toMatch(/Engaged in Combat/);
    expect(title("23-1997")).toBe("Multiple Ratings for Knee Disability");
    expect(official.has("27-2003")).toBe(false);
  });
});

describe("the check itself", () => {
  const cite = (n) => `VAOPGCPREC ${n}`;

  it("accepts an entry that gives only the official title", () => {
    expect(
      ogcUnsupportedReason(
        {
          citation: cite("23-97"),
          text: "VAOPGCPREC 23-97 - Multiple Ratings for Knee Disability",
        },
        official,
      ),
    ).toBeNull();
  });

  it("refuses a made-up holding, a placeholder and a wrong subject", () => {
    const invented = `VAOPGCPREC CITATION: VAOPGCPREC 27-97\nSUBJECT: Gulf War Undiagnosed Illness - Time Limits\n\nHELD (BINDING INTERPRETATION):\nA veteran has until 2011 to show a Gulf War illness.`;
    const cases = [
      { citation: cite("27-97"), text: invented },
      {
        citation: cite("16-1997"),
        text: "Citation: VAOPGCPREC 16-1997\nOpinion content could not be retrieved. See URL for full text.",
      },
      {
        citation: cite("27-97"),
        text: "Gulf War Undiagnosed Illness - Time Limits",
      },
      {
        citation: cite("23-97"),
        text: "Multiple Ratings for Knee Disability. A veteran with arthritis deserves at least 10%.",
      },
      { citation: cite("27-2003"), text: "Interpretation of Diagnostic Codes" },
      { citation: "", text: "Multiple Ratings for Knee Disability" },
    ];
    for (const entry of cases) {
      expect(ogcUnsupportedReason(entry, official)).not.toBeNull();
    }
  });

  it("wants extracted PDF text before a fetched opinion counts as VA's words", () => {
    const synopsis =
      "VA OGC Precedent Opinion VAOPGCPREC 2-2019. Full opinion PDF: https://www.va.gov/OGC/docs/2019/VAOPGCPREC2-2019.pdf";
    expect(ogcFetchedBodyReason(synopsis)).not.toBeNull();
    expect(
      ogcFetchedBodyReason(
        `${synopsis}\n\n${"Held that the fee. ".repeat(20)}`,
      ),
    ).toBeNull();
    expect(
      ogcFetchedBodyReason(
        `${synopsis}\n\nOpinion content could not be retrieved.`,
      ),
    ).not.toBeNull();
  });
});

describe("the OGC shard", () => {
  const registry = readJson("public/dkb-index/registry.json");
  const inRegistry = registry.shards.some((s) => s.id === "ogc");
  const dir = join(ROOT, "public", "dkb-index", "ogc");

  it("exists on disk exactly when the registry lists it", () => {
    expect(existsSync(dir)).toBe(inRegistry);
    expect(registry.shard_count).toBe(registry.shards.length);
  });

  it("holds only entries that match an official title", () => {
    const files = existsSync(dir)
      ? readdirSync(dir).filter((f) => /^chunks.*\.jsonl$/.test(f))
      : [];
    const rows = files.flatMap((f) =>
      readFileSync(join(dir, f), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l)),
    );
    expect(unsupported(rows)).toEqual([]);
    for (const row of rows) {
      expect(row.source_url).toBe(official.get(ogcKey(row.citation)).url);
    }
  });
});

describe("the bundled knowledge files", () => {
  it("public/data/vet_rate_knowledge.json has no OGC entry that is not an official title", () => {
    const entries = readJson("public/data/vet_rate_knowledge.json").filter(
      (e) =>
        /ogc/i.test(String(e.metadata?.source ?? e.source_type ?? "")) ||
        /^ogc_/.test(String(e.id)),
    );
    const checked = entries.map((e) => ({
      id: e.id,
      citation: e.metadata?.citation ?? e.citation ?? e.title,
      text: e.content ?? e.full_text ?? "",
    }));
    expect(unsupported(checked)).toEqual([]);
  });

  it("public/data/diamond_knowledge.json has no OGC entry that is not an official title", () => {
    const dkb = readJson("public/data/diamond_knowledge.json");
    const entries = dkb.entries
      .filter((e) => e.metadata?.source === "OGC")
      .map((e) => ({
        id: e.id,
        citation: e.metadata.citation,
        text: e.output,
      }));
    expect(unsupported(entries)).toEqual([]);
  });

  it("src/services/vet_rate_knowledge.json has no OGC entry that is not an official title", () => {
    const entries = readJson("src/services/vet_rate_knowledge.json")
      .filter((e) => e.metadata?.source === "OGC")
      .map((e, i) => ({
        id: `entry ${i}`,
        citation: e.instruction,
        text: String(e.output).replace(/^\*\*[^*]*\*\*\s*\[\w+\]\s*/, ""),
      }));
    expect(unsupported(entries)).toEqual([]);
  });

  it.each([
    "public/data/vet_rate_knowledge.json",
    "public/data/diamond_knowledge.json",
    "src/services/vet_rate_knowledge.json",
  ])("%s holds no generated opinion text under any label", (rel) => {
    const text = readText(rel);
    expect(text).not.toMatch(/BINDING INTERPRETATION/i);
    expect(text).not.toMatch(/opinion (?:content )?could not be retrieved/i);
  });

  it("the browser copy and its search index list the same entries and the same count", () => {
    const dkb = readJson("public/data/diamond_knowledge.json");
    const index = readJson("public/data/dkb_search_index.json");
    expect(dkb.entries).toHaveLength(WEB_DATABASE_COUNT);
    expect(dkb.total_entries).toBe(WEB_DATABASE_COUNT);
    expect(index.entries.map((e) => e.id)).toEqual(
      dkb.entries.map((e) => e.id),
    );
  });
});

describe("the app's own text", () => {
  const SRC = join(ROOT, "src");
  const isAppSource = (path) =>
    /\.(?:js|jsx|json)$/.test(path) &&
    !/(?:^|\/)(?:__tests__|fixtures|generated)\//.test(path) &&
    !/\.test\.jsx?$/.test(path);

  function appSourceFiles(dir = SRC) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) return appSourceFiles(full);
      const path = relative(SRC, full).split(sep).join("/");
      return isAppSource(path) ? [{ path, full }] : [];
    });
  }

  it("names an opinion number only when VA's index has it", () => {
    const unknown = appSourceFiles().flatMap(({ path, full }) =>
      [...readFileSync(full, "utf8").matchAll(OGC_CITATION)]
        .map((m) => ogcKey(m[0]))
        .filter((key) => !official.has(key))
        .map((key) => `${path}: ${key}`),
    );
    expect(unknown).toEqual([]);
  });

  it("does not tell the veteran General Counsel sources are searched when no shard holds them", () => {
    const registry = readJson("public/dkb-index/registry.json");
    const status = readText("src/components/KnowledgeBaseStatus.jsx");
    if (!registry.shards.some((s) => s.id === "ogc")) {
      expect(status).not.toMatch(/General Counsel sources/);
    }
  });
});
