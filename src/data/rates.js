import { fetchJson, HttpError } from "./http.js";

const RATES_URL = "https://api.frankfurter.dev/v2/rates";

/** Canonical date strings only; other Temporal input forms are rejected (ADR-014). */
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Whether a value is a `YYYY-MM-DD` calendar date (ADR-014). */
function isIsoDate(value) {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) return false;
  try {
    Temporal.PlainDate.from(value);
    return true;
  } catch {
    return false;
  }
}

/** Builds the `format` error for an unexpected rates answer. */
function formatError(url, message) {
  return new HttpError("format", message, { url });
}

/**
 * Fetches one day's exchange rates from Frankfurter v2.
 *
 * Returns the rate date reported by the API, which can be earlier than the
 * requested date, and one rate per requested quote currency.
 *
 * @param {{ base: string, quotes: Array<string>, date: string }} request - e.g. `{ base: "USD", quotes: ["EUR"], date: "2026-12-18" }`
 * @param {typeof fetch} [fetchFn] - a stand-in in tests, so no network is used
 * @returns {Promise<{ base: string, date: string, rates: Object<string, number> }>}
 * @throws {HttpError} With kind `network`, `status` or `format`
 */
export async function fetchRates(request, fetchFn = fetch) {
  const { base, quotes, date } = request;
  const url = new URL(RATES_URL);
  url.searchParams.set("base", base);
  url.searchParams.set("quotes", quotes.join(","));
  url.searchParams.set("date", date);
  const href = url.toString();

  const data = await fetchJson(href, fetchFn);
  if (!Array.isArray(data) || data.length === 0) {
    throw formatError(href, "The rates answer is not a non-empty list");
  }

  const rates = {};
  let rateDate = null;
  for (const record of data) {
    if (record == null || typeof record !== "object" || Array.isArray(record)) {
      throw formatError(href, "The rates answer has an invalid record");
    }
    if (record.base !== base || !quotes.includes(record.quote)) {
      throw formatError(href, "The rates answer does not match the request");
    }
    if (!isIsoDate(record.date)) {
      throw formatError(href, "The rates answer has an invalid date");
    }
    if (rateDate === null) rateDate = record.date;
    else if (record.date !== rateDate) {
      throw formatError(href, "The rates answer has more than one date");
    }
    if (
      typeof record.rate !== "number" ||
      !Number.isFinite(record.rate) ||
      record.rate <= 0
    ) {
      throw formatError(href, "The rates answer has an invalid rate");
    }
    if (Object.hasOwn(rates, record.quote)) {
      throw formatError(href, "The rates answer repeats a currency");
    }
    rates[record.quote] = record.rate;
  }

  if (quotes.some((quote) => !Object.hasOwn(rates, quote))) {
    throw formatError(href, "The rates answer is missing a requested currency");
  }

  return { base, date: rateDate, rates };
}
