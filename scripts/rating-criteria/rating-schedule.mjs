/**
 * rating-schedule.mjs - reads the bundled 38 CFR Part 4 rating schedule into
 * criteria per diagnostic code and compares disabilityData.json entries with it.
 *
 * Pure functions, no file or network access. Used by check.mjs (command line)
 * and by src/__tests__/ratingCriteriaMatchesRegulation.test.js (CI).
 *
 * The bundled tables carry no indentation, so a sub-heading such as
 * "Nonunion of:" does not say where it ends. Headings are taken to last until
 * the next heading; HEADING_ENDS lists the rows that end one early. Those and
 * the other small tables below were set by reading the schedule, and the
 * parser throws if a row they name is no longer there.
 */

import {
  SCHEDULE_SECTIONS,
  clean,
  normalize,
  range,
  readSharedRules,
  sectionLines,
  sharedNotes,
  stripNote,
} from "./section-text.mjs";

export { normalize, unshownText } from "./section-text.mjs";

/** General formulas, found by the line that opens each one. */
const FORMULAS = [
  {
    id: "spine",
    section: "4.71a",
    opens: /^General Rating Formula for Diseases and Injuries of the Spine$/,
    name: "General Rating Formula for Diseases and Injuries of the Spine",
    codes: range(5235, 5243),
    label: "General Rating Formula",
  },
  {
    id: "disc",
    section: "4.71a",
    opens: /^Formula for Rating Intervertebral Disc Syndrome/,
    name: "Formula for Rating Intervertebral Disc Syndrome Based on Incapacitating Episodes",
    codes: ["5243"],
    label: "Incapacitating episodes",
  },
  {
    id: "eye",
    section: "4.79",
    opens: /^General Rating Formula for Diseases of the Eye:$/,
    name: "General Rating Formula for Diseases of the Eye",
    codes: [
      ...["6000", "6001", "6002", "6006", "6007", "6008", "6009"],
      ...["6026", "6035", "6040", "6042", "6046"],
    ],
  },
  {
    id: "infection",
    section: "4.88b",
    opens: /^General Rating Formula for Infectious Diseases:$/,
    name: "General Rating Formula for Infectious Diseases",
  },
  {
    id: "sinusitis",
    section: "4.97",
    opens: /^General Rating Formula for Sinusitis/,
    name: "General Rating Formula for Sinusitis",
    codes: range(6510, 6514),
  },
  {
    id: "inactiveTuberculosis",
    section: "4.97",
    opens: /^General Rating Formula for Inactive Pulmonary Tuberculosis:$/,
    name: "General Rating Formula for Inactive Pulmonary Tuberculosis",
    codes: range(6721, 6724),
  },
  {
    id: "lungInfection",
    section: "4.97",
    opens: /^General Rating Formula for Bacterial Infections of the Lung/,
    name: "General Rating Formula for Bacterial Infections of the Lung",
    codes: range(6822, 6824),
  },
  {
    id: "interstitialLung",
    section: "4.97",
    opens: /^General Rating Formula for Interstitial Lung Disease/,
    name: "General Rating Formula for Interstitial Lung Disease",
    codes: range(6825, 6833),
  },
  {
    id: "mycoticLung",
    section: "4.97",
    opens: /^General Rating Formula for Mycotic Lung Disease/,
    name: "General Rating Formula for Mycotic Lung Disease",
    codes: range(6834, 6839),
  },
  {
    id: "restrictiveLung",
    section: "4.97",
    opens: /^General Rating Formula for Restrictive Lung Disease/,
    name: "General Rating Formula for Restrictive Lung Disease",
    codes: range(6840, 6845),
  },
  {
    id: "heart",
    section: "4.104",
    opens: /^GENERAL RATING FORMULA FOR DISEASES OF THE HEART:$/,
    name: "General Rating Formula for Diseases of the Heart",
    // "Unless otherwise directed, use this general rating formula."
    codes: ["7003", "7004", "7005", "7007", "7020"],
  },
  {
    id: "renal",
    section: "4.115a",
    opens: /^Renal dysfunction:$/,
    name: "Renal dysfunction (§ 4.115a)",
    label: "Renal dysfunction",
  },
  {
    id: "voiding",
    section: "4.115a",
    opens: /^Voiding dysfunction:$/,
    name: "Voiding dysfunction (§ 4.115a)",
    label: "Voiding dysfunction",
  },
  {
    id: "urinaryInfection",
    section: "4.115a",
    opens: /^Urinary tract infection:$/,
    name: "Urinary tract infection (§ 4.115a)",
    label: "Urinary tract infection",
  },
  {
    id: "gynecological",
    section: "4.116",
    opens:
      /^General Rating Formula for Disease, Injury, or Adhesions of Female/,
    name: "General Rating Formula for Disease, Injury, or Adhesions of Female Reproductive Organs",
    codes: range(7610, 7615),
  },
  {
    id: "skin",
    section: "4.118",
    opens: /^General Rating Formula For The Skin/,
    name: "General Rating Formula for the Skin",
  },
  {
    id: "seizures",
    section: "4.124a",
    opens: /^General Rating Formula for Major and Minor Epileptic Seizures:$/,
    name: "General Rating Formula for Major and Minor Epileptic Seizures",
    codes: range(8910, 8914),
  },
  {
    id: "mental",
    section: "4.130",
    opens: /^General Rating Formula for Mental Disorders$/,
    name: "General Rating Formula for Mental Disorders",
    codes: range(9201, 9440),
  },
  {
    id: "eating",
    section: "4.130",
    opens: /^Rating Formula for Eating Disorders$/,
    name: "Rating Formula for Eating Disorders",
    codes: ["9520", "9521"],
  },
];

/** A code whose own rows send it to a general formula says so in one of these. */
const FORMULA_REFERENCES = [
  {
    section: "4.79",
    pattern:
      /^(Active: |Preoperative: )?Evaluate under the General Rating Formula for Diseases of the Eye(, minimum rating)?(\. Minimum.*)?$/,
    ids: ["eye"],
  },
  {
    section: "4.88b",
    pattern: /^Evaluate under the General Rating Formula\.$/,
    ids: ["infection"],
  },
  {
    section: "4.104",
    pattern:
      /^Thereafter[:,].*\b([Uu]se|[Ee]valuate under) the General Rating Formula\.$/,
    ids: ["heart"],
  },
  {
    section: "4.118",
    pattern: /^Evaluate under the General Rating Formula for the Skin$/,
    ids: ["skin"],
  },
  {
    section: "4.115b",
    pattern:
      /^(Thereafter: Rate on residuals|Rate) as renal dysfunction(, minimum rating)?\.?$/,
    ids: ["renal"],
  },
  {
    section: "4.115b",
    pattern: /^Rate as voiding dysfunction\.?$/,
    ids: ["voiding"],
  },
  {
    section: "4.115b",
    pattern: /^Rate as urinary tract infection\.?$/,
    ids: ["urinaryInfection"],
  },
  {
    section: "4.115b",
    pattern:
      /^Rate as voiding dysfunction or urinary tract infection, whichever is predominant\.$/,
    ids: ["voiding", "urinaryInfection"],
  },
  {
    section: "4.115b",
    pattern:
      /^Rate as renal dysfunction or urinary tract infection, whichever is predominant\.$/,
    ids: ["renal", "urinaryInfection"],
  },
  {
    section: "4.115b",
    pattern:
      /^Rate as voiding dysfunction or renal dysfunction, whichever is predominant\.$/,
    ids: ["voiding", "renal"],
  },
];

/** Codes the schedule rates exactly as one other code. */
const RATED_AS_CODE = {
  5324: "7346",
  7120: "7121",
  7204: "7203",
  7205: "7203",
  7307: "7304",
  7308: "7303",
  7315: "7314",
  7323: "7326",
  7346: "7203",
  7354: "7345",
  7508: "7509",
  7511: "7509",
  8106: "8105",
  8107: "8105",
  9900: "5000",
};
const RATED_AS_FORMULA = { 8108: "seizures" };

/** Codes listed together above one shared set of rows. */
const SHARED_ROWS = {
  7000: "7002",
  7001: "7002",
  8007: "8009",
  8008: "8009",
  8013: "8015",
  8014: "8015",
  8912: "8913",
};

/** Instructions and notes the schedule prints once for a group of codes. */
const GROUP_TEXT = [
  {
    codes: range(5004, 5009),
    find: /^Note \(2\): With the types of arthritis, diagnostic codes 5004 through 5009/,
    as: "instruction",
  },
  {
    codes: range(5013, 5024),
    find: /^Note to DCs 5013 through 5024/,
    as: "instruction",
  },
  {
    codes: range(5205, 5213),
    find: /^Note: In all the forearm and wrist injuries, codes 5205 through 5213/,
    as: "note",
  },
  {
    codes: range(5152, 5156),
    find: /^Note: The single finger amputation ratings/,
    as: "note",
  },
  {
    codes: ["6275", "6276"],
    find: /^Note: Evaluation will be assigned under diagnostic codes 6275 or 6276/,
    as: "note",
  },
  {
    codes: ["7009", "7010", "7011", "7015"],
    find: /^For DCs 7009, 7010, 7011, and 7015/,
    as: "note",
  },
  {
    codes: range(8000, 8025),
    find: /^Note: It is required for the minimum ratings for residuals/,
    as: "note",
  },
  {
    codes: ["8514", "8614", "8714"],
    find: /^Note: Lesions involving only/,
    as: "note",
  },
  {
    codes: ["8519"],
    find: /^Note: Not to be combined with lost motion above shoulder level/,
    as: "note",
  },
  {
    codes: ["8911"],
    find: /^Note \([12]\): A (major|minor) seizure/,
    as: "note",
    alsoCodes: ["8910", "8912", "8913", "8914"],
  },
  {
    codes: [],
    find: /^Note: Combined nerve injuries should be rated/,
    as: "note",
  },
];

/** Rows that end the sub-heading above them, by the text they start with. */
const HEADING_ENDS = {
  5203: ["Malunion of"],
  5211: ["Nonunion in lower half", "Malunion of"],
  5212: ["Nonunion in upper half", "Malunion of"],
  5255: ["Fracture of surgical neck"],
  5276: ["Moderate;", "Mild;"],
  5278: ["Slight"],
  9905: ["Lateral excursion range of motion:"],
  9913: ["Where the loss of masticatory surface can be restored"],
};

/**
 * Rows the bundled text runs together, or that state a percentage inside the
 * sentence instead of in the rating column.
 */
const SPLIT_ROWS = [
  {
    section: "4.117",
    find: "Myeloproliferative Disorders: (Diagnostic Codes",
    into: (_, text) => [
      [text.replace(/ Myeloproliferative Disorders:.*$/, "")],
    ],
  },
  {
    section: "4.71a",
    find: "5209 Elbow, other impairment of Flail joint",
    into: (cells) => [
      ["5209 Elbow, other impairment of:"],
      ["Flail joint", ...cells],
    ],
  },
  {
    section: "4.73",
    find: "Rate on limitation of motion, minimum 10 percent.",
    into: (_, text) => [
      [text.replace(/ Rate on limitation of motion.*$/, "")],
      ["Rate on limitation of motion, minimum 10 percent", "10"],
    ],
  },
  {
    section: "4.73",
    find: "5310 Group X. Function:",
    into: (_, text) => [[text], ["Plantar:"]],
  },
  {
    section: "4.73",
    find: "Dorsal: (1) Extensor hallucis brevis",
    into: (_, text) => [[`Note: ${text}`], ["Dorsal:"]],
  },
  {
    section: "4.88b",
    find: "After active disease has resolved, rate at 0 percent for infection.",
    into: (_, text) => [[text, "0"]],
  },
  {
    section: "4.88b",
    find: "Not to be combined with ratings under DC 7809 Acute",
    into: (cells, text) => [
      ["Not to be combined with ratings under DC 7809."],
      [text.slice(text.indexOf("Acute")), ...cells],
    ],
  },
  {
    section: "4.97",
    find: "General Rating Formula for Inactive Pulmonary Tuberculosis: For two years",
    into: (cells, text) => [
      [text.slice(0, text.indexOf(":") + 1)],
      [text.slice(text.indexOf("For two years")), ...cells],
    ],
  },
  {
    section: "4.114",
    find: "Assign a rating of 100% for 6 months from the date of initial diagnosis.",
    into: (_, text) => [[text, "100"]],
  },
];

/** Headings above a run of codes that the codes' own titles depend on. */
const GROUP_HEADINGS = [
  /(amputation of|new growths? of):$/,
  /cranial nerve\.?$/,
  /radicular groups?( \([^)]*\))?$/,
  /^(The )?[A-Z][a-z- ]+ nerve( of thigh)?( \([^)]*\))?$/,
];
const GROUP_ENDS = new Set(["5125", "5166", "8004", "8023", "8540"]);

const NERVE_GROUPS = [
  ...["8205", "8207", "8209", "8210", "8211", "8212"],
  ...range(8510, 8530),
];
const TRIGEMINAL_NEURALGIA = "8405";

const percent = (cell) => {
  const m = /^(?:\*|(\d) )?(\d{1,3})$/.exec(cell);
  return m ? { value: m[2], flagged: Boolean(m[1]) || cell[0] === "*" } : null;
};

const isNote = (text) => /^Notes?\b/.test(text);
const isHeading = (text) =>
  (/[:,]$/.test(text) && !/rate as below:$/.test(text)) ||
  /^(Pronounced|Severe);(?! Rate)/.test(text) ||
  /maximum unassisted vertical opening\.$/.test(text) ||
  /^(Not i|I)nvolving temporomandibular articulation\.?$/.test(text);

/** Text that only makes sense together with the next rated row. */
const runsOn = (text) =>
  /[;,] (or|and):?$/.test(text) ||
  /\b(one|all) of the following:?$/i.test(text) ||
  /(one or more|any one or combination) of the following:$/.test(text) ||
  /both of the following present for 12 months or more:$/.test(text) ||
  /^(\([a-z]\)|\d\.) /.test(text);

/** Rated rows that introduce a list printed below them, e.g. "At least one of the following | 60". */
const opensList = (text) => /\b(one|all) of the following$/i.test(text);

function tableRows(chunk) {
  const rows = [];
  for (const line of chunk.text.split("\n")) {
    if (/^\|\s*-{3}/.test(line)) continue;
    if (line.startsWith("|")) {
      const cells = line
        .split("|")
        .slice(1, -1)
        .map((c) => clean(c));
      rows.push({ text: cells[0], cells: cells.slice(1), table: true });
    } else if (/^\d{4} \S/.test(line)) {
      rows.push({ text: clean(line), cells: [""], table: false });
    }
  }
  return rows;
}

function splitRows(rows, section, used) {
  const out = [];
  for (const row of rows) {
    const fix = SPLIT_ROWS.find(
      (f) => f.section === section && row.text.includes(f.find),
    );
    if (!fix) {
      out.push(row);
      continue;
    }
    used.add(fix.find);
    for (const [text, ...cells] of fix.into(row.cells, row.text))
      out.push({ text, cells: cells.length ? cells : [""], table: true });
  }
  return out;
}

const newBlock = (extra) => ({
  rows: [],
  instructions: [],
  notes: [],
  flagged: false,
  ...extra,
});

/** Turns raw table rows into rated rows, instructions and notes. */
class BlockReader {
  constructor(block, headingEnds = []) {
    this.block = block;
    this.headingEnds = new Set(headingEnds);
    this.headings = [];
    this.headingRun = 0;
    this.pending = [];
    this.list = null;
    this.openNote = false;
  }

  under(text) {
    return [...this.headings, text].join(" ");
  }

  endsHeading(text) {
    for (const start of this.headingEnds) {
      if (!text.startsWith(start)) continue;
      this.headingEnds.delete(start);
      this.headings = [];
      return;
    }
  }

  heading(raw) {
    this.endsHeading(raw);
    const text = /[:,.]$/.test(raw) ? raw : `${raw}:`;
    if (this.headingRun > 0) {
      if (this.headingRun < this.headings.length) {
        // A second heading in a row: both replace the previous pair.
        this.headings = [this.headings.at(-1)];
      }
      this.headings.push(text);
    } else {
      this.headings = [...this.headings.slice(0, -1), text];
    }
    this.headingRun += 1;
  }

  note(text) {
    const rated = this.block.rows.at(-1)?.ratings[0].value;
    const body = stripNote(text);
    this.block.notes.push(
      rated && /\bthis evaluation shall continue\b/i.test(body)
        ? `For the ${rated} percent evaluation: ${body}`
        : body,
    );
    this.openNote = /:$/.test(text) ? this.block.notes.length - 1 : false;
  }

  rated(text, ratings) {
    this.endsHeading(text);
    const full = [...this.pending, text].join(" ");
    this.pending = [];
    this.openNote = false;
    if (this.list && this.list.sameLevel(ratings)) {
      this.list.row.text += ` ${full}`;
      this.list = null;
    } else {
      const row = { text: this.under(full), ratings };
      this.block.rows.push(row);
      this.list = null;
      if (opensList(full)) {
        row.text += ":";
        this.list = {
          row,
          sameLevel: (r) => r[0].value === ratings[0].value,
        };
      }
    }
    this.headingRun = 0;
  }

  unrated(text) {
    if (isNote(text)) {
      this.list = null;
      this.note(text);
    } else if (this.openNote !== false) {
      this.block.notes[this.openNote] += ` ${text}`;
    } else if (this.list && !/^Or rate /.test(text)) {
      this.list.row.text += ` ${text}`;
    } else if (runsOn(text)) {
      this.pending.push(text);
    } else if (isHeading(text)) {
      this.heading(text);
    } else {
      this.list = null;
      this.block.instructions.push(
        this.headingRun > 0 || /^Or evaluate each/.test(text)
          ? this.under(text)
          : text,
      );
      this.headingRun = 0;
    }
  }

  read(text, cells, sided) {
    if (!text) return;
    const inline = isNote(text) ? null : INLINE_RATING.exec(text);
    if (inline) {
      this.read(inline[1], [`${inline[3] ? "1 " : ""}${inline[2]}`], false);
      return;
    }
    const ratings = readRatings(cells, sided);
    if (ratings.some((r) => r.flagged) || /: 1$/.test(text))
      this.block.flagged = true;
    if (ratings.length) this.rated(text, ratings);
    else this.unrated(text.replace(/: 1$/, ":"));
  }

  finish() {
    if (this.headingEnds.size)
      throw new Error(
        `rating schedule: rows no longer found under ${this.block.title}: ${[...this.headingEnds].join(", ")}`,
      );
  }
}

function readRatings(cells, sided) {
  const found = cells.map(percent);
  if (sided && found[0] && found[1])
    return [
      { ...found[0], side: "dominant" },
      { ...found[1], side: "non-dominant" },
    ];
  return found.filter(Boolean).map((p) => ({ ...p, side: null }));
}

/** "Both—20 1": the percentage, then a footnote mark. */
const INLINE_RATING = /^(.*?)—(\d{1,3})( 1)?$/;

/** "Muscle hernia, extensive. Without other injury to the muscle—10" and similar. */
function splitTitle(raw) {
  const title = raw.replace(/:? 1$/, "");
  const inline = INLINE_RATING.exec(title);
  const [, name, rest] =
    /^(.*?)[.:] ((?:Rate|Evaluate|Assign|Without|Function:) ?.*)$/.exec(
      inline ? inline[1] : title,
    ) ?? [];
  const isGroup = /^Group [IVX]+$/.test(name ?? "");
  if (inline && !name) return { title: inline[1], value: inline[2], rest: "" };
  if (!name || isGroup) return { title, value: null, rest: "" };
  return { title: name, value: inline?.[2] ?? null, rest };
}

/** Criteria the schedule prints on the title's own line. */
function readTitleLine(reader, { own, value, rest, end, row, sided }) {
  if (rest) {
    const parts = rest.split(/(?<=\.) (?=Minimum)/);
    if (value) reader.read(parts.pop(), [value], false);
    for (const s of parts)
      reader.read(/\.$/.test(s) ? s : `${s}${end}`, [""], false);
  } else if (value) {
    reader.read(own, [value], false);
  } else if (row.cells.some(percent)) {
    reader.read(own, row.cells, sided);
  }
}

function startCode(schedule, code, rawTitle, context) {
  const { row, sided, section, group } = context;
  const { title, value, rest } = splitTitle(rawTitle.replace(/[:.]$/, ""));
  const block = newBlock({ code, section, title, group });
  if (schedule.codes.has(code))
    throw new Error(`rating schedule: ${code} appears twice`);
  schedule.codes.set(code, block);
  const reader = new BlockReader(block, HEADING_ENDS[code]);
  if (/ 1[:.]?$/.test(rawTitle)) block.flagged = true;

  const useGroup = /(amputation|growths?) of:$/.test(group ?? "");
  readTitleLine(reader, {
    own: useGroup ? `${group} ${title}` : title,
    value,
    rest,
    end: /\.$/.test(rawTitle) ? "." : "",
    row,
    sided,
  });
  return reader;
}

function readSection(schedule, section, chunks, used) {
  for (const chunk of chunks) {
    const rows = splitRows(tableRows(chunk), section, used);
    if (rows.some((r) => r.text.startsWith("Facets of cognitive impairment"))) {
      schedule.facets = readFacets(rows);
      continue;
    }
    if (rows.some((r) => r.text.startsWith(`${DIPLOPIA_CODE} `)))
      schedule.diplopiaRows = rows.filter((r) => /^\([a-c1-3]\) /.test(r.text));
    new ChunkReader(schedule, section, rows, used).readAll();
  }
}

/** Walks one table and hands each row to the code or formula it belongs to. */
class ChunkReader {
  constructor(schedule, section, rows, used) {
    Object.assign(this, { schedule, section, rows, used });
    this.sided = false;
    this.reader = null;
    this.group = null;
    this.leadNotes = [];
  }

  close() {
    this.reader?.finish();
    this.reader = null;
  }

  openFormula(text) {
    const formula = FORMULAS.find(
      (f) => f.section === this.section && f.opens.test(text),
    );
    if (!formula) return false;
    this.close();
    const block = newBlock({ ...formula });
    if (formula.id === "heart") block.notes = this.leadNotes;
    this.schedule.formulas.set(formula.id, block);
    this.reader = new BlockReader(block);
    return true;
  }

  keepGroupText(text) {
    const shared = GROUP_TEXT.find((g) => g.find.test(text));
    if (!shared) return false;
    this.used.add(shared.find.source);
    this.schedule.groupText.push({
      codes: [...shared.codes, ...(shared.alsoCodes ?? [])],
      as: shared.as,
      text: stripNote(text.replace(/^Note to DCs 5013 through 5024/, "Note")),
    });
    return true;
  }

  openCode(row) {
    const [, code, title] = /^(\d{4}) (.+)$/.exec(row.text) ?? [];
    if (!code || code < "5000") return false;
    if (title === "[Removed]") return true;
    if (GROUP_ENDS.has(code)) this.group = null;
    this.close();
    const { sided, section, group } = this;
    this.reader = startCode(this.schedule, code, title, {
      row,
      sided,
      section,
      group,
    });
    return true;
  }

  openGroup({ text, cells }, i) {
    if (!GROUP_HEADINGS.some((h) => h.test(text))) return false;
    if (cells.some(percent) || isInstruction(text)) return false;
    const next = this.rows.slice(i + 1).find((r) => r.text);
    if (!/^\d{4} /.test(next?.text ?? "")) return false;
    this.group = text;
    this.close();
    return true;
  }

  read(row, i) {
    const { text, cells } = row;
    if (
      /^(Major|Dominant)$/.test(text) &&
      /^(Minor|Nondominant)$/.test(cells[0])
    ) {
      this.sided = true;
      return;
    }
    if (
      this.openFormula(text) ||
      this.keepGroupText(text) ||
      this.openCode(row) ||
      this.openGroup(row, i) ||
      FORMULA_SCOPE_LINE.test(text) ||
      PART_HEADING.test(text)
    )
      return;
    if (cells.length === 0 && !isNote(text)) {
      this.close();
      this.group = null;
      return;
    }
    if (this.reader) this.reader.read(text, cells, this.sided);
    else if (isNote(text)) this.leadNotes.push(stripNote(text));
  }

  readAll() {
    this.rows.forEach((row, i) => this.read(row, i));
    this.close();
  }
}

const FORMULA_SCOPE_LINE = /^\(For diagnostic codes 5235 to 5243 unless/;
const PART_HEADING = /^Diseases of the Arteries and Veins$/;
const isInstruction = (text) => /^(Rate|Evaluate|Or|See)\b/.test(text);

function readFacets(rows) {
  const facets = [];
  for (const { text, cells } of rows) {
    if (cells.length !== 2 || cells[0] === "Level of impairment") continue;
    if (text) facets.push({ name: text, levels: [] });
    facets.at(-1).levels.push({ level: cells[0], text: cells[1] });
  }
  return facets;
}

/**
 * @param {string} jsonl - contents of public/legal-index/<version>/chunks/ecfr.jsonl
 */
export function parseRatingSchedule(jsonl) {
  const bySection = new Map();
  for (const line of jsonl.split("\n")) {
    if (!line.includes("CFR § 4.")) continue;
    const chunk = JSON.parse(line);
    const section = chunk.citation.replace(/^.*§ /, "");
    const order = Number(/_(\d+)$/.exec(chunk.id)[1]);
    if (!bySection.has(section)) bySection.set(section, []);
    bySection.get(section).push({ order, text: chunk.text });
  }
  const textOf = new Map();
  for (const [section, chunks] of bySection) {
    chunks.sort((a, b) => a.order - b.order);
    textOf.set(section, chunks.map((c) => c.text).join("\n"));
  }
  const linesOf = new Map(
    [...textOf].map(([section, text]) => [section, sectionLines(text)]),
  );

  const schedule = {
    codes: new Map(),
    formulas: new Map(),
    groupText: [],
    sharedRules: readSharedRules(linesOf),
    facets: null,
    neuritis: paragraph(textOf.get("4.123")),
    neuralgia: paragraph(textOf.get("4.124")),
    hearing: textOf.get("4.85"),
    linesOf,
  };
  const used = new Set();
  for (const section of SCHEDULE_SECTIONS)
    readSection(schedule, section, bySection.get(section), used);
  for (const f of FORMULAS)
    if (!schedule.formulas.has(f.id))
      throw new Error(`rating schedule: formula not found: ${f.name}`);
  for (const key of [
    ...SPLIT_ROWS.map((f) => f.find),
    ...GROUP_TEXT.map((g) => g.find.source),
  ])
    if (!used.has(key))
      throw new Error(`rating schedule: row no longer found: ${key}`);
  return schedule;
}

const paragraph = (text) => clean(text.split("\n").slice(1).join(" "));

const SMC_NOTE =
  "Review for entitlement to special monthly compensation under § 3.350 of this chapter.";

const addLevel = (ratings, pct, text) => {
  ratings[pct] ??= [];
  ratings[pct].push(text);
};

function addRows(ratings, rows, { label, atLeast = 0 } = {}) {
  const prefix = label ? `${label}: ` : "";
  for (const row of rows)
    for (const { value, side } of mergeSides(row.ratings)) {
      if (Number(value) < atLeast) continue;
      const suffix = side ? ` (${side})` : "";
      addLevel(ratings, value, `${prefix}${row.text}${suffix}`);
    }
}

function mergeSides(ratings) {
  if (ratings.length === 2 && ratings[0].value === ratings[1].value)
    return [{ value: ratings[0].value, side: "dominant/non-dominant" }];
  return ratings;
}

const finishRatings = (ratings) => {
  const out = {};
  for (const pct of Object.keys(ratings).sort((a, b) => a - b))
    out[pct] = [...new Set(ratings[pct])].join(" / ");
  return Object.keys(out).length ? out : undefined;
};

/** Lowest rating a row such as "Minimum | 30" guarantees, if unconditional. */
function minimumRating(block) {
  const row = block.rows.find((r) => /\b[Mm]inimum( rating)?$/.test(r.text));
  return row ? Number(row.ratings[0].value) : 0;
}

function formulasFor(code, block) {
  const ids = FORMULAS.filter((f) => f.codes?.includes(code)).map((f) => f.id);
  if (RATED_AS_FORMULA[code]) ids.push(RATED_AS_FORMULA[code]);
  const texts = [...block.instructions, ...block.rows.map((r) => r.text)];
  for (const ref of FORMULA_REFERENCES)
    if (ref.section === block.section && texts.some((t) => ref.pattern.test(t)))
      ids.push(...ref.ids);
  return [...new Set(ids)];
}

/** Rows past the maximum that §§ 4.123 and 4.124 set. */
const ABOVE_CAP = {
  neuritis: /^Complete/,
  neuralgia: /(^Complete)|severe/i,
};

function nerveCriteria(schedule, code) {
  const kind =
    code[0] === "8" &&
    { 3: "neuritis", 4: "neuralgia", 6: "neuritis", 7: "neuralgia" }[code[1]];
  const base = kind && `8${code[1] < "5" ? 2 : 5}${code.slice(2)}`;
  if (!kind || !NERVE_GROUPS.includes(base)) return null;
  const paralysis = schedule.codes.get(base);
  const ratings = {};
  addRows(
    ratings,
    paralysis.rows.filter(
      (r) => code === TRIGEMINAL_NEURALGIA || !ABOVE_CAP[kind].test(r.text),
    ),
  );
  const own = schedule.codes.get(code);
  return {
    type: "rated-as",
    ratedUnder: schedule[kind],
    ratings: finishRatings(ratings),
    notes: [...groupText(schedule, code, "note"), ...own.notes],
  };
}

const groupText = (schedule, code, as) =>
  schedule.groupText
    .filter((g) => g.as === as && g.codes.includes(code))
    .map((g) => g.text);

function traumaticBrainInjury(schedule, block) {
  const assign = block.instructions.find((t) => t.includes("1 = 10 percent"));
  const pct = { 0: "0", 1: "10", 2: "40", 3: "70", Total: "100" };
  const ratings = {};
  for (const facet of schedule.facets)
    for (const { level, text } of facet.levels)
      addLevel(ratings, pct[level], `${facet.name}: ${text}`);
  if (!assign) throw new Error("rating schedule: 8045 instructions changed");
  return {
    type: "direct",
    ratings: finishRatings(ratings),
    specialInstructions: sentences(block.instructions),
    notes: block.notes,
  };
}

const HEARING_CODE = "6100";
const DIPLOPIA_CODE = "6090";

function hearingLoss(schedule) {
  const paragraphs = schedule.hearing
    .split("\n")
    .map(clean)
    .filter((t) => /^\([a-g]\) /.test(t))
    .map((t) => t.replace(/^\([a-g]\) /, ""));
  return {
    type: "formula",
    formula: "Tables VI, VIa and VII (§ 4.85)",
    ratedUnder: paragraphs.find((t) => t.startsWith("Table VII,")),
    notes: paragraphs.filter((t) => !t.startsWith("Table VII,")),
  };
}

const sentences = (parts) =>
  parts
    .map((t, i) => (i < parts.length - 1 && !/[.:;]$/.test(t) ? `${t}.` : t))
    .join(" ");

/** Double vision is rated as a visual acuity, so its table has no percentages. */
function diplopia(schedule, block) {
  const rows = [];
  for (const { text, cells } of schedule.diplopiaRows) {
    if (!cells[0]) rows.push({ area: text, values: [] });
    else if (text.startsWith("(a)"))
      rows.push({ area: text, values: [cells[0]] });
    else rows.at(-1).values.push(`${text.replace(/^\(\d\) /, "")} ${cells[0]}`);
  }
  const table = rows.map((r) => `${r.area}: ${r.values.join(", ")}`).join("; ");
  return {
    type: "rated-as",
    ratedUnder: `Degree of diplopia and equivalent visual acuity: ${table}`,
    notes: block.notes,
  };
}

/** Codes whose criteria sit in a table or section of their own. */
function specialCriteria(schedule, code, block) {
  if (code === "8045") return traumaticBrainInjury(schedule, block);
  if (code === DIPLOPIA_CODE) return diplopia(schedule, block);
  return nerveCriteria(schedule, code);
}

/** Adds the levels and notes of the code this one is rated as. */
function addRatedAs(schedule, target, ratings, notes) {
  const other = ownCriteria(schedule, target);
  for (const [pct, text] of Object.entries(other.ratings))
    addLevel(ratings, pct, text);
  notes.push(...(other.notes ?? []));
}

function typeOf({ formula, hasOwnRows, target }) {
  if (formula) return "formula";
  return hasOwnRows && !target ? "direct" : "rated-as";
}

function scheduleCriteria(schedule, code, block) {
  const source = schedule.codes.get(SHARED_ROWS[code]) ?? block;
  const target = RATED_AS_CODE[code];
  const ratings = {};
  addRows(ratings, source.rows);
  const hasOwnRows = Object.keys(ratings).length > 0;

  const notes = [...source.notes, ...groupText(schedule, code, "note")];
  if (source.flagged) notes.push(SMC_NOTE);
  if (target) addRatedAs(schedule, target, ratings, notes);

  const formulas = formulasFor(code, source).map((id) =>
    schedule.formulas.get(id),
  );
  const atLeast = minimumRating(source);
  for (const f of formulas) {
    const label = formulas.length > 1 ? f.label : undefined;
    addRows(ratings, f.rows, { label, atLeast });
    notes.push(...formulaNotes(f, code));
  }
  const formula = formulas
    .map((f) => [f.name, ...formulaInstructions(f, code)].join(": "))
    .join(" / ");

  const instructions = [
    ...source.instructions,
    ...groupText(schedule, code, "instruction"),
  ];
  // Where a note is all the schedule says, it is the instruction.
  const onlyNotes = !instructions.length && !hasOwnRows && !formula;
  return {
    type: typeOf({ formula, hasOwnRows, target }),
    formula,
    ratedUnder: sentences(onlyNotes ? notes : instructions),
    ratings: finishRatings(ratings),
    notes: onlyNotes ? [] : notes,
  };
}

function ownCriteria(schedule, code) {
  if (code === HEARING_CODE) return tidy(hearingLoss(schedule));
  const block = schedule.codes.get(code);
  if (!block) return null;
  return tidy(
    specialCriteria(schedule, code, block) ??
      scheduleCriteria(schedule, code, block),
  );
}

/** What the regulation says for one code, in the shape disabilityData.json uses. */
export function expectedCriteria(schedule, code) {
  const own = ownCriteria(schedule, code);
  if (!own) return null;
  const shared = sharedNotes(schedule.sharedRules, code, JSON.stringify(own));
  return tidy({ ...own, notes: [...(own.notes ?? []), ...shared] });
}

const formulaInstructions = (f, code) =>
  f.instructions.filter(
    (t) => !(code === "7824" && /does not apply to DC 7824/.test(t)),
  );

const formulaNotes = (f, code) =>
  f.notes.filter((t) => !/^Coccidioidomycosis/.test(t) || code === "6835");

const tidy = (criteria) =>
  Object.fromEntries(
    Object.entries({
      ...criteria,
      notes: criteria.notes?.length ? [...new Set(criteria.notes)] : undefined,
    }).filter(([, v]) => v !== undefined && v !== ""),
  );

const FILLER = new Set(
  "a an and as by due for from in of on or the to with".split(" "),
);

const words = (s) =>
  new Set(
    normalize(s)
      .replace(/'s\b/g, "")
      .replace(/[^a-z0-9 ]/g, " ")
      .split(/\s+/)
      .filter((w) => w && !FILLER.has(w))
      .map((w) => w.replace(/(?<=[a-z]{3})s$/, "")),
  );

/**
 * The words that tell a code apart. What a title leaves out, "(excluding ...)",
 * does not, and a muscle group is told apart by its number and first function.
 */
const titleWords = ({ group, title }) =>
  words(
    title.startsWith("Group ")
      ? title.split(/\. (?!Function)|[;(]/)[0]
      : `${group ?? ""} ${title}`.replace(
          /\((except|excluding|other than)\b[^()]*\)/g,
          " ",
        ),
  );

/**
 * True when every word of the name is in the code's own title, and no other
 * code of the section fits those words as well or better.
 */
export function nameMatches(name, schedule, code) {
  const block = schedule.codes.get(code);
  if (normalize(name) === normalize(block.title) && !block.group) return true;
  const used = [...words(name)];
  const fits = (title) => used.every((w) => title.has(w));
  const own = titleWords(block);
  if (!used.length || !fits(own)) return false;
  return ![...schedule.codes.values()].some((other) => {
    if (other === block || other.section !== block.section) return false;
    const title = titleWords(other);
    return fits(title) && title.size <= own.size;
  });
}

const asList = (v) => (v == null ? [] : [].concat(v));

/** The section that holds a code's criteria, e.g. "38 CFR § 4.114". */
export const sectionOf = (schedule, code) =>
  `38 CFR § ${code === HEARING_CODE ? "4.85" : schedule.codes.get(code).section}`;

function compareLevels(have, want, add) {
  for (const pct of Object.keys(have))
    if (!(pct in want)) add("extra-level", `${pct}%: ${have[pct]}`);
  for (const [pct, text] of Object.entries(want)) {
    if (!(pct in have)) add("missing-level", `${pct}%: ${text}`);
    else if (normalize(have[pct]) !== normalize(text))
      add("level-text", `${pct}%: "${have[pct]}" should be "${text}"`);
  }
}

function compareNotes(actual, expected, allow, add) {
  const have = asList(actual).map(normalize);
  const want = new Set(asList(expected).map(normalize));
  const allowed = new Set([...want, ...allow.map(normalize)]);
  for (const n of have)
    if (!allowed.has(n))
      add("notes", `not in the regulation for this code: ${n}`);
  for (const n of want) if (!have.includes(n)) add("notes", `missing: ${n}`);
}

/**
 * Differences between one disabilityData.json entry and the regulation.
 * `allow` lists text the entry may carry that is not in 38 CFR Part 4; `name`
 * is the one name it may have instead of wording from its title.
 */
export function compareEntry(entry, schedule, { allow = [], name } = {}) {
  const code = entry.diagnosticCode;
  const expected = expectedCriteria(schedule, code);
  if (!expected) return [{ kind: "not-in-schedule", code }];

  const problems = [];
  const add = (kind, detail) => problems.push({ kind, code, detail });
  const block = schedule.codes.get(code);
  const named = name
    ? entry.conditionName === name
    : !block || nameMatches(entry.conditionName, schedule, code);
  if (!named)
    add("name", `"${entry.conditionName}" is "${name ?? block.title}"`);
  const section = sectionOf(schedule, code);
  if (entry.ratingSchedule !== section)
    add("section", `${entry.ratingSchedule} should be ${section}`);

  const actual = entry.ratingCriteria;
  compareLevels(actual.ratings ?? {}, expected.ratings ?? {}, add);
  for (const field of ["type", "formula", "ratedUnder", "specialInstructions"])
    if (normalize(actual[field] ?? "") !== normalize(expected[field] ?? ""))
      add(field, `"${actual[field]}" should be "${expected[field]}"`);
  compareNotes(actual.notes, expected.notes, allow, add);
  return problems;
}
