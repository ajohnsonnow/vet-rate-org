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
import {
  comparable,
  withoutLayoutLines,
} from "../../scripts/legal-ingestion/ogc-text.mjs";
import {
  findNegativeCrossReferences,
  maskNumbers,
  rowsForAllowList,
} from "../../scripts/legal-ingestion/ogc-checks.mjs";
import { holdsTable } from "../../scripts/legal-ingestion/ogc-tables.mjs";
import { dateField } from "../../scripts/dkb-sharding/build-ogc-shard.mjs";
import { DKB_OGC_NOTICE } from "../utils/aiSystemPrompts";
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
});

const SOURCE = "scripts/legal-ingestion/ogc-source";
const dir = join(ROOT, "public", "dkb-index", "ogc");
const lines = (text) =>
  text
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
const opinions = readJson(`${SOURCE}/opinions.json`);
const table = readJson("scripts/legal-ingestion/ogc-status-table.json");
const keepFile = readJson("scripts/legal-ingestion/ogc-keep-list.json");
const keep = new Set(keepFile.keep);
const texts = lines(readText(`${SOURCE}/text.jsonl`));
const rowByKey = new Map(opinions.rows.map((r) => [r.key, r]));
const statusByKey = new Map(table.rows.map((r) => [r.key, r]));
const runByKey = new Map(
  texts
    .filter((t) => t.kind === "opinion")
    .map((t) => [t.key, comparable(withoutLayoutLines(t.text))]),
);
const shardMeta = readJson("public/dkb-index/ogc/shard.json");
const chunks = readdirSync(dir)
  .filter((f) => /^chunks.*\.jsonl$/.test(f))
  .sort()
  .flatMap((f) => lines(readText(`public/dkb-index/ogc/${f}`)));
const keyOfChunk = (c) => /^ogc:(\d+-\d{4}):\d{3}$/.exec(c.dkb_id)?.[1];
const keysInShard = new Set(chunks.map(keyOfChunk));

describe("the rebuilt OGC shard is VA's own text", () => {
  it("is listed in the registry with the counts its own files have", () => {
    const registry = readJson("public/dkb-index/registry.json");
    const entry = registry.shards.find((s) => s.id === "ogc");
    expect(entry).toBeDefined();
    expect(entry.entry_count).toBe(chunks.length);
    expect(shardMeta.entry_count).toBe(chunks.length);
    expect(shardMeta.source_entry_count).toBe(chunks.length);
    expect(shardMeta.skipped).toEqual({ empty_content: 0, missing_url: 0 });
    expect(entry.authority_tier).toBe("policy");
    expect(registry.shard_count).toBe(registry.shards.length);
  });

  it("has one unique id per chunk, each on an opinion VA's index lists", () => {
    expect(new Set(chunks.map((c) => c.dkb_id)).size).toBe(chunks.length);
    for (const c of chunks) {
      expect(rowByKey.has(keyOfChunk(c))).toBe(true);
    }
  });

  it("holds every chunk's text as a run of VA's own document text (whitespace and hyphens aside)", () => {
    const notFound = chunks
      .filter((c) => !runByKey.get(keyOfChunk(c))?.includes(comparable(c.text)))
      .map((c) => c.dkb_id);
    expect(notFound).toEqual([]);
  });

  it("gives every chunk its opinion's citation, VA's title, its date and its own document", () => {
    for (const c of chunks) {
      const row = rowByKey.get(keyOfChunk(c));
      expect(c.citation).toBe(row.citation);
      expect(c.title).toBe(row.title);
      expect(c.source_url).toBe(row.url);
      expect(c.source_url).toBe(official.get(row.key).url);
      expect(c.authority_tier).toBe("policy");
    }
  });

  it("holds exactly the opinions on the allow list: all of them and nothing else", () => {
    expect([...keysInShard].sort()).toEqual([...keep].sort());
    expect(keep.size).toBe(keepFile.keep.length);
  });

  it("names on the allow list only opinions with readable text, none that VA withdrew, overruled or superseded, and says how the list was made", () => {
    for (const key of keep) {
      expect(rowByKey.get(key)?.treatment, key).toBe("full");
      expect(statusByKey.get(key)?.effect, key).not.toBe("excluded");
    }
    expect(keepFile.note).toContain(
      "Read against current law in December 2026 with AI help; opinions found outdated or doubtful were left out. Some may have been missed. No lawyer has reviewed the list.",
    );
    expect(Object.keys(keepFile).sort()).toEqual(["keep", "note"]);
  });

  it("leaves out by default an opinion nobody named: every other opinion on VA's index is not in the shard", () => {
    const out = opinions.rows.filter((r) => !keep.has(r.key));
    expect(out.length + keep.size).toBe(opinions.rows.length);
    for (const r of out) expect(keysInShard.has(r.key), r.key).toBe(false);
    const counts = { full: 0, title_only: 0, left_out: 0 };
    for (const r of opinions.rows) counts[r.treatment]++;
    expect(counts).toEqual(readJson(`${SOURCE}/report.json`).counts);
  });
});

describe("the rebuilt OGC shard keeps VA's layout and the dates it prints out of the text", () => {
  it("holds no letterhead, routing line or page marker in any chunk", () => {
    const hasLayout = (text) =>
      text.replace(/\s+/g, " ").includes("Department of Memorandum") ||
      text.toLowerCase().includes("<page") ||
      text.split("\n").some((l) => /^Page \d{1,3}\.?$/.test(l.trim()));
    const hasRouting = (text) =>
      text.split("\n").some((l) => /^(?:From|To) ?:/.test(l.trim()));
    expect(
      chunks.filter((c) => hasLayout(c.text)).map((c) => c.dkb_id),
    ).toEqual([]);
    const firstChunks = chunks.filter((c) => /:00[1-3]$/.test(c.dkb_id));
    expect(
      firstChunks.filter((c) => hasRouting(c.text)).map((c) => c.dkb_id),
    ).toEqual([]);
  });

  it("gives an opinion its printed date, or only its year when VA's document prints none of its own", () => {
    const yearOnly = opinions.rows
      .filter((r) => keep.has(r.key) && !r.date)
      .map((r) => r.key);
    expect(yearOnly).toEqual([]);
    for (const c of chunks) {
      const row = rowByKey.get(keyOfChunk(c));
      expect(c.opinion_date).toBe(dateField(row));
      if (!yearOnly.includes(row.key) && !row.reissued)
        expect(c.opinion_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe("the rebuilt OGC shard names the opinions VA reissued and keeps page headers and footers out", () => {
  it("says reissued on the date for an opinion whose own text says it replaces an older one, and quotes that text", () => {
    const reissued = opinions.rows.filter((r) => keep.has(r.key) && r.reissued);
    expect(reissued.length).toBeGreaterThanOrEqual(5);
    for (const row of reissued) {
      const text = runByKey.get(row.key);
      expect(text.includes(comparable(row.reissued.earlier)), row.key).toBe(
        true,
      );
      if (row.reissued.earlier_date)
        expect(
          text.includes(comparable(row.reissued.earlier_date)),
          row.key,
        ).toBe(true);
      const mine = chunks.filter((c) => keyOfChunk(c) === row.key);
      expect(mine.length, row.key).toBeGreaterThan(0);
      for (const c of mine)
        expect(c.opinion_date, c.dkb_id).toMatch(
          row.date
            ? /^reissued on \d{4}-\d{2}-\d{2} \(/
            : /^\d{4}, reissued \(/,
        );
    }
  });

  it("holds no running page header (a page number and the To lines again) and no form footer in the opinions that had them", () => {
    const header =
      /\b\d{1,2}\.\s+(?:Executive in Charge|Under Secretary for|Chairman, Board|Director, Compensation|Director, Education|Director, Loan)/;
    const footer = /\bVA ?FORM(?: 2105)?\b|\bMAR 1989\b|\bitA FORM\b/;
    // A scan read by a machine mixes the footer into its garbled lines; its
    // chunks carry the machine-read note instead.
    const readByMachine = (c) =>
      /read from a scanned page/.test(c.text_note ?? "");
    expect(
      chunks
        .filter((c) => footer.test(c.text) && !readByMachine(c))
        .map((c) => c.dkb_id),
    ).toEqual([]);
    for (const key of ["5-2014"]) {
      const mine = chunks.filter((c) => keyOfChunk(c) === key);
      expect(mine.length, key).toBeGreaterThan(0);
      expect(
        mine.filter((c) => header.test(c.text)).map((c) => c.dkb_id),
      ).toEqual([]);
    }
  });
});

const AMENDED_KEYS = ["1-1999", "5-2014"];

describe("the rebuilt OGC shard keeps VA's own status words and leaves out what VA withdrew", () => {
  it("holds no opinion VA withdrew, overruled or superseded", () => {
    const excluded = table.rows.filter((r) => r.effect === "excluded");
    expect(excluded.length).toBeGreaterThanOrEqual(16);
    for (const r of excluded) {
      expect(keysInShard.has(r.key)).toBe(false);
      expect(rowByKey.get(r.key).treatment).toBe("left_out");
    }
    for (const [key, row] of official) {
      if (row.excluded) expect(keysInShard.has(key)).toBe(false);
    }
    expect(keysInShard.has("6-1999")).toBe(false);
    expect(official.get("6-1999").excluded).toBe("withdrawn");
  });

  it("puts VA's status on every chunk of an opinion VA amended", () => {
    const amended = table.rows.filter((r) => r.effect !== "excluded");
    expect(amended.map((r) => r.key).sort()).toEqual([...AMENDED_KEYS].sort());
    for (const r of amended) {
      const mine = chunks.filter((c) => keyOfChunk(c) === r.key);
      expect(mine.length > 0, r.key).toBe(keep.has(r.key));
      for (const c of mine) {
        expect(c.status).toBe(r.status);
        expect(c.status_note).toContain(r.label);
        for (const q of r.quotes) expect(c.status_note).toContain(q.text);
      }
    }
    for (const c of chunks) {
      if (!statusByKey.has(keyOfChunk(c)))
        expect(c.status_note).toBeUndefined();
    }
  });

  it("backs every status with a quote found in VA's index note or document", () => {
    const textByFile = new Map(texts.map((t) => [t.file, comparable(t.text)]));
    for (const r of table.rows) {
      expect(r.quotes.length).toBeGreaterThan(0);
      for (const q of r.quotes) {
        if (q.in === "index") {
          const notes = rowByKey.get(q.row ?? r.key).index_notes;
          expect(notes.map((n) => n.replace(/\s+/g, " "))).toContain(
            q.text.replace(/\s+/g, " "),
          );
        } else {
          expect(textByFile.get(q.file)).toContain(comparable(q.text));
        }
      }
    }
    for (const row of opinions.rows.filter((r) => keep.has(r.key))) {
      for (const note of row.index_notes) {
        const covered = statusByKey
          .get(row.key)
          ?.quotes.some((q) => q.in === "index" && q.text === note);
        expect(covered, `${row.key}: ${note}`).toBe(true);
      }
    }
  });
});

describe("opinions a later opinion of VA's says no longer hold", () => {
  const review = readJson("scripts/legal-ingestion/ogc-crossref-review.json");
  const found = findNegativeCrossReferences(
    texts.filter((t) => t.kind === "opinion" && keep.has(t.key)),
    rowsForAllowList(opinions.rows, keepFile.keep),
  );
  const pairKey = (p) => `${p.doc}>${p.ref}`;

  it("has a ruling on every place a shown opinion cites an earlier one next to a word like rejected or overruled, and no ruling that no text calls for", () => {
    const wanted = [...new Set(found.map(pairKey))].sort();
    const ruled = review.pairs.map(pairKey).sort();
    expect(ruled).toEqual(wanted);
  });

  it("gives each opinion ruled to carry a status a row in the status table, and keeps each one ruled out of the shard", () => {
    for (const p of review.pairs) {
      expect(keep.has(p.doc), pairKey(p)).toBe(true);
      if (p.ruling === "status_table")
        expect(statusByKey.has(p.ref), pairKey(p)).toBe(true);
      if (p.ruling === "left_out_already")
        expect(keysInShard.has(p.ref), pairKey(p)).toBe(false);
    }
  });

  it("leaves out the opinions VA's later opinions say the court rejected or Congress meant to overturn", () => {
    for (const key of ["31-1990", "12-1989", "4-1993"]) {
      expect(statusByKey.get(key)?.effect, key).toBe("excluded");
      expect(keysInShard.has(key), key).toBe(false);
    }
  });

  it("words the status of those that rest on a later opinion as that opinion's words, with its number", () => {
    for (const key of ["12-1989", "4-1993"]) {
      const row = statusByKey.get(key);
      expect(row.label, key).toMatch(
        /^VA's General Counsel later wrote in VAOPGCPREC \d+-\d{4}/,
      );
      expect(
        row.quotes.every((q) => q.in === "document"),
        key,
      ).toBe(true);
    }
  });
});

describe("tables and passages the text extraction scrambled", () => {
  const tableFile = readJson(`${SOURCE}/tables.json`);
  const report = readJson(`${SOURCE}/report.json`);
  const repairs = readJson("scripts/legal-ingestion/ogc-hand-repairs.json");
  const words = (t) =>
    t
      .replace(/<Page \d+>/g, " ")
      .split(/\s+/)
      .filter(Boolean)
      .sort();

  it("found the tables of 15-1989, 37-1997 and 4-2006 from the word positions, and checked every PDF", () => {
    const keys = new Set(tableFile.regions.map((r) => r.key));
    expect([...keys].sort()).toEqual(["15-1989", "37-1997", "4-2006"]);
    expect(report.tables_unchecked).toEqual([]);
    const word = opinions.rows.filter(
      (r) => r.treatment === "full" && !r.file.endsWith(".pdf"),
    );
    expect(tableFile.not_checked_word_files.sort()).toEqual(
      word.map((r) => r.key).sort(),
    );
  });

  it("has no chunk that holds part of a table, and says so on the rest of those opinions", () => {
    const byKey = new Map();
    for (const r of tableFile.regions)
      byKey.set(r.key, [...(byKey.get(r.key) ?? []), r]);
    const holding = chunks.filter((c) =>
      holdsTable(c.text, byKey.get(keyOfChunk(c)), comparable),
    );
    expect(holding.map((c) => c.dkb_id)).toEqual([]);
    for (const key of byKey.keys()) {
      for (const c of chunks.filter((x) => keyOfChunk(x) === key))
        expect(c.text_note, c.dkb_id).toMatch(/A table in VA's document/);
    }
  });

  it("keeps the table pages of those opinions only as rows read in order or not at all", () => {
    const scrambled = [
      /Case 1 Case 2 Case 3 Case 4/,
      /Adjudicator Date of Action Issue Decision BVA 1989/,
      /Type of Grant Permitted Combinations 2101\(a\) 1\. up to/,
    ];
    for (const c of chunks)
      for (const re of scrambled)
        expect(re.test(c.text.replace(/\s+/g, " ")), c.dkb_id).toBe(false);
  });

  it("applies each hand repair once, moves only words, and leaves no page marker in any chunk", () => {
    expect(repairs.repairs.length).toBeGreaterThan(0);
    for (const r of repairs.repairs) {
      expect(r.reason.length).toBeGreaterThan(50);
      expect(words(r.to)).toEqual(words(r.from));
      const text = texts.find((t) => t.key === r.key).text;
      expect(text.includes(r.from), r.key).toBe(false);
      expect(text.includes(r.to), r.key).toBe(true);
      expect(report.hand_repairs.map((h) => h.key)).toContain(r.key);
    }
    expect(chunks.filter((c) => /<\s*page/i.test(c.text))).toEqual([]);
  });
});

describe("the rebuilt OGC shard carries no invented wording and no private numbers", () => {
  it("does not bring back the invented wording", () => {
    const old =
      /HELD \(BINDING INTERPRETATION\)|LEGAL WEIGHT:|PRACTICAL APPLICATION:|MUST follow this interpretation|could not be retrieved/;
    for (const c of chunks) {
      expect(old.test(JSON.stringify(c)), c.dkb_id).toBe(false);
    }
  });

  it("carries no Social Security or VA file number, whole or partial", () => {
    const hits = (text) => {
      const { masked, dropped } = maskNumbers(text);
      return masked + dropped;
    };
    expect(chunks.filter((c) => hits(c.text) > 0).map((c) => c.dkb_id)).toEqual(
      [],
    );
    const sourceLines = readText(
      "scripts/legal-ingestion/ogc-source/text.jsonl",
    )
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    expect(
      sourceLines.filter((r) => hits(r.text) > 0).map((r) => r.key),
    ).toEqual([]);
  });

  it("tells the assistant the years the opinions cover", () => {
    const years = opinions.rows
      .filter((r) => keep.has(r.key))
      .map((r) => r.year);
    expect(`${Math.min(...years)} to ${Math.max(...years)}`).toBe(
      "1989 to 2019",
    );
    expect(DKB_OGC_NOTICE).toContain("1989 to 2019");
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
