/**
 * VA Special Monthly Compensation (SMC) rates.
 *
 * 2027 (effective 2026-12-01) is written by scripts/generate-va-rates.mjs from
 * src/__tests__/fixtures/va-smc-2026-12-01.json, which is VA's SMC page as
 * printed. Besides one entry per award for a veteran alone, it holds VA's
 * rows for every dependent mix (dependentRates) so nothing has to be added up.
 * Do not edit it by hand.
 *
 * 2026 (effective 2025-12-01) was generated from KnowVA's published rate
 * tables (S44): see fetch-rate-tables.mjs's header for why only that year
 * was taken. Its codes are keyed by KnowVA's internal numeric code, not the
 * award label alone: the same award abbreviation (e.g. "M") legitimately
 * appears more than once with different rates, reflecting different
 * qualifying statutory bases (see the "notes" footnote letters).
 * getHistoricalSmcRate returns every matching entry for an award rather than
 * picking one. Years are named as in vaPayRatesHistorical.js.
 */

import {
  rateYearForDate,
  getCurrentYearRates,
} from "./vaPayRatesHistorical.js";

// BEGIN GENERATED: VA SMC table
const SMC_2027 = {
  effectiveDate: "12/01/2026",
  colaIncrease: 3.6,
  source:
    "https://www.va.gov/disability/compensation-rates/special-monthly-compensation-rates/",
  codes: [
    { award: "K", basicRate: 144.91, hospitalRate: null, notes: "" },
    { award: "Q", basicRate: 67, hospitalRate: null, notes: "" },
    { award: "L", basicRate: 5077.26, hospitalRate: null, notes: "" },
    { award: "L 1/2", basicRate: 5340, hospitalRate: null, notes: "" },
    { award: "M", basicRate: 5603.26, hospitalRate: null, notes: "" },
    { award: "M 1/2", basicRate: 5988, hospitalRate: null, notes: "" },
    { award: "N", basicRate: 6374.14, hospitalRate: null, notes: "" },
    { award: "N 1/2", basicRate: 6749, hospitalRate: null, notes: "" },
    { award: "O/P", basicRate: 7124.7, hospitalRate: null, notes: "" },
    { award: "R.1", basicRate: 10180.65, hospitalRate: null, notes: "" },
    { award: "R.2/T", basicRate: 11677.45, hospitalRate: null, notes: "" },
    { award: "S", basicRate: 4567.24, hospitalRate: null, notes: "" },
  ],
  dependentRates: {
    rows: {
      solo: {
        L: 5077.26,
        "L 1/2": 5340,
        M: 5603.26,
        "M 1/2": 5988,
        N: 6374.14,
        "N 1/2": 6749,
        "O/P": 7124.7,
        "R.1": 10180.65,
        "R.2/T": 11677.45,
        S: 4567.24,
      },
      spouse: {
        L: 5304.76,
        "L 1/2": 5567.5,
        M: 5830.76,
        "M 1/2": 6215.5,
        N: 6601.64,
        "N 1/2": 6976.5,
        "O/P": 7352.2,
        "R.1": 10408.15,
        "R.2/T": 11904.95,
        S: 4794.74,
      },
      spouse_parents1: {
        L: 5487.34,
        "L 1/2": 5750.08,
        M: 6013.34,
        "M 1/2": 6398.08,
        N: 6784.22,
        "N 1/2": 7159.08,
        "O/P": 7534.78,
        "R.1": 10590.73,
        "R.2/T": 12087.53,
        S: 4977.32,
      },
      spouse_parents2: {
        L: 5669.92,
        "L 1/2": 5932.66,
        M: 6195.92,
        "M 1/2": 6580.66,
        N: 6966.8,
        "N 1/2": 7341.66,
        "O/P": 7717.36,
        "R.1": 10773.31,
        "R.2/T": 12270.11,
        S: 5159.9,
      },
      parents1: {
        L: 5259.84,
        "L 1/2": 5522.58,
        M: 5785.84,
        "M 1/2": 6170.58,
        N: 6556.72,
        "N 1/2": 6931.58,
        "O/P": 7307.28,
        "R.1": 10363.23,
        "R.2/T": 11860.03,
        S: 4749.82,
      },
      parents2: {
        L: 5442.42,
        "L 1/2": 5705.16,
        M: 5968.42,
        "M 1/2": 6353.16,
        N: 6739.3,
        "N 1/2": 7114.16,
        "O/P": 7489.86,
        "R.1": 10545.81,
        "R.2/T": 12042.61,
        S: 4932.4,
      },
      child: {
        L: 5229.4,
        "L 1/2": 5492.14,
        M: 5755.4,
        "M 1/2": 6140.14,
        N: 6526.28,
        "N 1/2": 6901.14,
        "O/P": 7276.84,
        "R.1": 10332.79,
        "R.2/T": 11829.59,
        S: 4719.38,
      },
      child_spouse: {
        L: 5471.36,
        "L 1/2": 5734.1,
        M: 5997.36,
        "M 1/2": 6382.1,
        N: 6768.24,
        "N 1/2": 7143.1,
        "O/P": 7518.8,
        "R.1": 10574.75,
        "R.2/T": 12071.55,
        S: 4961.34,
      },
      child_spouse_parents1: {
        L: 5653.94,
        "L 1/2": 5916.68,
        M: 6179.94,
        "M 1/2": 6564.68,
        N: 6950.82,
        "N 1/2": 7325.68,
        "O/P": 7701.38,
        "R.1": 10757.33,
        "R.2/T": 12254.13,
        S: 5143.92,
      },
      child_spouse_parents2: {
        L: 5836.52,
        "L 1/2": 6099.26,
        M: 6362.52,
        "M 1/2": 6747.26,
        N: 7133.4,
        "N 1/2": 7508.26,
        "O/P": 7883.96,
        "R.1": 10939.91,
        "R.2/T": 12436.71,
        S: 5326.5,
      },
      child_parents1: {
        L: 5411.98,
        "L 1/2": 5674.72,
        M: 5937.98,
        "M 1/2": 6322.72,
        N: 6708.86,
        "N 1/2": 7083.72,
        "O/P": 7459.42,
        "R.1": 10515.37,
        "R.2/T": 12012.17,
        S: 4901.96,
      },
      child_parents2: {
        L: 5594.56,
        "L 1/2": 5857.3,
        M: 6120.56,
        "M 1/2": 6505.3,
        N: 6891.44,
        "N 1/2": 7266.3,
        "O/P": 7642,
        "R.1": 10697.95,
        "R.2/T": 12194.75,
        S: 5084.54,
      },
    },
    added: {
      spouseAidAttendance: 208.66,
      additionalChildUnder18: 113.04,
      additionalChildSchool: 365.14,
    },
  },
};
// END GENERATED: VA SMC table

export const VA_SMC_RATES_HISTORICAL = {
  2027: SMC_2027,
  2026: {
    effectiveDate: "12/01/2025",
    colaIncrease: 2.8,
    publicLaw: "119-42",
    sourceArticle: "2025 COLA Rates",
    codes: [
      { code: 1, award: "K", basicRate: 139.87, hospitalRate: null, notes: "" },
      {
        code: 2,
        award: "2K",
        basicRate: 279.74,
        hospitalRate: null,
        notes: "",
      },
      {
        code: 3,
        award: "L",
        basicRate: 4900.83,
        hospitalRate: 4408.53,
        notes: "a",
      },
      {
        code: 4,
        award: "L+K",
        basicRate: 5040.7,
        hospitalRate: 4548.4,
        notes: "a",
      },
      {
        code: 48,
        award: "S",
        basicRate: 4408.53,
        hospitalRate: null,
        notes: "",
      },
      {
        code: 5,
        award: "L+2K",
        basicRate: 5180.57,
        hospitalRate: 4688.27,
        notes: "a",
      },
      {
        code: 49,
        award: "S+K",
        basicRate: 4548.4,
        hospitalRate: null,
        notes: "",
      },
      {
        code: 6,
        award: "L+3K",
        basicRate: 5320.44,
        hospitalRate: 4828.14,
        notes: "a",
      },
      {
        code: 50,
        award: "S+2K",
        basicRate: 4688.27,
        hospitalRate: null,
        notes: "",
      },
      {
        code: 7,
        award: "M",
        basicRate: 5408.55,
        hospitalRate: 4900.83,
        notes: "c",
      },
      {
        code: 51,
        award: "R(L+R(1)A&A)",
        basicRate: 9826.88,
        hospitalRate: 5408.55,
        notes: "g",
      },
      {
        code: 8,
        award: "M+K",
        basicRate: 5548.42,
        hospitalRate: 5040.7,
        notes: "c",
      },
      {
        code: 52,
        award: "R(L½+R(1)A&A)",
        basicRate: 9826.88,
        hospitalRate: 5780,
        notes: "g",
      },
      {
        code: 9,
        award: "M+2K",
        basicRate: 5688.29,
        hospitalRate: 5180.57,
        notes: "",
      },
      {
        code: 53,
        award: "R(M+R(1)A&A)",
        basicRate: 9826.88,
        hospitalRate: 6152.64,
        notes: "g",
      },
      {
        code: 10,
        award: "M+3K",
        basicRate: 5828.16,
        hospitalRate: 5320.44,
        notes: "c",
      },
      {
        code: 54,
        award: "R(M½+R(1)A&A)",
        basicRate: 9826.88,
        hospitalRate: 6514,
        notes: "g",
      },
      {
        code: 11,
        award: "N",
        basicRate: 6152.64,
        hospitalRate: null,
        notes: "",
      },
      {
        code: 55,
        award: "R(N+R(1)A&A),(N½+R(1)A&A),",
        basicRate: 9826.88,
        hospitalRate: 6877.12,
        notes: "",
      },
      {
        code: 12,
        award: "N+K",
        basicRate: 6292.51,
        hospitalRate: null,
        notes: "",
      },
      {
        code: 13,
        award: "N+2K",
        basicRate: 6432.38,
        hospitalRate: null,
        notes: "",
      },
      {
        code: 56,
        award: "R(L+R(2)A&A)",
        basicRate: 11271.67,
        hospitalRate: 5408.55,
        notes: "g",
      },
      {
        code: 14,
        award: "3K",
        basicRate: 419.61,
        hospitalRate: null,
        notes: "",
      },
      {
        code: 57,
        award: "R(L½+R(2)A&A)",
        basicRate: 11271.67,
        hospitalRate: 5780,
        notes: "g",
      },
      {
        code: 15,
        award: "N+3K",
        basicRate: 6572.25,
        hospitalRate: null,
        notes: "",
      },
      {
        code: 58,
        award: "R(M+R(2)A&A)",
        basicRate: 11271.67,
        hospitalRate: 6152.64,
        notes: "g",
      },
      {
        code: 18,
        award: "L½",
        basicRate: 5154,
        hospitalRate: 4408.53,
        notes: "a",
      },
      {
        code: 59,
        award: "R(M½+R(2)A&A)",
        basicRate: 11271.67,
        hospitalRate: 6514,
        notes: "g",
      },
      {
        code: 19,
        award: "M",
        basicRate: 5408.55,
        hospitalRate: 4408.53,
        notes: "d",
      },
      {
        code: 60,
        award: "R(N+R(2)A&A)(N½+R(2)A&A),",
        basicRate: 11271.67,
        hospitalRate: 6877.12,
        notes: "",
      },
      {
        code: 20,
        award: "M½",
        basicRate: 5780,
        hospitalRate: 4408.53,
        notes: "d",
      },
      {
        code: 21,
        award: "N",
        basicRate: 6152.64,
        hospitalRate: 5408.55,
        notes: "e",
      },
      {
        code: 22,
        award: "N½",
        basicRate: 6514,
        hospitalRate: 5780,
        notes: "e",
      },
      {
        code: 74,
        award: "M+4K",
        basicRate: 5968.03,
        hospitalRate: 5460.31,
        notes: "c",
      },
      {
        code: 24,
        award: "L½+K",
        basicRate: 5293.87,
        hospitalRate: 4548.4,
        notes: "a",
      },
      {
        code: 25,
        award: "M+K",
        basicRate: 5548.42,
        hospitalRate: 4548.4,
        notes: "d",
      },
      {
        code: 75,
        award: "M + 5K",
        basicRate: 6107.9,
        hospitalRate: 5600.18,
        notes: "c",
      },
      {
        code: 26,
        award: "M½+K",
        basicRate: 5919.87,
        hospitalRate: 4548.4,
        notes: "d",
      },
      {
        code: 76,
        award: "M½ + 4K",
        basicRate: 6339.48,
        hospitalRate: 4900.83,
        notes: "b,d",
      },
      {
        code: 27,
        award: "N+K",
        basicRate: 6292.51,
        hospitalRate: 5548.42,
        notes: "e",
      },
      {
        code: 28,
        award: "N½+K",
        basicRate: 6653.87,
        hospitalRate: 5919.87,
        notes: "e",
      },
      {
        code: 77,
        award: "M½ + 5K",
        basicRate: 6479.35,
        hospitalRate: 4900.83,
        notes: "b,d",
      },
      {
        code: 29,
        award: "L½+2K",
        basicRate: 5433.74,
        hospitalRate: 4688.27,
        notes: "a",
      },
      {
        code: 30,
        award: "M+2K",
        basicRate: 5688.29,
        hospitalRate: 4688.27,
        notes: "d",
      },
      {
        code: 78,
        award: "N + 4K",
        basicRate: 6712.12,
        hospitalRate: 5968.03,
        notes: "e",
      },
      {
        code: 31,
        award: "M½+2K",
        basicRate: 6059.74,
        hospitalRate: 4688.27,
        notes: "d",
      },
      {
        code: 79,
        award: "N + 5K",
        basicRate: 6851.99,
        hospitalRate: 6107.9,
        notes: "e",
      },
      {
        code: 80,
        award: "S+4k",
        basicRate: 4900.83,
        hospitalRate: null,
        notes: "b",
      },
      {
        code: 32,
        award: "N+2K",
        basicRate: 6432.38,
        hospitalRate: 5688.29,
        notes: "e",
      },
      {
        code: 81,
        award: "S+5k",
        basicRate: 4900.83,
        hospitalRate: null,
        notes: "b",
      },
      {
        code: 33,
        award: "L½+3K",
        basicRate: 5573.61,
        hospitalRate: 4828.14,
        notes: "a,b",
      },
      {
        code: 82,
        award: "L+4k",
        basicRate: 5460.31,
        hospitalRate: 4900.83,
        notes: "a",
      },
      {
        code: 34,
        award: "M+3K",
        basicRate: 5828.16,
        hospitalRate: 4828.14,
        notes: "b,d",
      },
      {
        code: 83,
        award: "L+5k",
        basicRate: 5600.18,
        hospitalRate: 4900.83,
        notes: "a",
      },
      {
        code: 35,
        award: "M½+3K",
        basicRate: 6199.61,
        hospitalRate: 4828.14,
        notes: "b,d",
      },
      {
        code: 84,
        award: "N + 4K",
        basicRate: 6712.12,
        hospitalRate: null,
        notes: "",
      },
      {
        code: 85,
        award: "N + 5K",
        basicRate: 6851.99,
        hospitalRate: null,
        notes: "",
      },
      {
        code: 36,
        award: "STAT - Q",
        basicRate: 67,
        hospitalRate: null,
        notes: "",
      },
      {
        code: 61,
        award: "T2=T(A/A due to TBI)",
        basicRate: 11271.67,
        hospitalRate: 4408.53,
        notes: "",
      },
      {
        code: 37,
        award: "O",
        basicRate: 6877.12,
        hospitalRate: null,
        notes: "",
      },
      {
        code: 64,
        award: "L 1/2 + 4K",
        basicRate: 5713.48,
        hospitalRate: 4900.83,
        notes: "a,b",
      },
      {
        code: 38,
        award: "N½+2K",
        basicRate: 6793.74,
        hospitalRate: 6059.74,
        notes: "e",
      },
      {
        code: 65,
        award: "L 1/2 + 5K",
        basicRate: 5853.35,
        hospitalRate: 4900.83,
        notes: "a,b",
      },
      {
        code: 39,
        award: "S+3K",
        basicRate: 4828.14,
        hospitalRate: null,
        notes: "",
      },
      {
        code: 43,
        award: "N½+K+R(1)A&A",
        basicRate: 9603.63,
        hospitalRate: 6653.87,
        notes: "",
      },
      {
        code: 44,
        award: "N½+K+R(2)A&A",
        basicRate: 11048.42,
        hospitalRate: 6653.87,
        notes: "",
      },
    ],
  },
};

/**
 * Look up SMC rate entries for a year and award label (e.g. "K", "L", "S").
 * Returns every matching entry, since VA's own table legitimately has
 * multiple entries sharing an award label under different statutory bases.
 * @param {number} year
 * @param {string} award
 * @returns {{year:number, award:string, effectiveDate:string|null, matches:Array<Object>}}
 */
export function getHistoricalSmcRate(year, award) {
  const yearData = VA_SMC_RATES_HISTORICAL[year];
  if (!yearData) {
    return { year, award, effectiveDate: null, matches: [] };
  }
  const needle = String(award).trim().toUpperCase();
  const matches = yearData.codes.filter(
    (c) => c.award.trim().toUpperCase() === needle,
  );
  return { year, award, effectiveDate: yearData.effectiveDate, matches };
}

/**
 * The SMC table year in force on a date: the newest table whose effective
 * date has passed, or the newest table there is.
 * @param {Date} now - Default: today
 * @returns {number}
 */
export function getCurrentSmcYear(now = new Date()) {
  const wanted = rateYearForDate(now);
  const years = Object.keys(VA_SMC_RATES_HISTORICAL)
    .map(Number)
    .sort((a, b) => b - a);
  return years.find((y) => y <= wanted) ?? years.at(-1);
}

/**
 * What SMC-S pays above the 100% rate for a veteran alone, from the tables in
 * force on a date. SMC-S replaces the 100% rate, so this is the gain.
 * @param {Date} now - Default: today
 * @returns {number} dollars and cents
 */
export function getSmcSAboveHundredPercent(now = new Date()) {
  const { matches } = getHistoricalSmcRate(getCurrentSmcYear(now), "S");
  const smcS = Math.round(matches[0].basicRate * 100);
  const hundred = Math.round(getCurrentYearRates(now).rates.solo[100] * 100);
  return (smcS - hundred) / 100;
}

export default VA_SMC_RATES_HISTORICAL;
