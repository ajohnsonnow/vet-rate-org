/**
 * The app's compensation tables against VA's own published tables.
 *
 * The two fixtures were read from va.gov (current and past-rates pages, and
 * the special monthly compensation page). Every cell the app holds must equal
 * the cell VA prints, and no year or cell may be missing.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { VA_PAY_RATES_HISTORICAL } from "../../data/vaPayRatesHistorical";
import {
  VA_SMC_RATES_HISTORICAL,
  getHistoricalSmcRate,
  getCurrentSmcYear,
} from "../../data/vaSmcRatesHistorical";
import {
  buildPayTables,
  buildSmcTable,
  generateSources,
  PAY_ADDED_KEYS,
} from "../../../scripts/generate-va-rates.mjs";

const readFixture = (name) =>
  JSON.parse(
    readFileSync(path.join(process.cwd(), "src/__tests__/fixtures", name)),
  );
const PAY_FIXTURE = readFixture("va-rates-2018-2027.json");
const SMC_FIXTURE = readFixture("va-smc-2026-12-01.json");

const PERCENTS = [30, 40, 50, 60, 70, 80, 90, 100];
const YEARS = Object.keys(PAY_FIXTURE);

describe("pay tables equal VA's tables cell by cell", () => {
  it("holds exactly the years in VA's tables, 2018 to 2027", () => {
    expect(Object.keys(VA_PAY_RATES_HISTORICAL)).toEqual(YEARS);
    expect(YEARS[0]).toBe("2018");
    expect(YEARS.at(-1)).toBe("2027");
  });

  it.each(YEARS)("%s: every row, every rating, to the cent", (year) => {
    const table = VA_PAY_RATES_HISTORICAL[year].rates;
    const vaRates = PAY_FIXTURE[year].rates;
    expect(Object.keys(vaRates)).toHaveLength(15);
    for (const [key, vaRow] of Object.entries(vaRates)) {
      for (const [percent, amount] of Object.entries(vaRow)) {
        expect(table[key]?.[percent], `${year} ${key} ${percent}%`).toBe(
          amount,
        );
      }
      const held = Object.keys(table[key]).filter((p) => Number(p) !== 0);
      expect(held.sort()).toEqual(Object.keys(vaRow).sort());
    }
    expect(Object.keys(table).sort()).toEqual(Object.keys(vaRates).sort());
    expect(table.solo[0]).toBe(0);
  });

  it.each(YEARS)("%s: effective date is December 1 of the year before", (y) => {
    const { effectiveDate } = VA_PAY_RATES_HISTORICAL[y];
    expect(effectiveDate).toBe(`${Number(y) - 1}-12-01`);
    expect(PAY_FIXTURE[y].effectiveText).toBe(`December 1, ${Number(y) - 1}`);
  });

  it("the generator reproduces the committed table exactly", () => {
    expect(buildPayTables(PAY_FIXTURE)).toEqual(VA_PAY_RATES_HISTORICAL);
  });

  it("2027 rates are the ones VA lists from December 1, 2026", () => {
    const { rates, effectiveDate, colaIncrease } =
      VA_PAY_RATES_HISTORICAL[2027];
    expect(effectiveDate).toBe("2026-12-01");
    expect(colaIncrease).toBeCloseTo(3.6, 2);
    expect(rates.solo[100]).toBeCloseTo(4080.37, 2);
    expect(rates.solo[10]).toBeCloseTo(186.92, 2);
    expect(rates.solo[20]).toBe(369.5);
    expect(rates.child_spouse[100]).toBeCloseTo(4474.47, 2);
    expect(rates.additionalChildSchool[100]).toBeCloseTo(365.14, 2);
  });

  it("2020 to 2025 carry VA's figures, not the earlier hand-entered ones", () => {
    expect(VA_PAY_RATES_HISTORICAL[2025].rates.solo[20]).toBeCloseTo(346.95, 2);
    expect(VA_PAY_RATES_HISTORICAL[2025].rates.solo[60]).toBeCloseTo(
      1395.93,
      2,
    );
    const r2020 = VA_PAY_RATES_HISTORICAL[2020].rates;
    expect(Math.round((r2020.spouse[40] - r2020.solo[40]) * 100)).toBe(6900);
  });
});

describe("the percent change between tables is VA's COLA", () => {
  it.each(YEARS.slice(1))("%s", (year) => {
    const before = PAY_FIXTURE[Number(year) - 1].rates.solo[100];
    const now = PAY_FIXTURE[year].rates.solo[100];
    const change = (now / before - 1) * 100;
    expect(
      Math.abs(change - VA_PAY_RATES_HISTORICAL[year].colaIncrease),
    ).toBeLessThan(0.06);
  });
});

/*
 * VA's own 2019 page prints two cells wrongly. At 80, 90 and 100 percent
 * the "1 child and 1 parent" row holds what two parents would add, and the
 * "1 child and 2 parents" row repeats the "2 parents" row without the child.
 * The app keeps what VA prints; this test pins every such cell so a new
 * inconsistency anywhere else in the tables fails.
 */
describe("VA's tables are internally consistent", () => {
  const VA_PRINTED_INCONSISTENCIES = new Set([
    "2019 child_parents1 80",
    "2019 child_parents1 90",
    "2019 child_parents1 100",
    "2019 child_parents2 80",
    "2019 child_parents2 90",
    "2019 child_parents2 100",
  ]);
  const cents = (n) => Math.round(n * 100);

  it("a parent adds the same amount in every mix, within a dollar of rounding", () => {
    const found = new Set();
    const mixes = [
      ["parents", "solo"],
      ["spouse_parents", "spouse"],
      ["child_parents", "child"],
      ["child_spouse_parents", "child_spouse"],
    ];
    for (const year of YEARS) {
      const r = VA_PAY_RATES_HISTORICAL[year].rates;
      for (const p of PERCENTS) {
        for (const count of [1, 2]) {
          const step = ([parentsRow, withoutRow]) =>
            cents(r[`${parentsRow}${count}`][p]) - cents(r[withoutRow][p]);
          const reference = step(mixes[0]);
          for (const mix of mixes.slice(1)) {
            if (Math.abs(step(mix) - reference) > 101) {
              found.add(`${year} ${mix[0]}${count} ${p}`);
            }
          }
        }
      }
    }
    expect([...found].sort()).toEqual([...VA_PRINTED_INCONSISTENCIES].sort());
  });

  it("the three added amounts exist at every rating in every year", () => {
    for (const year of YEARS) {
      for (const key of PAY_ADDED_KEYS) {
        expect(Object.keys(VA_PAY_RATES_HISTORICAL[year].rates[key])).toEqual(
          PERCENTS.map(String),
        );
      }
    }
  });
});

const ROW_KEY_BY_LABEL = [
  ["Veteran alone", "solo"],
  ["With spouse(no parents or children)", "spouse"],
  ["With spouse and 1 parent", "spouse_parents1"],
  ["With spouse and 2 parents", "spouse_parents2"],
  ["With 1 parent(no spouse or children)", "parents1"],
  ["With 2 parents(no spouse or children)", "parents2"],
  ["Veteran with 1 child", "child"],
  ["With 1 child and spouse", "child_spouse"],
  ["With 1 child, spouse, and 1 parent", "child_spouse_parents1"],
  ["With 1 child, spouse, and 2 parents", "child_spouse_parents2"],
  ["With 1 child and 1 parent", "child_parents1"],
  ["With 1 child and 2 parents", "child_parents2"],
];
const ADDED_KEY_BY_LABEL = [
  [/additional child under/i, "additionalChildUnder18"],
  [/additional child over/i, "additionalChildSchool"],
  [/aid and attendance/i, "spouseAidAttendance"],
];

const smcMoney = (printed) => {
  const fix = SMC_FIXTURE.corrections.find((c) => c.printed === printed);
  return fix ? fix.value : Number(printed.replaceAll(",", ""));
};
const letterOf = (heading) =>
  heading.replace(/^SMC-/, "").replace("(in U.S. $)", "").trim();

// Checks the two cells VA prints as a letter list (K and Q). Returns the count.
function checkLetterTable(body) {
  for (const [label, value] of body) {
    const found = getHistoricalSmcRate(2027, label.replace("SMC-", ""));
    expect(found.matches).toHaveLength(1);
    expect(found.matches[0].basicRate).toBeCloseTo(smcMoney(value), 2);
  }
  return body.length;
}

// Checks one row of a table with a column for each letter. Returns the count.
function checkRow(table, letters, label, values) {
  const added = ADDED_KEY_BY_LABEL.find(([re]) => re.test(label))?.[1];
  if (added) {
    for (const v of values) {
      expect(table.dependentRates.added[added]).toBeCloseTo(smcMoney(v), 2);
    }
    return values.length;
  }
  const key = ROW_KEY_BY_LABEL.find(([start]) =>
    label.replace(" (", "(").startsWith(start),
  )?.[1];
  expect(key, label).toBeDefined();
  letters.forEach((letter, i) => {
    expect(
      table.dependentRates.rows[key][letter],
      `${key} ${letter}`,
    ).toBeCloseTo(smcMoney(values[i]), 2);
  });
  return letters.length;
}

describe("SMC tables", () => {
  const table = VA_SMC_RATES_HISTORICAL[2027];

  it("2027 (effective 2026-12-01): every cell VA prints", () => {
    expect(table.effectiveDate).toBe("12/01/2026");
    let cells = 0;
    for (const t of SMC_FIXTURE.tables) {
      const [header, ...body] = t.rows;
      if (/SMC letter/.test(header[0])) {
        cells += checkLetterTable(body);
        continue;
      }
      const letters = header.slice(1).map(letterOf);
      for (const [label, ...values] of body) {
        cells += checkRow(table, letters, label, values);
      }
    }
    // K and Q; four basic tables of 6 rows x 5 letters; added amounts of
    // 1, 1, 3 and 3 rows x 5 letters.
    expect(cells).toBe(2 + 4 * 30 + (1 + 1 + 3 + 3) * 5);
  });

  it("the generator reproduces the committed SMC table", () => {
    const built = buildSmcTable(SMC_FIXTURE);
    expect(built.codes).toEqual(table.codes);
    expect(built.dependentRates).toEqual(table.dependentRates);
  });

  it("K is 144.91, Q is 67.00 and the typo on VA's page reads 10,332.79", () => {
    expect(getHistoricalSmcRate(2027, "K").matches[0].basicRate).toBeCloseTo(
      144.91,
      2,
    );
    expect(getHistoricalSmcRate(2027, "Q").matches[0].basicRate).toBe(67);
    expect(table.dependentRates.rows.child["R.1"]).toBeCloseTo(10332.79, 2);
  });

  it("every dependent row adds the same amount to every letter", () => {
    const { rows } = table.dependentRates;
    for (const [key, row] of Object.entries(rows)) {
      if (key === "solo") continue;
      const steps = new Set(
        Object.keys(row).map((letter) =>
          Math.round((row[letter] - rows.solo[letter]) * 100),
        ),
      );
      expect([...steps], key).toHaveLength(1);
    }
  });

  it("old SMC years still work", () => {
    expect(getHistoricalSmcRate(2026, "K").matches[0].basicRate).toBeCloseTo(
      139.87,
      2,
    );
    expect(getHistoricalSmcRate(2026, "L").matches[0].basicRate).toBeCloseTo(
      4900.83,
      2,
    );
    expect(getHistoricalSmcRate(2026, "K").effectiveDate).toBe("12/01/2025");
    expect(getHistoricalSmcRate(2019, "K").matches).toEqual([]);
  });

  it("the table in force follows the date", () => {
    expect(getCurrentSmcYear(new Date(2026, 10, 30))).toBe(2026);
    expect(getCurrentSmcYear(new Date(2026, 11, 1))).toBe(2027);
    expect(getCurrentSmcYear(new Date(2031, 5, 1))).toBe(2027);
  });
});

describe("running the generator leaves the committed tables unchanged", () => {
  it("its output equals both data files byte for byte", async () => {
    const sources = await generateSources();
    const files = Object.keys(sources);
    expect(files.map((f) => path.basename(f)).sort()).toEqual([
      "vaPayRatesHistorical.js",
      "vaSmcRatesHistorical.js",
    ]);
    for (const [file, source] of Object.entries(sources)) {
      expect(readFileSync(file, "utf8") === source, path.basename(file)).toBe(
        true,
      );
    }
  });
});
