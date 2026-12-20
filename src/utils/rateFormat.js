/**
 * How the rate screens write money and the table's date.
 */

const USD = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Money as $2,362.30, always with cents. Anything that is not a number is $0.00. */
export const formatMoney = (amount) => {
  const value = Number(amount);
  return USD.format(Number.isFinite(value) ? value : 0);
};

const USD_WHOLE = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** Money already rounded to whole dollars, as $4,932,541. */
export const formatWholeDollars = (amount) => {
  const value = Number(amount);
  return USD_WHOLE.format(Number.isFinite(value) ? value : 0);
};

const DATE_LOCALES = {
  en: "en-US",
  es: "es",
  tl: "tl",
  vi: "vi",
  ko: "ko",
};

/** A table's ISO effective date ("2026-12-01") in the reader's language. */
export const formatRateDate = (isoDate, language = "en") => {
  const [year, month, day] = String(isoDate).split("-").map(Number);
  return new Intl.DateTimeFormat(DATE_LOCALES[language] ?? "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
};
