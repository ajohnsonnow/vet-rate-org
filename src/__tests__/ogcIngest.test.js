/**
 * The tooling that turns VA's downloaded opinions into the checked-in source
 * data: index-page parsing, paragraph and chunk cleanup, the check of a
 * document's own citation against the index, privacy masks and the status
 * table check. Fixtures are small, invented stand-ins for VA's layout.
 */
import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  checkOwnCitation,
  garbleScores,
  isReadable,
  maskNumbers,
  opinionDate,
  reissuedFrom,
  scanNames,
  verifyStatusTable,
} from "../../scripts/legal-ingestion/ogc-checks.mjs";
import {
  documentLinks,
  parseIndexPage,
} from "../../scripts/legal-ingestion/ogc-index-pages.mjs";
import {
  TITLES_PATH,
  applyRepairs,
  documentFileName,
  normalizeExtracted,
  writeSource,
} from "../../scripts/legal-ingestion/ogc-ingest.mjs";
import {
  holdsTable,
  tablesOfXml,
} from "../../scripts/legal-ingestion/ogc-tables.mjs";
import {
  chunkParagraphs,
  collapse,
  comparable,
  hyphenVocabulary,
  toParagraphs,
  withoutLayoutLines,
} from "../../scripts/legal-ingestion/ogc-text.mjs";

const SHORT_TAIL = 200;

const PAGE = `<h2 class="page-title">1993 Precedent Opinions</h2>
<p align="left"><a href="/OGC/docs/1993/PRC01-93.pdf" title="x">PREC 1-93 First Title</a>&nbsp;<span>SUPERSEDED IN PART BY <a href="/OGC/docs/2010/Prec2_2010.pdf">PREC 2-2010</a></span> Citation: VAOPGCPREC 1-93</p>
<p align="left"><a href="/ogc/docs/1993/PRC02-93.pdf"><strong>PREC 2-93&nbsp;&nbsp;Second Title</strong></a> Citation: VAOPGCPREC 2-93</p>
<p align="left">PREC 3-93 Third Title With No Link</p>
BACK TO PRECEDENT OPINIONS`;

describe("parsing a VA index page", () => {
  const { rows, unplaced } = parseIndexPage(PAGE, 1993);

  it("finds every row with its number, year, official title and own link", () => {
    expect(unplaced).toEqual([]);
    expect(rows.map((r) => [r.number, r.year, r.title])).toEqual([
      [1, 1993, "First Title"],
      [2, 1993, "Second Title"],
      [3, 1993, "Third Title With No Link"],
    ]);
    expect(rows[0].url).toBe("https://www.va.gov/OGC/docs/1993/PRC01-93.pdf");
    expect(rows[2].url).toBeNull();
  });

  it("keeps VA's note on the row and the notice it links to", () => {
    expect(rows[0].notes).toEqual(["SUPERSEDED IN PART BY PREC 2-2010"]);
    expect(rows[0].note_links).toEqual([
      "https://www.va.gov/OGC/docs/2010/Prec2_2010.pdf",
    ]);
    expect(rows[1].notes).toEqual([]);
  });

  it("leaves no markup in a title, not even from a tag that is never closed", () => {
    const page =
      '<h2 class="page-title">1993</h2><p>PREC 3-93 Third <b>Title</b> <script src=x';
    const titles = parseIndexPage(page, 1993).rows.map((r) => r.title);
    expect(titles).toEqual(["Third Title"]);
  });

  it("lists every document link on the page so none can be left without a row", () => {
    expect(documentLinks(PAGE).map((l) => l.href)).toHaveLength(3);
  });
});

describe("downloaded file names", () => {
  it("are the address path after /docs/ with other separators replaced", () => {
    expect(
      documentFileName("https://www.va.gov/ogc/docs/1993/PRC02-93.pdf"),
    ).toBe("1993_PRC02-93.pdf");
    expect(() => documentFileName("https://example.org/a.pdf")).toThrow();
  });

  it("are cleaned of form feeds, non-breaking spaces and trailing blanks", () => {
    expect(normalizeExtracted("a \u00a0b \t\n\f\n\n\n\nc\u0000")).toBe(
      "a  b\n\nc",
    );
  });
});

describe("a document's own citation against VA's index", () => {
  const row = { number: 7, year: 1995, title: "Some Title", index_date: "" };

  it("accepts the row's own citation", () => {
    expect(
      checkOwnCitation("VAOPGCPREC 7-95\n\nSubj: x\nDate: May 5, 1995", row)
        .status,
    ).toBe("verified");
  });

  it("refuses a document that names another opinion", () => {
    const check = checkOwnCitation("VAOPGCPREC 11-92 Date: May 5, 1992", row);
    expect(check.status).toBe("mismatch");
    expect(check.printed).toEqual(["11-1992"]);
  });

  it("accepts a year split off by layout only when the date line agrees", () => {
    expect(
      checkOwnCitation("VAOPGCPREC 7-\n Date: March 3, 1995", row).status,
    ).toBe("verified");
    expect(
      checkOwnCitation("VAOPGCPREC 7-\n Date: March 3, 1996", row).status,
    ).toBe("mismatch");
  });

  it("verifies by subject line only when it equals VA's title and the year agrees", () => {
    const text = "Subj: Some Title To: Under Secretary Date: June 1, 1995";
    expect(checkOwnCitation(text, row).status).toBe("verified");
    expect(checkOwnCitation(text.replace("Some", "Other"), row).status).toBe(
      "none",
    );
  });
});

describe("the date of an opinion", () => {
  it("is read from the document's own Date line, else VA's index, never guessed", () => {
    const row = { index_date: "" };
    expect(opinionDate("Subj: x Date: May 5, 1995 To: y", row)).toEqual({
      date: "1995-05-05",
      from: "document",
    });
    expect(opinionDate("no date here", { index_date: "3/4/1996" })).toEqual({
      date: "1996-03-04",
      from: "index page",
    });
    expect(opinionDate("no date here", row)).toEqual({
      date: null,
      from: null,
    });
  });
});

describe("an older opinion VA reissued as a precedent opinion", () => {
  const doc = (when) =>
    `Subject: Income (This opinion, previously issued as General Counsel\nOpinion 1-82, dated ${when}, is reissued as a Precedent Opinion pursuant to 38 C.F.R. 2.6.`;

  it("is recognised from VA's own words, with the earlier opinion and its date", () => {
    expect(reissuedFrom(doc("November 23, 1981"))).toEqual({
      earlier: "General Counsel Opinion 1-82",
      earlier_date: "November 23, 1981",
    });
  });

  it("keeps a damaged earlier date out rather than repairing it", () => {
    expect(reissuedFrom(doc("February 3, 961")).earlier_date).toBeNull();
    expect(reissuedFrom(doc("May 10,, 1976")).earlier_date).toBeNull();
  });

  it("is not claimed for an opinion that only mentions another one that was reissued", () => {
    expect(
      reissuedFrom(
        "Op.G.C. 12-86 (1-26-88), which has not been reissued as a General Counsel precedent opinion, addressed the issue.",
      ),
    ).toBeNull();
    expect(
      reissuedFrom("In Op.G.C. 4-88, reissued as O.G.C.Prec. 69-90, we held"),
    ).toBeNull();
  });
});

describe("dates a scan or the layout garbled", () => {
  const row = { year: 1994, index_date: "" };

  it("reads a scanned 'l' for the digit 1 and one wrong character in a month name", () => {
    expect(
      opinionDate("Date: April 25, l994  O.G.C. Precedent 10-94", row),
    ).toEqual({ date: "1994-04-25", from: "document" });
    expect(
      opinionDate("DATE: M:irch 11, 1994  O.G.C. Precedent 49-94", row).date,
    ).toBe("1994-03-11");
  });

  it("reads a date that starts the first line before the citation and one split around a Date label", () => {
    expect(
      opinionDate("September 26, 1994     VAOPGCPREC 8-94\nSubj: x", row).date,
    ).toBe("1994-09-26");
    expect(
      opinionDate("3,  1994\nDate: July\nVAOPGCPREC 24-94", row).date,
    ).toBe("1994-07-03");
  });

  it("does not take the date of an older opinion that a reissue only names, or a different year", () => {
    const reissue =
      "Subject: x\n(This opinion, previously issued as Opinion 2-77, dated\nSeptember 17, 1976, is reissued as a Precedent Opinion)";
    expect(opinionDate(reissue, row)).toEqual({ date: null, from: null });
    expect(
      opinionDate("Date: April 25, l995  O.G.C. Precedent 10-94", row).date,
    ).toBeNull();
  });
});

describe("a run with its own --out leaves the checked-in titles list alone", () => {
  it("writes the titles list beside the other files of that run", () => {
    const dir = mkdtempSync(join(tmpdir(), "ogc-out-"));
    const before = readFileSync(TITLES_PATH, "utf8");
    try {
      writeSource(
        {
          rows: [
            {
              number: 1,
              year: 1999,
              key: "1-1999",
              title: "A title",
              url: "https://example.test/1.pdf",
            },
          ],
          texts: [],
          report: {},
          status: new Map(),
        },
        dir,
        "2026-01-01",
      );
      expect(existsSync(join(dir, "ogc-official-titles.json"))).toBe(true);
      expect(readFileSync(TITLES_PATH, "utf8")).toBe(before);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("privacy masks", () => {
  const zeros = (...groups) => groups.map((n) => "0".repeat(n));

  it("mask Social Security numbers and VA file numbers and count them", () => {
    const { text, masked } = maskNumbers(
      "SSN 123-45-6789; file number C 12345678; the veteran (C-12345678).",
    );
    expect(text).not.toMatch(/\d{3}-\d{2}-\d{4}|\d{8}/);
    expect(masked).toBe(3);
  });

  it("mask numbers written with spaces, dashes or dots, and partial ones", () => {
    const [a, b, c] = zeros(3, 2, 4);
    const forms = [
      `${a} ${b} ${c}`,
      `${a}.${b}.${c}`,
      `${a}-${b}-${c}`,
      `XC ${zeros(2)[0]} ${zeros(3)[0]} ${zeros(3)[0]}`,
      `C-${zeros(2)[0]}-${zeros(3)[0]}`,
      `XC.${zeros(2)[0]}.${zeros(3)[0]}`,
      `C ${zeros(2)[0]} ${zeros(3)[0]}`,
      `file number: ${zeros(2)[0]} ${zeros(3)[0]}`,
    ];
    for (const form of forms) {
      const { text, masked } = maskNumbers(`Before ${form} after.`);
      expect(masked, "one number in a form").toBe(1);
      expect(text).toMatch(/^Before \[[A-Za-z ]+ removed\] after\.$/);
      expect(text).not.toMatch(/\d{2,}/);
    }
  });

  it("leave citations and ordinary numbers alone", () => {
    const sentence =
      "Pub. L. 94-502, 38 U.S.C. 5110(g), 38 C.F.R. 3.114, 10 Vet. App. 111, 4,500 dollars, 1 Vet. App. 308.";
    expect(maskNumbers(sentence)).toEqual({
      text: sentence,
      masked: 0,
      dropped: 0,
    });
  });

  it("drop a claimant line (name remnants, an initial and the start of a number) whole", () => {
    const line = `Surnam~, GIVEN, A., XC ${zeros(2)[0]} ${zeros(3)[0]} garble`;
    const { text, dropped } = maskNumbers(`First line.\n${line}\nLast line.`);
    expect(dropped).toBe(1);
    expect(text).toBe("First line.\nLast line.");
  });

  it("list names beside a title or a role as counts, never as the names", () => {
    const found = scanNames(
      "Mr. Quillon wrote. The claimant named Pat Quillon appealed.",
    );
    expect(found.honorific).toBe(1);
    expect(found.role).toBe(1);
    expect(JSON.stringify(found)).not.toContain("Quillon");
    expect(scanNames("The Board and the Secretary agreed.")).toMatchObject({
      honorific: 0,
      role: 0,
    });
  });
});

describe("measuring a garbled text layer", () => {
  const clean = "The Secretary may pay benefits to a surviving spouse. ".repeat(
    30,
  );
  const noisy = "Tbe Seoretary mav pa1d benef!ts to a surv1ving sp0use. "
    .repeat(30)
    .replace(/!/g, "|");

  it("scores noise higher than clean text and keeps unreadable text out", () => {
    const [a, b] = garbleScores([
      { key: "1-2000", text: clean },
      { key: "2-2000", text: `${clean}${noisy}${noisy}` },
    ]);
    expect(b.weird).toBeGreaterThan(a.weird);
    expect(isReadable(a)).toBe(true);
    expect(isReadable({ weird: 0.05, singleton: 0 })).toBe(false);
    expect(isReadable({ weird: 0, singleton: 0.2 })).toBe(false);
  });
});

describe("paragraphs and chunks change only whitespace and line-end hyphens", () => {
  const raw = [
    "QUESTION PRESENTED:",
    "",
    "Whether a veteran who served off the coast of Vietnam is entitled to the pre-",
    "sumption of service connection under the statute.",
    "",
    "HELD:",
    "",
    "The answer is yes. The statute applies to every such veteran.",
  ].join("\n");

  it("joins a line-end hyphenation and splits on paragraphs", () => {
    const vocabulary = hyphenVocabulary([raw, "presumption presumption"]);
    const paragraphs = toParagraphs(raw, vocabulary);
    expect(paragraphs.join(" ")).toContain("presumption of service");
    expect(paragraphs.length).toBeGreaterThan(1);
  });

  it("keeps a chunk a run of its source once whitespace and hyphens are ignored", () => {
    const document = Array.from({ length: 8 }, () => raw).join("\n\n");
    const vocabulary = hyphenVocabulary([document]);
    const chunks = chunkParagraphs(toParagraphs(document, vocabulary), {
      target: 80,
      max: 160,
    });
    const source = comparable(document);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(source).toContain(comparable(chunk));
      expect(chunk.length).toBeLessThanOrEqual(160 + SHORT_TAIL);
    }
    expect(collapse(" a \n b ")).toBe("a b");
  });

  it("joins a signature-sized last chunk to the chunk before it", () => {
    const body = "A sentence of opinion text that fills a chunk. ".repeat(25);
    const chunks = chunkParagraphs([body.trim(), "Name of Official"], {
      target: 1000,
      max: 1300,
    });
    expect(chunks).toHaveLength(1);
    expect(chunks[0].endsWith("Name of Official")).toBe(true);
  });

  it("splits a paragraph longer than the limit at sentence ends", () => {
    const long = Array.from({ length: 40 }, (_, i) => `Sentence ${i} here.`);
    const chunks = chunkParagraphs([long.join(" ")], { target: 200, max: 300 });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length <= 300 + SHORT_TAIL)).toBe(true);
    expect(comparable(chunks.join(" "))).toBe(comparable(long.join(" ")));
  });
});

describe("layout lines are not VA's words and are left out of the chunks", () => {
  const document = [
    "Department of                Memorandum",
    "Veterans Affairs",
    "",
    "Date: May 2, 1994             O.G.C. Precedent 11-94",
    "From: General Counsel (022)",
    "Subj: Authority to Deny Claimant's Request",
    "To: Under Secretary for Benefits (20)",
    "QUESTION PRESENTED:",
    "May the Secretary pay a claim the Department of",
    "Veterans Affairs denied?",
    "<Page 2>",
    "Under Secretary for Benefits (20)",
    "The answer is yes, and the claim may be paid.",
    "Page 3.",
    "The Department of",
    "Veterans Affairs may rely on this opinion.",
  ].join("\n");

  it("drops the letterhead, the routing lines and the page markers, and nothing else", () => {
    const kept = withoutLayoutLines(document)
      .split("\n")
      .filter((l) => l.trim());
    expect(kept).toEqual([
      "Date: May 2, 1994             O.G.C. Precedent 11-94",
      "Subj: Authority to Deny Claimant's Request",
      "QUESTION PRESENTED:",
      "May the Secretary pay a claim the Department of",
      "Veterans Affairs denied?",
      "The answer is yes, and the claim may be paid.",
      "The Department of",
      "Veterans Affairs may rely on this opinion.",
    ]);
  });

  it("keeps the body's own 'Veterans Affairs' lines and the wrapped text of a sentence across a page break", () => {
    const paragraphs = toParagraphs(document, hyphenVocabulary([document]));
    const text = paragraphs.join(" ");
    expect(text).toContain("Department of Veterans Affairs denied?");
    expect(text).toContain("The Department of Veterans Affairs may rely");
    expect(text).not.toMatch(/Memorandum|<Page|Page 3|From:|To:/);
  });

  it("keeps a chunk a run of the source with only the layout lines removed", () => {
    const source = comparable(withoutLayoutLines(document));
    for (const chunk of chunkParagraphs(
      toParagraphs(document, hyphenVocabulary([document])),
    )) {
      expect(source).toContain(comparable(chunk));
    }
  });
});

describe("a running page header and the form footer are left out of the chunks", () => {
  it("drops the page number and the repeated To lines that head each later page", () => {
    const memo = [
      "Date: May 2, 1994",
      "To: Under Secretary for Benefits (20)",
      "",
      "Chairman, Board of Veterans' Appeals (01)",
      "",
      "QUESTION PRESENTED:",
      "May the Secretary pay a claim?",
      "",
      "2.",
      "",
      "Under Secretary for Benefits (20)",
      "Chairman, Board of Veterans' Appeals (0 1)",
      "",
      "2. The answer is yes.",
      "",
      "3.",
      "Under Secretary for Benefits (20) .",
      "Chairman, Board of Veterans' Appeals (01)",
      "A numbered paragraph:",
      "3.",
      "stays when no recipient follows it.",
    ].join("\n");
    const kept = withoutLayoutLines(memo)
      .split("\n")
      .filter((l) => l.trim());
    expect(kept).toEqual([
      "Date: May 2, 1994",
      "QUESTION PRESENTED:",
      "May the Secretary pay a claim?",
      "2. The answer is yes.",
      "A numbered paragraph:",
      "3.",
      "stays when no recipient follows it.",
    ]);
  });

  it("takes a To line whose colon the extraction lost for a routing line, and no sentence that starts with To", () => {
    const memo = [
      "Date, January 24, 2012",
      "From: General Counsel (021)",
      "Subj: Request for Opinion",
      " To Director, Loan Guaranty Service (26)",
      "Question Presented:",
      "To qualify for the grant, a veteran must apply (see 38 C.F.R. 3.1).",
      "2.",
      "Director, Loan Guaranty Service (26) b. to the contractor",
    ].join("\n");
    expect(withoutLayoutLines(memo).split("\n")).toEqual([
      "Date, January 24, 2012",
      "Subj: Request for Opinion",
      "Question Presented:",
      "To qualify for the grant, a veteran must apply (see 38 C.F.R. 3.1).",
      "b. to the contractor",
    ]);
  });
});

describe("a recipient joined to body text and the form footer are cut from the page", () => {
  it("cuts a recipient the extraction joined to the first words of a page, and drops the form's footer lines", () => {
    const memo = [
      "Date: May 2, 1994",
      "To: Under Secretary for Benefits (20)",
      "",
      "QUESTION PRESENTED:",
      "May the Secretary pay a claim that the plain",
      "VAFORM 2105",
      "MAR 1989",
      "2.",
      "Under Secretary for Benefits (20) language of the statute",
      "VA FORM 2105 (Microsoft Word - VA2105.dot)",
      "is clear?",
      "3.",
      "Under Secretary for Benefits (20) . The next words",
      "Mar 1989 and VA Form 21-534 stay in running text.",
    ].join("\n");
    expect(
      withoutLayoutLines(memo)
        .split("\n")
        .filter((l) => l.trim()),
    ).toEqual([
      "Date: May 2, 1994",
      "QUESTION PRESENTED:",
      "May the Secretary pay a claim that the plain",
      "language of the statute",
      "is clear?",
      "The next words",
      "Mar 1989 and VA Form 21-534 stay in running text.",
    ]);
  });
});

const run = (top, left, width, text) =>
  `<text top="${top}" left="${left}" width="${width}" height="16" font="0">${text}</text>`;
const row = (top, cells) =>
  cells.map(([left, text]) => run(top, left, text.length * 7, text)).join("\n");
const page = (...rows) => `<page number="1">\n${rows.join("\n")}\n</page>`;

const table = page(
  row(100, [
    [100, "Case 1"],
    [300, "Case 2"],
    [500, "Case 3"],
  ]),
  row(130, [
    [100, "2/9/86"],
    [300, "3/20/83"],
    [500, "3/23/86"],
  ]),
  row(160, [
    [100, "Award letter"],
    [300, "7/18/83"],
    [500, "5/13/86"],
  ]),
);

describe("tables are found from where the words sit on the page", () => {
  it("finds a table of three rows and returns its cells", () => {
    const [found] = tablesOfXml(table);
    expect(found.page).toBe(1);
    expect(found.cells).toContain("Award letter");
    expect(found.cells).toHaveLength(9);
  });

  it("does not take prose, numbered paragraphs, the memo header or one stray row for a table", () => {
    const prose = page(
      row(100, [
        [100, "Date:"],
        [140, "May 2, 1994"],
      ]),
      row(130, [
        [100, "To:"],
        [140, "Under Secretary for Benefits (20)"],
      ]),
      row(160, [
        [100, "1."],
        [140, "The claim may be paid when the evidence is new."],
      ]),
      row(190, [
        [100, "2."],
        [140, "A second numbered paragraph of ordinary prose."],
      ]),
      row(220, [
        [100, "a."],
        [140, "A lettered paragraph that follows."],
      ]),
      row(250, [
        [100, "Left"],
        [400, "Right"],
      ]),
    );
    expect(tablesOfXml(prose)).toEqual([]);
  });

  it("decodes the entities pdftohtml writes", () => {
    const xml = page(
      row(100, [
        [100, "A &amp; B"],
        [300, "5&#8211;6 &lt;x&gt;"],
      ]),
      row(130, [
        [100, "C &amp; D"],
        [300, "7 &quot;q&quot;"],
      ]),
      row(160, [
        [100, "E &amp; F"],
        [300, "8 days"],
      ]),
    );
    expect(tablesOfXml(xml)[0].cells).toContain("A & B");
    expect(tablesOfXml(xml)[0].cells).toContain("5\u20136 <x>");
  });
});

describe("a chunk that holds part of a table is withheld", () => {
  it("withholds a chunk that holds several cells, or the last rows of a table at its edge, and keeps prose", () => {
    const [found] = tablesOfXml(table);
    const tables = [found];
    const inside =
      "Case 1 Case 2 Case 3 2/9/86 3/20/83 3/23/86 Award letter 7/18/83";
    const edge =
      "2/9/86 3/20/83 3/23/86 then a long sentence of prose follows. ".concat(
        "word ".repeat(100),
      );
    const prose = `The award letter was issued on 2/9/86 for the first case. ${"word ".repeat(100)}`;
    expect(holdsTable(inside, tables, comparable)).toBe(true);
    expect(holdsTable(edge, tables, comparable)).toBe(true);
    expect(holdsTable(prose, tables, comparable)).toBe(false);
    expect(holdsTable(inside, [], comparable)).toBe(false);
  });
});

describe("a hand repair moves words back into VA's order and must match exactly once", () => {
  const repairs = [
    { key: "1-1999", file: "a.pdf", from: "B A", to: "A B", reason: "r" },
  ];

  it("replaces the scrambled passage and reports it", () => {
    expect(applyRepairs("x B A y", repairs, "a.pdf")).toEqual({
      text: "x A B y",
      applied: [{ key: "1-1999", page: undefined, reason: "r" }],
    });
  });

  it("leaves other files alone and refuses a passage that is missing or occurs twice", () => {
    expect(applyRepairs("x B A y", repairs, "b.pdf").text).toBe("x B A y");
    expect(() => applyRepairs("x y", repairs, "a.pdf")).toThrow(/exactly once/);
    expect(() => applyRepairs("B A B A", repairs, "a.pdf")).toThrow(
      /exactly once/,
    );
  });
});

describe("the status table is checked against VA's own words", () => {
  const rows = [
    { number: 1, year: 1993, notes: ["SUPERSEDED IN PART BY PREC 2-2010"] },
    { number: 2, year: 1993, notes: [] },
  ];
  const good = {
    rows: [
      {
        key: "1-1993",
        status: "superseded in part",
        effect: "partial",
        label: "x",
        quotes: [
          {
            in: "index",
            source: "p",
            text: "SUPERSEDED IN PART BY PREC 2-2010",
          },
        ],
      },
    ],
  };
  const textByFile = new Map([["a.pdf", "VA says this is  withdrawn."]]);

  it("accepts a table whose quotes are on the page or in the document", () => {
    const withDocument = structuredClone(good);
    withDocument.rows.push({
      key: "2-1993",
      status: "withdrawn",
      effect: "excluded",
      label: "y",
      quotes: [{ in: "document", file: "a.pdf", text: "this is withdrawn" }],
    });
    expect(verifyStatusTable(withDocument, { rows, textByFile }).size).toBe(2);
  });

  it("fails on a quote VA's text does not contain", () => {
    const bad = structuredClone(good);
    bad.rows[0].quotes[0].text = "OVERRULED BY PREC 9-2010";
    expect(() => verifyStatusTable(bad, { rows, textByFile })).toThrow(
      /not a note/,
    );
  });

  it("fails when a note on VA's index is missing from the table", () => {
    expect(() => verifyStatusTable({ rows: [] }, { rows, textByFile })).toThrow(
      /not in the table/,
    );
  });

  it("fails on a row that is not on VA's index", () => {
    const bad = structuredClone(good);
    bad.rows[0].key = "9-1993";
    expect(() => verifyStatusTable(bad, { rows, textByFile })).toThrow(
      /not on VA's index/,
    );
  });
});
