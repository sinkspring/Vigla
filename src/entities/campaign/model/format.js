/** Currencies the dashboard can display (ADR-028). */
const SUPPORTED_CURRENCIES = new Set(["USD", "EUR"]);

const FORMATTERS = {
  // `#,##0`: installs.
  int: new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }),
  // `0.0`: IPM.
  dec1: new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }),
  // `0.0%`: RR, ROAS. style "percent" multiplies by 100 itself, so pass 0.213, not 21.3.
  pct1: new Intl.NumberFormat("en-US", {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }),
  // `0.00%`: payer rate (small numbers like 2.83% need the extra digit).
  pct2: new Intl.NumberFormat("en-US", {
    style: "percent",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }),
};

const MONEY_FORMATTERS = new Map();

/** Returns the formatter for a money format in a supported currency (ADR-028).
 *
 * @param {"money0" | "money2"} format
 * @param {"USD" | "EUR"} currency
 * @returns {Intl.NumberFormat}
 */
function moneyFormatter(format, currency) {
  let formatters = MONEY_FORMATTERS.get(currency);
  if (!formatters) {
    formatters = {
      // `$#,##0`: spend, revenue. Currency defaults to 2 decimals, so both
      // max and min are set; older engines threw a RangeError with only max.
      money0: new Intl.NumberFormat("en-US", {
        style: "currency",
        currency,
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      }),
      // `$0.00`: CPI, CPM, CPPU, ARPU. USD and EUR both default to 2 decimals.
      money2: new Intl.NumberFormat("en-US", { style: "currency", currency }),
    };
    MONEY_FORMATTERS.set(currency, formatters);
  }
  return formatters[format];
}

/** Formats a metric value for display; the only place values are rounded (ADR-015).
 *
 * Returns "—" for null, undefined, NaN and ±Infinity (ADR-011: no denominator, no value).
 * Throws on an unknown format name or a currency outside USD and EUR, so a typo
 * fails loudly instead of showing raw numbers.
 *
 * @param {number | null | undefined} value - Unrounded value
 * @param {"money0" | "money2" | "int" | "dec1" | "pct1" | "pct2"} format - Display format from domain.md
 * @param {"USD" | "EUR"} [currency="USD"] - Display currency; non-money formats are not converted
 * @returns {string} e.g. "$4.02", "€1,235", "21.3%", "—"
 */
function formatMetric(value, format, currency = "USD") {
  if (!SUPPORTED_CURRENCIES.has(currency)) {
    throw new Error(`Unknown currency: ${currency}`);
  }
  const formatter =
    format === "money0" || format === "money2"
      ? moneyFormatter(format, currency)
      : FORMATTERS[format];
  if (!formatter) throw new Error(`Unknown format: ${format}`);
  if (value == null || !Number.isFinite(value)) return "—";
  return formatter.format(value);
}

export { SUPPORTED_CURRENCIES, formatMetric };
