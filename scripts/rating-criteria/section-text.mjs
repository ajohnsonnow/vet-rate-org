/**
 * section-text.mjs - the text of 38 CFR Part 4 line by line, and the rules it
 * prints once for a whole section or group of codes.
 *
 * Pure functions, no file or network access. rating-schedule.mjs reads the
 * tables; this file covers what stands around them.
 */

export const SCHEDULE_SECTIONS = [
  "4.71a",
  "4.73",
  "4.79",
  "4.87",
  "4.87a",
  "4.88b",
  "4.97",
  "4.104",
  "4.114",
  "4.115a",
  "4.115b",
  "4.116",
  "4.117",
  "4.118",
  "4.119",
  "4.124a",
  "4.130",
  "4.150",
];

export const range = (from, to) =>
  Array.from({ length: to - from + 1 }, (_, i) => String(from + i));

export const clean = (s) =>
  s
    .replace(/\s+/g, " ")
    .replace(/ ([.,;)])/g, "$1")
    .replace(/\( /g, "(")
    .replace(/^Note ?([:(—])/, "Note $1")
    .replace(/^Note :/, "Note:")
    .replace(/ ⁄ /g, "/")
    .replace(/(?<=\d )(in|c?m) 2\b/g, "$1²")
    .replace(/(\d) °/g, "$1°")
    .replace(/([a-z])—([a-z])/gi, "$1 - $2")
    .replace(/\bT c PO 2\b/g, "TcPO2")
    .replace(/\bB 12\b/g, "B12")
    .replace(/× 10 9 \/L/g, "× 10^9/L")
    .trim();

export const stripNote = (text) =>
  text.replace(/^Note ?(\(\d+\)|\d+)?\s*[:—]\s*/, "").trim();

export const normalize = (s) =>
  s
    .toLowerCase()
    .replace(/[“”]/g, '"')
    .replace(/’/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/[|\s]+/g, " ")
    .replace(/ ([.,;:)])/g, "$1")
    .replace(/\( /g, "(")
    .replace(/(?<![.;,: ])[.;,: ]+$/, "")
    .trim();

/** Table rows and paragraphs of one section, in the order they are printed. */
export function sectionLines(text) {
  return text
    .split("\n")
    .filter((line) => line.trim() && !/^\|\s*-{3}/.test(line))
    .map((line) =>
      (line.startsWith("|") ? line.split("|").slice(1, -1) : [line]).map(clean),
    )
    .filter((cells) => cells.some(Boolean));
}

const LUNG_FUNCTION_CODES = [
  ...["6600", "6603", "6604"],
  ...range(6825, 6833),
  ...range(6840, 6845),
];
const PERIPHERAL_NERVES = [
  ...range(8510, 8530),
  ...range(8610, 8630),
  ...range(8710, 8730),
];
const CRANIAL_NERVES = ["2", "3", "4"].flatMap((kind) =>
  ["05", "07", "09", "10", "11", "12"].map((nerve) => `8${kind}${nerve}`),
);

/**
 * Rules printed once that decide how the codes around them may be rated.
 *
 * `lines` holds one note each: the line it starts on, or [first, last] for a
 * run of lines. `codes` is the scope the regulation gives; `where` narrows it
 * to codes whose own criteria use the term the rule is about. `cite` is shown
 * when the rule stands outside the section that holds the code.
 */
const SHARED_RULES = [
  {
    section: "4.71a",
    codes: range(5051, 5056),
    lines: [
      /^Note \(1\): When an evaluation is assigned for joint resurfacing/,
      /^Note \(2\): Only evaluate a revision procedure/,
      /^Note \(3\): The term “prosthetic replacement”/,
      /^Note \(6\): Special monthly compensation is assignable/,
    ],
  },
  {
    section: "4.71a",
    codes: ["5051", "5052", "5053", "5056"],
    lines: [/^Note \(4\): The 100 percent rating for 1 year/],
  },
  {
    section: "4.71a",
    codes: ["5054", "5055"],
    lines: [/^Note \(5\): The 100 percent rating for 4 months/],
  },
  {
    section: "4.71a",
    codes: range(5126, 5151),
    lines: [
      /^\(a\) The ratings for multiple finger amputations apply/,
      /^\(b\) Amputation through middle phalanges/,
      /^\(c\) Amputations at distal joints/,
      /^\(d\) Amputation or resection of metacarpal bones/,
      /^\(e\) Combinations of finger amputations/,
      /^\(f\) Loss of use of the hand/,
    ],
  },
  {
    section: "4.71a",
    codes: range(5216, 5230),
    lines: [
      /^\(1\) For the index, long, ring, and little fingers/,
      /^\(2\) When two or more digits of the same hand/,
    ],
  },
  {
    section: "4.71a",
    codes: [...range(5216, 5223), ...range(5225, 5227)],
    lines: [
      [
        /^\(3\) Evaluation of ankylosis of the index, long, ring/,
        /^\(iv\) If only the metacarpophalangeal/,
      ],
    ],
  },
  {
    section: "4.71a",
    codes: range(5216, 5224),
    lines: [
      [
        /^\(4\) Evaluation of ankylosis of the thumb/,
        /^\(iv\) If only the carpometacarpal/,
      ],
    ],
  },
  {
    section: "4.71a",
    codes: range(5228, 5230),
    lines: [/^\(5\) If there is limitation of motion of two or more digits/],
  },
  {
    section: "4.73",
    codes: range(5301, 5323),
    lines: [/^Ratings of slight, moderate, moderately severe, or severe/],
  },
  {
    section: "4.76",
    cite: "38 CFR § 4.76(b)(1)",
    codes: range(6000, 6091),
    where: /visual impairment|\bother eye\b|Formula for Diseases of the Eye/,
    lines: [/^\(1\) Evaluate central visual acuity on the basis of corrected/],
  },
  {
    // The tables for 6063 to 6066 give the other eye's acuity, and (c) says
    // what the other eye counts as when only one eye is service connected.
    section: "4.75",
    cite: "38 CFR § 4.75(c)",
    codes: range(6063, 6066),
    lines: [/^\(c\) Service-connected visual impairment of only one eye/],
  },
  {
    // (d) names anatomical loss of the eye, which is 6063, as its one exception.
    section: "4.75",
    cite: "38 CFR § 4.75(d)",
    codes: range(6063, 6066),
    lines: [/^\(d\) Maximum evaluation for visual impairment of one eye/],
  },
  {
    // (e) names diagnostic code 6063.
    section: "4.75",
    cite: "38 CFR § 4.75(e)",
    codes: ["6063"],
    lines: [/^\(e\) Anatomical loss of one eye with inability to wear/],
  },
  {
    // 6080 and 6081 are the visual field table of 4.79.
    section: "4.77",
    cite: "38 CFR § 4.77(a)",
    codes: ["6080", "6081"],
    lines: [/^\(a\) Examination of visual fields/],
  },
  {
    // Only concentric contraction is measured as a remaining field in degrees.
    section: "4.77",
    cite: "38 CFR § 4.77(b)",
    codes: ["6080"],
    lines: [/^\(b\) Evaluation of visual fields/],
  },
  {
    section: "4.77",
    cite: "38 CFR § 4.77(c)",
    codes: ["6080", "6081"],
    lines: [/^\(c\) Combination of visual field defect/],
  },
  {
    // 6090 is the muscle function table of 4.79.
    section: "4.78",
    cite: "38 CFR § 4.78(a)",
    codes: ["6090"],
    lines: [/^\(a\) Examination of muscle function/],
  },
  {
    // Names diagnostic codes 6065 through 6066 and 6090.
    section: "4.78",
    cite: "38 CFR § 4.78(b)(1)",
    codes: ["6065", "6066", "6090"],
    lines: [/^\(1\) An evaluation for diplopia will be assigned/],
  },
  {
    section: "4.78",
    cite: "38 CFR § 4.78(b)(2)",
    codes: ["6090"],
    lines: [/^\(2\) When diplopia extends beyond/],
  },
  {
    section: "4.78",
    cite: "38 CFR § 4.78(b)(3)",
    codes: ["6090"],
    lines: [/^\(3\) When diplopia exists in two separate areas/],
  },
  {
    section: "4.86",
    cite: "38 CFR § 4.86(a)",
    codes: ["6100"],
    lines: [/^\(a\) When the puretone threshold at each of the four/],
  },
  {
    section: "4.86",
    cite: "38 CFR § 4.86(b)",
    codes: ["6100"],
    lines: [/^\(b\) When the puretone threshold is 30 decibels or less/],
  },
  {
    section: "4.88a",
    cite: "38 CFR § 4.88a",
    codes: ["6354"],
    lines: [
      [
        /^\(a\) For VA purposes, the diagnosis of chronic fatigue/,
        /^\(x\) sleep disturbance/,
      ],
    ],
  },
  {
    section: "4.88b",
    // The diseases the note names, by the codes § 4.88b lists them under.
    codes: [
      ...["6301", "6304", "6311", "6316", "6330"],
      ...["6331", "6333", "6334", "6335"],
    ],
    lines: [/^Rate any residual disability of infection within/],
  },
  {
    section: "4.96",
    cite: "38 CFR § 4.96(a)",
    codes: range(6600, 6847),
    lines: [/^\(a\) Rating coexisting respiratory conditions/],
  },
  {
    section: "4.96",
    cite: "38 CFR § 4.96(b)",
    codes: range(6701, 6724),
    lines: [/^\(b\) Rating “protected” tuberculosis cases/],
  },
  {
    section: "4.96",
    cite: "38 CFR § 4.96(d)",
    codes: LUNG_FUNCTION_CODES,
    lines: [
      [
        /^\(1\) Pulmonary function tests \(PFT's\) are required/,
        /^\(iv\) When outpatient oxygen therapy/,
      ],
      /^\(2\) If the DLCO \(SB\)/,
      /^\(3\) When the PFT's are not consistent/,
      /^\(4\) Post-bronchodilator studies are required/,
      /^\(5\) When evaluating based on PFT's/,
      /^\(6\) When there is a disparity between the results/,
      /^\(7\) If the FEV-1 and the FVC are both greater/,
    ],
  },
  {
    section: "4.97",
    codes: range(6701, 6724),
    lines: [/^Ratings for Pulmonary Tuberculosis Entitled on August 19, 1968/],
  },
  {
    section: "4.97",
    codes: range(6730, 6732),
    lines: [/^Ratings for Pulmonary Tuberculosis Initially Evaluated After/],
  },
  {
    section: "4.104",
    // Printed under 7101, but it is about every code for heart disease.
    codes: range(7000, 7020),
    lines: [/^Note \(3\): Evaluate hypertension separately from hypertensive/],
  },
  {
    // The codes whose own text sends the rating to the General Rating Formula
    // for Diseases of the Heart, which is what 4.100 is about. 7110 (aortic
    // aneurysm) sends its post-surgical residuals there.
    section: "4.100",
    cite: "38 CFR § 4.100(a)",
    codes: [...range(7000, 7020), "7110"],
    where: /General Rating Formula/,
    lines: [/^\(a\) Whether or not cardiac hypertrophy or dilatation/],
  },
  {
    section: "4.100",
    cite: "38 CFR § 4.100(b)",
    codes: [...range(7000, 7020), "7110"],
    where: /General Rating Formula/,
    lines: [
      [
        /^\(b\) Even if the requirement for a 10%/,
        /^\(2\) When a 100% evaluation/,
      ],
    ],
  },
  {
    section: "4.114",
    codes: [
      ...range(7301, 7329),
      ...["7331", "7342", "7352"],
      ...range(7345, 7350),
      ...range(7355, 7357),
    ],
    lines: [/^Do not combine ratings under diagnostic codes 7301 through/],
  },
  {
    section: "4.115a",
    cite: "38 CFR § 4.115a",
    codes: range(7500, 7545),
    where: /(renal|voiding) dysfunction|urinary tract infection/i,
    // Rated as hydronephrosis, which is rated as renal dysfunction if severe.
    also: ["7508", "7511"],
    lines: [/^Diseases of the genitourinary system generally result/],
    only: /Where diagnostic codes refer .*? do not overlap\./,
  },
  {
    section: "4.118",
    codes: range(7806, 7833),
    where: /systemic (immunosuppressive )?therapy|topical therapy/i,
    lines: [/^\(a\) For the purposes of this section, systemic therapy/],
  },
  {
    section: "4.118",
    // Scars (7800 to 7805) have rules of their own on separate evaluations.
    codes: range(7806, 7833),
    lines: [/^\(b\) Two or more skin conditions may be combined/],
  },
  {
    section: "4.124a",
    codes: range(8000, 8025),
    lines: [/^\[With the exceptions noted, disability from the following/],
  },
  {
    section: "4.124a",
    codes: CRANIAL_NERVES,
    lines: [/^Disability from lesions of peripheral portions of first/],
  },
  {
    section: "4.124a",
    codes: PERIPHERAL_NERVES,
    lines: [/^The term “incomplete paralysis,” with this and other/],
  },
  {
    // Closes the table of arm nerves (8510 to 8519 and the neuritis and
    // neuralgia codes that follow them); the table of leg nerves starts after.
    section: "4.124a",
    codes: [...range(8510, 8519), ...range(8610, 8619), ...range(8710, 8719)],
    lines: [/^Note: Combined nerve injuries should be rated by reference/],
  },
  {
    section: "4.124a",
    codes: range(8910, 8914),
    lines: [/^Mental Disorders in Epilepsies:/],
  },
  {
    section: "4.150",
    codes: ["9903", "9916"],
    lines: [/^Note \(1\): For VA compensation purposes, diagnostic imaging/],
  },
  {
    section: "4.150",
    codes: range(9900, 9918),
    lines: [/^Note \(2\): Separately evaluate loss of vocal articulation/],
  },
];

/** The index of the only line that matches, or an error if it has changed. */
function onlyLine(lines, pattern, from = 0) {
  const found = lines.findIndex((l, i) => i >= from && pattern.test(l));
  if (found < 0)
    throw new Error(`rating schedule: rule no longer found: ${pattern.source}`);
  return found;
}

const withoutMarker = (text) =>
  stripNote(text)
    .replace(/^\([a-z0-9]\) /, "")
    .replace(/^\[(.*)\]$/, "$1");

/** Table rows end without punctuation, so a list read from them needs some. */
const asList = (lines) =>
  lines
    .map((t, i) =>
      i < lines.length - 1 && !/([.,;:]| and)$/.test(t) ? `${t};` : t,
    )
    .join(" ");

/** Reads SHARED_RULES out of the bundled text. */
export function readSharedRules(linesOf) {
  return SHARED_RULES.map(({ section, cite, lines, only, ...scope }) => {
    const printed = linesOf.get(section).map((cells) => cells[0]);
    const notes = lines.map((entry) => {
      const [first, last] = [].concat(entry);
      const start = onlyLine(printed, first);
      const end = last ? onlyLine(printed, last, start) : start;
      const text = withoutMarker(asList(printed.slice(start, end + 1)));
      const quoted = only ? only.exec(text)[0] : text;
      return cite ? `${quoted} (${cite})` : quoted;
    });
    return { ...scope, notes };
  });
}

/** The shared rules that apply to a code whose own criteria read `text`. */
export const sharedNotes = (rules, code, text) =>
  rules
    .filter(
      ({ codes, where, also }) =>
        also?.includes(code) ||
        (codes.includes(code) && (!where || where.test(text))),
    )
    .flatMap((r) => r.notes);

/** Section names, authority lines and Federal Register citations. */
const SOURCE_LINE = /^(§ 4\.\d+[a-z]? |\(Authority: |\[ ?\d+ FR \d+)/;
const STATES_A_RULE =
  /\b(rate|rated|rating|ratings|evaluat\w+|minimum|assign\w*|combin\w+)\b/i;

const comparable = (text) =>
  normalize(clean(text))
    .replace(/[^a-z0-9%]+/g, " ")
    .trim();

/** One line as sentences, without its note number, list mark or rating. */
function lineSentences(text) {
  const titled = /^\d{4} (.+)$/.exec(text);
  const body = withoutMarker(titled ? titled[1] : text)
    .replace(/—\d{1,3}( 1)?$/, "")
    .replace(/: 1$/, ":");
  const parts = body
    .split(/(?<=[.;:]) (?=[A-Z(])/)
    .map((s) => withoutMarker(s).replace(/^\([ivx]+\) /, ""));
  // The title itself is held to the regulation by the name check.
  return titled ? parts.slice(1).filter((s) => STATES_A_RULE.test(s)) : parts;
}

function shownText(entries) {
  const texts = entries.flatMap(({ conditionName, ratingCriteria: c }) => [
    conditionName,
    ...Object.values(c.ratings ?? {}),
    ...[c.formula, c.ratedUnder, c.specialInstructions],
    ...(c.notes ?? []),
  ]);
  return texts.filter(Boolean).map(comparable).join(" | ");
}

/** Marks every line from `text` to `through` (or that line alone). */
function listedLines(lines, { text, through }) {
  const at = (wanted, from) =>
    lines.findIndex(
      (cells, i) =>
        i >= from && cells.some((c) => comparable(c).startsWith(wanted)),
    );
  const start = at(comparable(text), 0);
  if (start < 0 || !through) return start < 0 ? [] : [start];
  const end = at(comparable(through), start);
  return end < 0 ? [] : range(start, end).map(Number);
}

/** The items of one section, matched against its lines and sentences. */
class ListedText {
  constructor(items, lines, unused) {
    this.unused = unused;
    this.lines = new Set();
    this.sentences = [];
    for (const item of items) {
      const start = comparable(item.text);
      if (!start) continue;
      if (!item.through) {
        this.sentences.push({ item, start });
        continue;
      }
      for (const i of listedLines(lines, item)) {
        this.lines.add(i);
        unused.delete(item);
      }
    }
  }

  has(key) {
    const hits = this.sentences.filter(
      ({ start }) =>
        key === start || (start.length >= 25 && key.startsWith(start)),
    );
    for (const { item } of hits) this.unused.delete(item);
    return hits.length > 0;
  }
}

/**
 * Sentences of the schedule that no entry shows and `notShown` does not list,
 * and items of `notShown` that no longer match anything.
 */
export function unshownText({ linesOf }, entries, notShown) {
  const shown = shownText(entries);
  const unused = new Set(notShown);
  const unshown = [];
  for (const section of [...SCHEDULE_SECTIONS, "4.96"]) {
    const lines = linesOf.get(section);
    const listed = new ListedText(
      notShown.filter((e) => e.section === section),
      lines,
      unused,
    );
    const sentences = lines
      .filter((cells, i) => !listed.lines.has(i) && !SOURCE_LINE.test(cells[0]))
      .flatMap((cells) => cells.flatMap(lineSentences));
    for (const sentence of sentences) {
      const key = comparable(sentence);
      if (!/[a-z]{2}/.test(key) || shown.includes(key)) continue;
      if (!listed.has(key)) unshown.push(`§ ${section}: ${sentence}`);
    }
  }
  return {
    unshown,
    unused: [...unused].map((e) => `§ ${e.section}: ${e.text}`),
  };
}
