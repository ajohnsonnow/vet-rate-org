/**
 * ogc-tables.mjs - find the tables in a VA opinion from where the words sit on
 * the page, not from the text extraction.
 *
 * `pdftotext -layout` reads a table row by row only when its columns line up;
 * in two opinions it paired the wrong cells, and a chunk made from that reads
 * as VA's words saying something VA did not say. The check here uses a second
 * reading of the same PDF: `pdftohtml -xml` gives every run of text with its
 * position. A row is the runs on one line; a cell is runs less than CELL_GAP
 * apart; a row with two or more cells (not counting a list marker like "4." and
 * not counting the Date/From/To labels of the memo header) is a table row, and
 * three such rows on a page are a table. Prose lines are one cell, and a
 * numbered paragraph's marker is dropped, so they never count.
 *
 * The cells of each table go to ogc-source/tables.json. The shard builder
 * leaves out every chunk that holds several of them (see `holdsTable`).
 */

const CELL_GAP = 30;
const ROW_TOLERANCE = 7;
const MIN_TABLE_ROWS = 3;

const LIST_MARKER =
  /^(?:\(?\d{1,2}[.)]|\(?[a-zA-Z][.)]|\([ivx]+\)|[ivx]+\.|[\u2022*-])$/;
const MEMO_LABEL =
  /^(?:Date|From|To|Subj|Subject|Department of|Memorandum|Veterans Affairs)\s*:?$/i;

const ENTITIES = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&#39;": "'",
};

const stripTags = (text) =>
  text
    .split("<")
    .map((part, i) => (i === 0 ? part : part.slice(part.indexOf(">") + 1)))
    .join("");

function decode(text) {
  return stripTags(text)
    .replace(/&(?:amp|lt|gt|quot|apos|#39);/g, (e) => ENTITIES[e])
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .trim();
}

const RUN_START =
  /<text top="(\d+)" left="(\d+)" width="(\d+)" height="(\d+)"[^>]*>/;

function runsOf(pageXml) {
  const runs = [];
  for (const piece of pageXml.split("</text>")) {
    const start = RUN_START.exec(piece);
    if (!start) continue;
    const text = decode(piece.slice(start.index + start[0].length));
    if (!text) continue;
    const [top, left, width, height] = start.slice(1, 5).map(Number);
    runs.push({ middle: top + height / 2, left, right: left + width, text });
  }
  return runs.sort((a, b) => a.middle - b.middle);
}

function rowsOf(runs) {
  const rows = [];
  for (const run of runs) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last[0].middle - run.middle) <= ROW_TOLERANCE)
      last.push(run);
    else rows.push([run]);
  }
  return rows.map((row) => row.sort((a, b) => a.left - b.left));
}

function cellsOf(row) {
  const cells = [];
  for (const run of row) {
    const last = cells[cells.length - 1];
    if (last && run.left - last.right < CELL_GAP) {
      last.text += ` ${run.text}`;
      last.right = run.right;
    } else {
      cells.push({ text: run.text, right: run.right });
    }
  }
  return cells
    .map((c) => c.text)
    .filter((t) => !LIST_MARKER.test(t) && !MEMO_LABEL.test(t));
}

/** Tables of a `pdftohtml -xml` document: [{ page, cells: [text, ...] }]. */
export function tablesOfXml(xml) {
  const pages = String(xml)
    .split(/<page /)
    .slice(1);
  const tables = [];
  pages.forEach((pageXml, i) => {
    const rows = rowsOf(runsOf(pageXml))
      .map(cellsOf)
      .filter((cells) => cells.length >= 2);
    if (rows.length >= MIN_TABLE_ROWS)
      tables.push({ page: i + 1, cells: rows.flat() });
  });
  return tables;
}

const MIN_CELL_CHARS = 5;
const MIN_CELLS_IN_CHUNK = 4;
const MIN_CELLS_AT_EDGE = 3;
const EDGE_CHARS = 120;
// A cell of one plain word ("income", "Decision") is a word prose uses too.
const COUNTS_AS_EVIDENCE = /[\s\d]/;

/**
 * Whether a chunk holds part of a table: it contains at least
 * MIN_CELLS_IN_CHUNK different multi-word or numeric cells of one of the
 * document's tables, or MIN_CELLS_AT_EDGE of them within EDGE_CHARS of its
 * start or end (the last rows of a table that began in the chunk before, or
 * the first rows of one that goes on in the next). `squash` is the same
 * whitespace-and-hyphen-free form `comparable()` makes.
 */
export function holdsTable(chunk, tables, squash) {
  const squashed = squash(chunk);
  return (tables ?? []).some((table) => {
    const found = [
      ...new Set(
        table.cells
          .filter((c) => COUNTS_AS_EVIDENCE.test(c))
          .map(squash)
          .filter((c) => c.length >= MIN_CELL_CHARS && squashed.includes(c)),
      ),
    ];
    if (found.length >= MIN_CELLS_IN_CHUNK) return true;
    const near = (inEdge) =>
      found.filter((c) => inEdge(squashed.indexOf(c), c.length)).length;
    return (
      near((at) => at < EDGE_CHARS) >= MIN_CELLS_AT_EDGE ||
      near((at, len) => squashed.length - (at + len) < EDGE_CHARS) >=
        MIN_CELLS_AT_EDGE
    );
  });
}
