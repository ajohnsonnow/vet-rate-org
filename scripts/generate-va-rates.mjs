/**
 * Writes VA's published compensation tables into the app's data files.
 *
 * Reads the two reference files that were parsed from va.gov and writes the
 * blocks between the BEGIN/END GENERATED markers in
 *   src/data/vaPayRatesHistorical.js
 *   src/data/vaSmcRatesHistorical.js
 * so no figure is typed by hand. The tests compare the data files with the
 * same two reference files cell by cell.
 *
 * Usage: node scripts/generate-va-rates.mjs
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as prettier from "prettier";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PAY_FIXTURE = path.join(
  ROOT,
  "src/__tests__/fixtures/va-rates-2018-2027.json",
);
const SMC_FIXTURE = path.join(
  ROOT,
  "src/__tests__/fixtures/va-smc-2026-12-01.json",
);
const PAY_FILE = path.join(ROOT, "src/data/vaPayRatesHistorical.js");
const SMC_FILE = path.join(ROOT, "src/data/vaSmcRatesHistorical.js");

// Percent change VA announced for each December 1. Checked below against the
// change in the 100 percent veteran-alone rate; the first year has no earlier
// table to check against.
export const COLA_PERCENT = {
  2018: 2.0,
  2019: 2.8,
  2020: 1.6,
  2021: 1.3,
  2022: 5.9,
  2023: 8.7,
  2024: 3.2,
  2025: 2.5,
  2026: 2.8,
  2027: 3.6,
};

export const PAY_ROW_KEYS = [
  "solo",
  "spouse",
  "spouse_parents1",
  "spouse_parents2",
  "parents1",
  "parents2",
  "child",
  "child_spouse",
  "child_spouse_parents1",
  "child_spouse_parents2",
  "child_parents1",
  "child_parents2",
];
export const PAY_ADDED_KEYS = [
  "additionalChildUnder18",
  "additionalChildSchool",
  "spouseAidAttendance",
];
const PERCENTS = [30, 40, 50, 60, 70, 80, 90, 100];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function effectiveIso(text) {
  const match = /^([A-Z][a-z]+) (\d{1,2}), (\d{4})$/.exec(text ?? "");
  if (!match) throw new Error(`Cannot read effective date "${text}"`);
  const month = MONTHS.indexOf(match[1]) + 1;
  if (month === 0) throw new Error(`Unknown month in "${text}"`);
  return `${match[3]}-${String(month).padStart(2, "0")}-${match[2].padStart(2, "0")}`;
}

const wantedPercents = (key) =>
  key === "solo" ? [10, 20, ...PERCENTS] : PERCENTS;

function checkComplete(year, rates) {
  for (const key of [...PAY_ROW_KEYS, ...PAY_ADDED_KEYS]) {
    for (const pct of wantedPercents(key)) {
      if (typeof rates[key]?.[pct] !== "number") {
        throw new Error(`${year} ${key} ${pct}% is missing in the fixture`);
      }
    }
  }
}

function checkCola(year, top, previous) {
  const change = (top / previous - 1) * 100;
  if (Math.abs(change - COLA_PERCENT[year]) > 0.06) {
    throw new Error(
      `${year}: 100% rate rose ${change.toFixed(2)} percent, not ${COLA_PERCENT[year]}`,
    );
  }
}

function trimRates(rates) {
  const out = {};
  for (const key of [...PAY_ROW_KEYS, ...PAY_ADDED_KEYS]) {
    out[key] = key === "solo" ? { 0: 0 } : {};
    for (const pct of wantedPercents(key)) out[key][pct] = rates[key][pct];
  }
  return out;
}

export function buildPayTables(fixture) {
  const tables = {};
  let previous = null;
  for (const year of Object.keys(fixture).sort()) {
    const { effectiveText, rates } = fixture[year];
    const effectiveDate = effectiveIso(effectiveText);
    if (effectiveDate !== `${Number(year) - 1}-12-01`) {
      throw new Error(`${year}: effective date ${effectiveDate} is not Dec 1`);
    }
    checkComplete(year, rates);
    if (previous !== null) checkCola(year, rates.solo[100], previous);
    previous = rates.solo[100];
    tables[year] = {
      colaIncrease: COLA_PERCENT[year],
      effectiveDate,
      rates: trimRates(rates),
    };
  }
  return tables;
}

const GOOD_MONEY = /^(\d{1,3}(,\d{3})+|\d+)\.\d{2}$/;

function readMoney(cell, corrections) {
  const fix = corrections.find((c) => c.printed === cell);
  if (fix) return fix.value;
  if (!GOOD_MONEY.test(cell)) {
    throw new Error(
      `SMC cell "${cell}" is not a well-formed amount and has no correction`,
    );
  }
  return Number(cell.replaceAll(",", ""));
}

function smcRowKey(label) {
  const text = label.toLowerCase();
  const main = text.replace(/\(\s*no .*$/, "");
  if (/alone/.test(main)) return "solo";
  let parents = 0;
  if (/2 parents/.test(main)) parents = 2;
  else if (/1 parent/.test(main)) parents = 1;
  return (
    [
      /child/.test(main) && "child",
      /spouse/.test(main) && "spouse",
      parents && `parents${parents}`,
    ]
      .filter(Boolean)
      .join("_") || null
  );
}

const SMC_ADDED = [
  [/additional child under/i, "additionalChildUnder18"],
  [/additional child over/i, "additionalChildSchool"],
  [/aid and attendance/i, "spouseAidAttendance"],
];

const smcCode = (award, basicRate) => ({
  award,
  basicRate,
  hospitalRate: null,
  notes: "",
});

const smcLetter = (heading) =>
  heading.replace(/^SMC-/, "").replace("(in U.S. $)", "").trim();

function addSmcRow(out, label, letters, values) {
  const addedKey = SMC_ADDED.find(([re]) => re.test(label))?.[1];
  if (addedKey) {
    if (new Set(values).size !== 1) {
      throw new Error(`Added amount "${label}" differs between letters`);
    }
    out.added[addedKey] = values[0];
    return;
  }
  const key = smcRowKey(label);
  if (!key) throw new Error(`Cannot place SMC row "${label}"`);
  out.rows[key] ??= {};
  letters.forEach((letter, i) => {
    if (out.rows[key][letter] !== undefined) {
      throw new Error(`SMC ${key} ${letter} appears twice`);
    }
    out.rows[key][letter] = values[i];
  });
  if (key === "solo") {
    letters.forEach((letter, i) => out.codes.push(smcCode(letter, values[i])));
  }
}

export function buildSmcTable(fixture) {
  const out = { rows: {}, added: {}, codes: [] };
  for (const table of fixture.tables) {
    const [header, ...body] = table.rows;
    if (/SMC letter/i.test(header[0])) {
      for (const [label, value] of body) {
        out.codes.push(
          smcCode(
            label.replace(/^SMC-/, ""),
            readMoney(value, fixture.corrections),
          ),
        );
      }
      continue;
    }
    const letters = header.slice(1).map(smcLetter);
    for (const [label, ...cells] of body) {
      const values = cells.map((c) => readMoney(c, fixture.corrections));
      addSmcRow(out, label, letters, values);
    }
  }
  return {
    effectiveDate: fixture.effectiveDate,
    codes: out.codes,
    dependentRates: { rows: out.rows, added: out.added },
  };
}

function mdy(iso) {
  const [y, m, d] = iso.split("-");
  return `${m}/${d}/${y}`;
}

function replaceBlock(source, name, code) {
  const begin = `// BEGIN GENERATED: ${name}`;
  const end = `// END GENERATED: ${name}`;
  const from = source.indexOf(begin);
  const to = source.indexOf(end);
  if (from === -1 || to === -1 || to < from) {
    throw new Error(`Markers for "${name}" not found`);
  }
  return `${source.slice(0, from)}${begin}\n${code}\n${source.slice(to)}`;
}

async function format(file, source) {
  const options = (await prettier.resolveConfig(file)) ?? {};
  return prettier.format(source, { ...options, filepath: file });
}

export async function generateSources() {
  const pay = buildPayTables(JSON.parse(readFileSync(PAY_FIXTURE, "utf8")));
  const payCode = `export const VA_PAY_RATES_HISTORICAL = ${JSON.stringify(pay)};`;
  const paySource = replaceBlock(
    readFileSync(PAY_FILE, "utf8"),
    "VA pay tables",
    payCode,
  );

  const smcFixture = JSON.parse(readFileSync(SMC_FIXTURE, "utf8"));
  const smc = buildSmcTable(smcFixture);
  const smcYear = Number(smcFixture.effectiveDate.slice(0, 4)) + 1;
  const smcEntry = {
    effectiveDate: mdy(smc.effectiveDate),
    colaIncrease: COLA_PERCENT[smcYear],
    source: smcFixture.source,
    codes: smc.codes,
    dependentRates: smc.dependentRates,
  };
  const smcCode = `const SMC_${smcYear} = ${JSON.stringify(smcEntry)};`;
  const smcSource = replaceBlock(
    readFileSync(SMC_FILE, "utf8"),
    "VA SMC table",
    smcCode,
  );
  return {
    [PAY_FILE]: await format(PAY_FILE, paySource),
    [SMC_FILE]: await format(SMC_FILE, smcSource),
  };
}

async function main() {
  const sources = await generateSources();
  for (const [file, source] of Object.entries(sources)) {
    writeFileSync(file, source);
    process.stdout.write(
      `[generate-va-rates] wrote ${path.relative(ROOT, file)}\n`,
    );
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
