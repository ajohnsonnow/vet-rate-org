/**
 * The shard builder's own refusal: it stops on a placeholder, an invented
 * holding, an opinion VA withdrew and text VA's document does not contain, and
 * it passes real opinion text that happens to use the old words in lower case.
 * The old converters that could write invented entries back into public/data
 * refuse General Counsel entries too.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildEntries,
  dateField,
  loadSource,
  refuseUnsourced,
} from "../../scripts/dkb-sharding/build-ogc-shard.mjs";
import {
  loadOgcOfficialTitles,
  ogcUnsupportedReason,
} from "../../scripts/legal-ingestion/ogc-citation.mjs";

const source = loadSource();
const entries = buildEntries(source);
const first = (key) => entries.find((e) => e.dkb_id.startsWith(`ogc:${key}:`));
const copy = (entry, changes) => ({ ...entry, ...changes });

describe("buildEntries on the checked-in source data", () => {
  it("passes its own refusal and covers exactly the opinions on the allow list", () => {
    expect(() => refuseUnsourced(entries, source)).not.toThrow();
    const keys = new Set(
      entries.map((e) => /^ogc:(.+):\d{3}$/.exec(e.dkb_id)[1]),
    );
    expect([...keys].sort()).toEqual([...source.keep].sort());
  });

  it("stops on an allow list that names an opinion twice, one VA's index does not have, one without readable text or one VA withdrew", () => {
    const bad = {
      twice: [...source.keep, source.keep[0]],
      "not on VA's index": [...source.keep, "27-2003"],
      "without readable text": [...source.keep, "27-1992"],
      "VA withdrew": [...source.keep, "66-1990"],
    };
    for (const [why, keep] of Object.entries(bad)) {
      expect(() => buildEntries({ ...source, keep }), why).toThrow(
        /allow list names/,
      );
    }
  });
});

describe("buildEntries on text with layout in it", () => {
  const withText = (text) => ({
    ...source,
    texts: source.texts.map((t) =>
      t.key === "2-2003" && t.kind === "opinion" ? { ...t, text } : t,
    ),
  });
  const own = (built) =>
    built.filter((e) => e.dkb_id.startsWith("ogc:2-2003:"));
  const paragraph = (n) => `Paragraph ${n}. `.repeat(120).trim();
  const body = [1, 2, 3].map(paragraph).join("\n\n");

  it("leaves letterhead and page markers out of the chunks", () => {
    const text = `Department of     Memorandum\nVeterans Affairs\n\n${body}\n\n<Page 2>\n\n${paragraph(4)}`;
    const built = own(buildEntries(withText(text)));
    expect(built.length).toBeGreaterThan(0);
    expect(built.map((e) => e.content).join(" ")).not.toMatch(
      /Memorandum|<Page/,
    );
  });

  it("leaves out a chunk where a page marker shares its line with text, and keeps the others in place", () => {
    const text = `${body}\n\n<Page 3>   do implementing regulations and\nand more words ${paragraph(5)}\n\n${paragraph(6)}`;
    const all = buildEntries(withText(text));
    const built = own(all);
    expect(built.some((e) => /<\s*page/i.test(e.content))).toBe(false);
    expect(built.length).toBeGreaterThan(0);
    expect(new Set(built.map((e) => e.dkb_id)).size).toBe(built.length);
  });

  it("says on every other chunk of the opinion that a passage is not shown, and on no other opinion's", () => {
    const text = `${body}\n\n<Page 3>   do implementing regulations and\nand more words ${paragraph(5)}\n\n${paragraph(6)}`;
    const all = buildEntries(withText(text));
    const mine = own(all);
    expect(mine.length).toBeGreaterThan(0);
    for (const e of mine)
      expect(e.extra.text_note).toMatch(
        /A passage of VA's document is not shown/,
      );
    const others = all.filter((e) => !e.dkb_id.startsWith("ogc:2-2003:"));
    const noted = others.filter((e) =>
      /A passage of VA's document/.test(e.extra.text_note ?? ""),
    );
    expect(noted).toEqual([]);
  });

  it("refuses a chunk of that opinion whose note that a passage is not shown was dropped", () => {
    const text = `${body}\n\n<Page 3>   do implementing regulations and\nand more words ${paragraph(5)}\n\n${paragraph(6)}`;
    const changed = withText(text);
    const mine = own(buildEntries(changed));
    const dropped = copy(mine[0], {
      extra: { ...mine[0].extra, text_note: undefined },
    });
    expect(() => refuseUnsourced([dropped, ...mine.slice(1)], changed)).toThrow(
      /note that a passage is not shown is gone/,
    );
  });
});

describe("the date line of a reissued opinion", () => {
  const reissued = {
    year: 1990,
    date: "1990-07-17",
    reissued: {
      earlier: "General Counsel Opinion 1-82",
      earlier_date: "November 23, 1981",
    },
  };

  it("says reissued on the date and gives VA's words for the opinion it replaces", () => {
    expect(dateField(reissued)).toBe(
      "reissued on 1990-07-17 (VA's document says it was previously issued as General Counsel Opinion 1-82, dated November 23, 1981)",
    );
  });

  it("names no date the document does not show", () => {
    expect(
      dateField({
        ...reissued,
        date: null,
        reissued: {
          earlier: "Administrator's Decision 974",
          earlier_date: null,
        },
      }),
    ).toBe(
      "1990, reissued (VA's document says it was previously issued as Administrator's Decision 974)",
    );
  });

  it("leaves the date of any other opinion as it was", () => {
    expect(dateField({ year: 2003, date: "2003-05-22", reissued: null })).toBe(
      "2003-05-22",
    );
    expect(dateField({ year: 2003, date: null, reissued: null })).toBe("2003");
  });

  it("is on every chunk of the reissued opinions in the shard and on no other", () => {
    const reissuedKeys = new Set(
      source.opinions.rows.filter((r) => r.reissued).map((r) => r.key),
    );
    expect(reissuedKeys.size).toBeGreaterThan(90);
    for (const e of entries) {
      const key = /^ogc:(.+):\d{3}$/.exec(e.dkb_id)[1];
      expect(
        /^(?:reissued on |\d{4}, reissued)/.test(e.extra.opinion_date),
        e.dkb_id,
      ).toBe(reissuedKeys.has(key));
    }
  });
});

describe("refuseUnsourced", () => {
  const real = first("2-2003");

  it("refuses a placeholder written in place of an opinion", () => {
    const bad = copy(real, {
      content:
        "Citation: VAOPGCPREC 2-2003\nOpinion content could not be retrieved. See URL for full text.",
    });
    expect(() => refuseUnsourced([bad], source)).toThrow(
      /placeholder or invented holding/,
    );
  });

  it("refuses an invented holding in the old template", () => {
    const bad = copy(real, {
      content:
        "SUBJECT: Tinnitus\n\nHELD (BINDING INTERPRETATION):\nSeparate ratings may be assigned for each ear.\n\nLEGAL WEIGHT: VA MUST follow this interpretation.",
    });
    expect(() => refuseUnsourced([bad], source)).toThrow(
      /placeholder or invented holding/,
    );
  });

  it("refuses text the opinion's own document does not contain", () => {
    const bad = copy(real, {
      content: `${real.content} VA also holds that tinnitus is rated per ear.`,
    });
    expect(() => refuseUnsourced([bad], source)).toThrow(
      /not found in VA's document/,
    );
  });

  it("refuses an opinion nobody named on the allow list, even with its genuine text", () => {
    const row = source.opinions.rows.find(
      (r) => r.treatment === "full" && !source.keep.includes(r.key),
    );
    const bad = {
      dkb_id: `ogc:${row.key}:001`,
      citation: row.citation,
      url: row.url,
      content: source.texts.find((t) => t.key === row.key).text.slice(0, 400),
    };
    expect(() => refuseUnsourced([bad], source)).toThrow(
      /not on the allow list/,
    );
  });

  it("refuses an opinion VA withdrew, even with its genuine text and a name on the allow list (6-1999)", () => {
    const text = source.texts.find((t) => t.key === "6-1999").text;
    const row = source.opinions.rows.find((r) => r.key === "6-1999");
    const bad = {
      dkb_id: "ogc:6-1999:001",
      citation: row.citation,
      url: row.url,
      content: text.slice(0, 400),
    };
    expect(row.treatment).toBe("left_out");
    const named = { ...source, keep: [...source.keep, "6-1999"] };
    expect(() => refuseUnsourced([bad], named)).toThrow(
      /withdrew, overruled or superseded/,
    );
  });

  it("refuses an opinion VA overruled and one it superseded", () => {
    for (const key of ["66-1990", "12-2001"]) {
      const row = source.opinions.rows.find((r) => r.key === key);
      const bad = {
        dkb_id: `ogc:${key}:001`,
        citation: row.citation,
        url: row.url,
        content: row.title,
      };
      const named = { ...source, keep: [...source.keep, key] };
      expect(() => refuseUnsourced([bad], named), key).toThrow(
        /withdrew, overruled or superseded/,
      );
    }
  });
});

describe("refuseUnsourced: status, links and numbers", () => {
  const real = first("2-2003");

  it("refuses a chunk of an opinion VA changed in part when it lacks VA's status", () => {
    const partial = first("5-2014");
    expect(partial.extra.status_note).toBeTruthy();
    const bad = copy(partial, {
      extra: { opinion_date: partial.extra.opinion_date },
    });
    expect(() => refuseUnsourced([bad], source)).toThrow(/status/);
  });

  it("refuses a chunk whose link is not its own opinion's document", () => {
    const bad = copy(real, { url: first("20-1990").url });
    expect(() => refuseUnsourced([bad], source)).toThrow(/citation or link/);
  });

  it("refuses an opinion number VA's index does not have", () => {
    const bad = copy(real, { dkb_id: "ogc:27-2003:001" });
    expect(() => refuseUnsourced([bad], source)).toThrow(
      /not an opinion on VA's index/,
    );
  });

  it("refuses a changed title, a changed date and an empty text", () => {
    const cases = [
      [{ title: `${real.title} (revised)` }, /title/],
      [{ extra: { ...real.extra, opinion_date: "1999-01-01" } }, /date/],
      [{ extra: { ...real.extra, opinion_date: undefined } }, /date/],
      [{ content: "  \n " }, /empty text/],
    ];
    for (const [changes, why] of cases) {
      expect(() => refuseUnsourced([copy(real, changes)], source)).toThrow(why);
    }
  });

  it("refuses a made-up status note, and a changed one", () => {
    const made = copy(real, {
      extra: { ...real.extra, status: "x", status_note: "Overruled by VA." },
    });
    expect(() => refuseUnsourced([made], source)).toThrow(
      /status VA's words do not give/,
    );
    const partial = first("5-2014");
    const changed = copy(partial, {
      extra: { ...partial.extra, status_note: "Still fully valid." },
    });
    expect(() => refuseUnsourced([changed], source)).toThrow(
      /missing or changed/,
    );
  });
});

describe("refuseUnsourced: notes, vector text, repeats and fragments", () => {
  const real = first("2-2003");

  it("refuses a changed status code, a note on the text that is not ours and a changed vector text", () => {
    const partial = first("5-2014");
    const cases = [
      [
        partial,
        { extra: { ...partial.extra, status: "valid" } },
        /status code/,
      ],
      [
        real,
        { extra: { ...real.extra, text_note: "VA confirms this text." } },
        /note on the text/,
      ],
      [
        real,
        { embed_input: `${real.embed_input} extra words` },
        /vector is made from/,
      ],
    ];
    for (const [entry, changes, why] of cases) {
      expect(() => refuseUnsourced([copy(entry, changes)], source)).toThrow(
        why,
      );
    }
  });

  it("refuses a second chunk with the same id and a fragment of a few words", () => {
    expect(() => refuseUnsourced([real, real], source)).toThrow(/second chunk/);
    const word = real.content.split(/\s+/)[3];
    const fragment = copy(real, {
      content: word,
      embed_input: `${real.citation} - ${real.title}\n${word}`,
    });
    expect(() => refuseUnsourced([fragment], source)).toThrow(/fragment/);
  });

  it("lets real text through that says 'binding interpretation' in lower case", () => {
    const real2090 = entries.filter(
      (e) =>
        e.dkb_id.startsWith("ogc:20-1990:") &&
        /binding interpretation/.test(e.content),
    );
    expect(real2090.length).toBeGreaterThan(0);
    expect(() => refuseUnsourced(real2090, source)).not.toThrow();
  });
});

describe("the list of official titles reads VA's withdrawn mark", () => {
  const official = loadOgcOfficialTitles();

  it("refuses a title-only entry for an opinion VA withdrew", () => {
    const row = official.get("6-1999");
    expect(
      ogcUnsupportedReason(
        { citation: "VAOPGCPREC 6-1999", text: row.title },
        official,
      ),
    ).toMatch(/marked withdrawn/);
    expect(
      ogcUnsupportedReason(
        { citation: "VAOPGCPREC 2-2003", text: official.get("2-2003").title },
        official,
      ),
    ).toBeNull();
  });
});

describe("the old converters", () => {
  const read = (rel) => readFileSync(join(process.cwd(), rel), "utf8");

  it("ogc_converter_integrator.py stops before writing and points at the new builder", () => {
    const py = read(
      "llm-compiler/scrapers/real_sources/ogc_converter_integrator.py",
    );
    expect(py).toContain("def main():\n    sys.exit(REFUSAL)\n");
    expect(py).toContain("    raise SystemExit(REFUSAL)\n");
    expect(py).toContain("scripts/dkb-sharding/build-ogc-shard.mjs");
  });

  it("diamond_merger.py no longer loads the old OGC file and drops General Counsel entries before it writes", () => {
    const py = read("llm-compiler/scrapers/real_sources/diamond_merger.py");
    expect(py).not.toContain("ogc_comprehensive.json");
    expect(py).not.toContain("def transform_ogc_entry");
    expect(py).toContain(
      "    ogc_entries = [e for e in all_entries if is_ogc_entry(e)]\n    if ogc_entries:\n        all_entries = [e for e in all_entries if not is_ogc_entry(e)]",
    );
    expect(py.indexOf("is_ogc_entry(e)]")).toBeLessThan(
      py.indexOf("save_json(all_entries, current_kb_path)"),
    );
    expect(py).toContain("scripts/dkb-sharding/build-ogc-shard.mjs");
  });

  it("separate_knowledge_bases.py leaves OGC entries out of both files and says why", () => {
    const py = read("scripts/separate_knowledge_bases.py");
    expect(py).toContain(
      "REFUSED_SOURCES = {\n    'OGC_PRECEDENT_OPINION',\n}",
    );
    expect(py).toContain(
      "if source in REFUSED_SOURCES or 'OGC' in source.upper():",
    );
    expect(py.split("OFFICIAL_SOURCES = {")[1].split("}")[0]).not.toContain(
      "OGC",
    );
    expect(py).toContain("scripts/dkb-sharding/build-ogc-shard.mjs");
  });
});
