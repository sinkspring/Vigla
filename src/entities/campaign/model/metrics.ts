import { storeFee, vatOf } from "./net-rates.ts";
import type { DailyRow } from "./row.ts";

type NumberNull = number | null;

/**
 * Sums over the rows that pass one slice's filters (ADR-012).
 *
 * @typedef {Object} Slice
 * @property {number | null} sum - Σ of the slice's own field; always null in `all`
 * @property {number | null} spend - Σ spend of the passing rows
 * @property {number | null} installs - Σ installs of the passing rows
 * @property {number | null} coverage - Slice spend ÷ group spend, from 0 to 1;
 *   null when the group spend is 0 or missing
 */

/**
 * Result of {@link aggregate}: one slice per kind of metric input.
 *
 * @typedef {Object} Aggregate
 * @property {Slice} all - Every row (spend, installs, CPI)
 * @property {Slice} impressions - Rows with impressions (CPM, IPM)
 * @property {Slice} retained - Mature rows with `retainedDn`
 * @property {Slice} payers - Mature rows with `payersDn`
 * @property {Slice} revenue - Mature rows with revenue for day n
 */

/** Adds up one numeric value across rows, read by a function.
 *
 * Skips null and undefined values (missing data is not treated as 0).
 * Returns null if no row has a value, including empty input,
 * so "no data" stays distinguishable from a real 0.
 *
 * @template T
 * @param {Array<T>} rows - Rows of any shape
 * @param {(row: T) => number | null | undefined} valueOf - Returns the value of one row,
 *   e.g. `(row) => revenueD(row, 7)`
 * @returns {number | null} Sum of all non-null values, or null if there are none
 */
function sumByFunc(rows, valueOf) {
  let sum = 0;
  let hasValue = false;
  for (const row of rows) {
    const value = valueOf(row);
    if (value != null) {
      sum += value;
      hasValue = true;
    }
  }
  return hasValue ? sum : null;
}

/** Adds up one numeric field across rows. See {@link sumByFunc} for the null rules.
 *
 * @param {Array<DailyRow>} rows - Data rows
 * @param {string} field - Name of the field to sum, e.g. `spend`
 * @returns {number | null} Sum of all non-null values, or null if there are none
 */
function sumBy(rows: DailyRow[], field: string): NumberNull {
  return sumByFunc(rows, (row) => row[field]);
}

/** Divides numerator by denominator. Returns null when the denominator is 0, or when either value is null or undefined (ADR-011). */
function safeDivide(
  numerator: NumberNull,
  denominator: NumberNull,
): NumberNull {
  if (denominator === 0 || denominator == null || numerator == null)
    return null;
  return numerator / denominator;
}

/** Splits rows into groups by a key.
 *
 * @param {Array<Object>} rows - Data rows;
 * @param {(row: Object) => string} keyFunc - Returns the group key for a row, e.g. `(row) => row.campaignId`
 * @returns {Object<string, Array<Object>>} Null-prototype object: key → rows, in original order
 */
function groupBy(rows, keyFunc) {
  return Object.groupBy(rows, keyFunc);
}

/** Last install day that is mature, by window and export date, filled by {@link isMature}. */
const lastMatureDates = new Map();

/** Whether a cohort is old enough for day-n metrics: `date + n ≤ asOf` (ADR-003).
 *
 * This runs for every row, so `asOf − n` is worked out once per window and export
 * date, and dates are compared as strings: `"YYYY-MM-DD"` sorts by date.
 *
 * @param {string} date - Install date of the cohort (the row's date), `"YYYY-MM-DD"`
 * @param {number} n - Cohort window in days, e.g. 7 for D7
 * @param {string | Temporal.PlainDate} asOf - Last day the upload's revenue covers
 * @returns {boolean}
 */
function isMature(date, n, asOf) {
  const key = `${asOf} ${n}`;
  let lastMature = lastMatureDates.get(key);
  if (lastMature === undefined) {
    lastMature = Temporal.PlainDate.from(asOf).subtract({ days: n }).toString();
    lastMatureDates.set(key, lastMature);
  }
  return date <= lastMature;
}

/** What the day-n revenue of one row is made of (domain.md, "Revenue per row").
 *
 * A reported total is used when there is no IAP revenue, even next to ad revenue,
 * because ad revenue alone would leave out the rest of the total. When the IAP or
 * ad part wasn't final in its file, the other part alone isn't the row's revenue;
 * the same goes for ad revenue next to a total that wasn't final.
 *
 * @param {Object} row - One daily row
 * @param {number} n - Cohort window in days, e.g. 7 for D7
 * @returns {"iapAndAd" | "iap" | "total" | "ad" | null} null when the row has no revenue for that window
 */
function revenueKind(row, n) {
  const hasIap = row[`iapRevD${n}`] != null;
  const hasAd = row[`adRevD${n}`] != null;
  if (hasIap && hasAd) return "iapAndAd";

  const hasTotal = row[`revD${n}`] != null;
  const isUnfinished = (field) => row.unfinished?.includes(`${field}${n}`);
  if (isUnfinished("iapRevD") || isUnfinished("adRevD")) {
    return hasTotal ? "total" : null;
  }

  if (hasIap) return "iap";
  if (hasTotal) return "total";
  return hasAd && !isUnfinished("revD") ? "ad" : null;
}

/** Revenue of one row for day-n cohort. IAP revenue is net of the store fee and
 * VAT (ADR-005); ad revenue and a reported total are used as they are.
 *
 * Returns null when the row has no revenue for that window (immature or not tracked, ADR-006).
 *
 * @param {Object} row - One daily row
 * @param {number} n - Cohort window in days, e.g. 7 for D7
 * @returns {number | null}
 */
function revenueD(row: DailyRow, n: number): NumberNull | undefined {
  const kind = revenueKind(row, n);
  if (kind === null) return null;
  if (kind === "total") return row[`revD${n}`];
  if (kind === "ad") return row[`adRevD${n}`];

  const fee = storeFee(row.country, row.date);
  const netIap = (row[`iapRevD${n}`] * (1 - fee)) / (1 + vatOf(row.country));
  return kind === "iap" ? netIap : netIap + row[`adRevD${n}`];
}

/** Network of a campaign: the part of its id before the colon
 *
 * @param campaignId - e.g. `"applovin:5f8a66qb"`
 * @returns e.g. `"applovin"`
 */
function networkOf(campaignId: string): string {
  return campaignId.split(":")[0] ?? campaignId;
}

/** Keeps the rows that pass the screen filters (install dates, network, country, campaign).
 *
 * Every filter is optional (missing or empty filter keeps all rows), except `campaignIds`: missing keeps all rows, an empty array keeps none
 *
 * @param {Array<Object>} rows - Daily rows (domain.md, `DailyRow`)
 * @param {Object} [filters]
 * @param {string | Temporal.PlainDate} [filters.from] - First install date, inclusive
 * @param {string | Temporal.PlainDate} [filters.to] - Last install date, inclusive
 * @param {Array<string>} [filters.networks] - e.g. `["unity", "meta"]`; read from `campaignId` (ADR-004)
 * @param {Array<string>} [filters.countries] - ISO alpha-2 codes, e.g. `["US"]`
 * @param {Array<string>} [filters.campaignIds] - e.g. the campaigns a name search found
 * @returns {Array<Object>}
 */
function filterRows(rows, { from, to, networks, countries, campaignIds } = {}) {
  const fromDate = from == null ? null : Temporal.PlainDate.from(from);
  const toDate = to == null ? null : Temporal.PlainDate.from(to);

  return rows.filter((row) => {
    const date = Temporal.PlainDate.from(row.date);
    if (fromDate && Temporal.PlainDate.compare(date, fromDate) < 0)
      return false;
    if (toDate && Temporal.PlainDate.compare(date, toDate) > 0) return false;
    if (networks?.length && !networks.includes(networkOf(row.campaignId)))
      return false;
    if (countries?.length && !countries.includes(row.country)) return false;
    if (campaignIds && !campaignIds.includes(row.campaignId)) return false;
    return true;
  });
}

/** Whether a campaign name contains the search query, ignoring case and spaces around the query.
 *
 * @param name - Campaign name, e.g. `"DE_Puzzle_Android"`
 * @param query - Search text as typed, e.g. `"  puzzle "`
 * @returns true for an empty query
 */
function matchesName(name: string, query: string): boolean {
  return name.toLowerCase().includes(query.trim().toLowerCase());
}

/** Last day the export for a row's network covers. A plain date applies to
 * every row (the sample and tests); a per-network map picks the row's network.
 *
 * @param {Object} row - One daily row
 * @param {string | Temporal.PlainDate | Object<string, string>} asOf
 * @returns {string | Temporal.PlainDate | null}
 */
function asOfForRow(row: DailyRow, asOf) {
  if (typeof asOf === "string" || asOf instanceof Temporal.PlainDate) {
    return asOf;
  }
  return asOf?.[networkOf(row.campaignId)] ?? null;
}

/** Sums one group of rows into slices, one per kind of metric input,
 * each with its own coverage (ADR-012).
 *
 * @param {Array<DailyRow>} rows - Rows of one group
 * @param {number} n - Cohort window in days, e.g. 7 for D7
 * @param {string | Temporal.PlainDate | Object<string, string>} asOf - Export date per network, or one date for all rows
 * @returns {Aggregate}
 */
function aggregate(rows, n, asOf) {
  const totalSpend = sumBy(rows, "spend");
  const mature = rows.filter((row) => {
    const cutoff = asOfForRow(row, asOf);
    return cutoff != null && isMature(row.date, n, cutoff);
  });

  const totals = (passing) => {
    const spend = sumBy(passing, "spend");
    return {
      spend,
      installs: sumBy(passing, "installs"),
      coverage: totalSpend
        ? safeDivide(spend ?? 0, totalSpend)
        : safeDivide(passing.length, rows.length),
    };
  };

  const slice = (list, valueOf) => {
    const passing = [];
    const values = [];
    for (const row of list) {
      const value = valueOf(row);
      if (value != null) {
        passing.push(row);
        values.push(value);
      }
    }
    return { sum: sumByFunc(values, (value) => value), ...totals(passing) };
  };

  return {
    all: { sum: null, ...totals(rows) },
    impressions: slice(rows, (row) => row.impressions),
    retained: slice(mature, (row) => row[`retainedD${n}`]),
    payers: slice(mature, (row) => row[`payersD${n}`]),
    revenue: slice(mature, (row) => revenueD(row, n)),
  };
}

/** Cost per install. Returns null when `installs` is 0, null or undefined.
 *
 * @param spend - Total spend for the group
 * @param installs - Total installs for the group
 */
function cpi(spend: NumberNull, installs: NumberNull): NumberNull {
  return safeDivide(spend, installs);
}

/** Cost per mille (1000 impressions). Returns null when `impressions` is 0, null or undefined.
 *
 * @param spend - Total spend for the group
 * @param impressions - Total impressions for the group
 */
function cpm(spend: NumberNull, impressions: NumberNull): NumberNull {
  const perImpression = safeDivide(spend, impressions);
  return perImpression === null ? null : perImpression * 1000;
}

/** Installs per mille (1000 impressions). Returns null when `impressions` is 0, null or undefined.
 *
 * @param installs - Total installs for the group
 * @param impressions - Total impressions for the group
 */
function ipm(installs: NumberNull, impressions: NumberNull): NumberNull {
  const perImpression = safeDivide(installs, impressions);
  return perImpression === null ? null : perImpression * 1000;
}

/** Retention rate on day n: `retainedDn / installs`. Returns null when `installs` is 0, null or undefined.
 *
 * @param retained - Total users active on day n, mature rows only
 * @param installs - Total installs of the same rows
 * @returns Share from 0 to 1, e.g. 0.3 for 30%
 */
function retentionRate(retained: NumberNull, installs: NumberNull): NumberNull {
  return safeDivide(retained, installs);
}

/** Payer rate by day n: `payersDn / installs`. Returns null when `installs` is 0, null or undefined.
 *
 * @param payers - Total payers in days 0…n, mature rows only
 * @param installs - Total installs of the same rows
 * @returns Share from 0 to 1
 */
function payerRate(payers: NumberNull, installs: NumberNull): NumberNull {
  return safeDivide(payers, installs);
}

/** Cost per paying user by day n: `spend / payersDn`. Returns null when `payers` is 0, null or undefined.
 *
 * @param spend - Total spend of the rows that have payers
 * @param payers - Total payers by day n
 */
function cppu(spend: NumberNull, payers: NumberNull): NumberNull {
  return safeDivide(spend, payers);
}

/** Revenue by day n (additive, so no division). Turns undefined into null so every metric has the same "no data" value (ADR-006).
 *
 * @param total - Σ revenueD over mature rows
 */
function revenue(total: NumberNull | undefined): NumberNull {
  return total ?? null;
}

/** Return on ad spend by day n: `revenueDn / spend`. Returns null when `spend` is 0, null or undefined.
 *
 * @param revenueTotal - Σ revenueD over mature rows
 * @param spend - Spend of the same rows (see ADR-003)
 * @returns Ratio, e.g. 0.2167 for 21.67%
 */
function roas(revenueTotal: NumberNull, spend: NumberNull): NumberNull {
  return safeDivide(revenueTotal, spend);
}

/** Average revenue per user by day n: `revenueDn / installs`. Returns null when `installs` is 0, null or undefined.
 *
 * @param revenueTotal - Σ revenueD over mature rows
 * @param installs - Installs of the same rows
 */
function arpu(revenueTotal: NumberNull, installs: NumberNull): NumberNull {
  return safeDivide(revenueTotal, installs);
}

export {
  sumBy,
  sumByFunc,
  safeDivide,
  groupBy,
  isMature,
  revenueD,
  networkOf,
  filterRows,
  matchesName,
  aggregate,
  cpi,
  cpm,
  ipm,
  retentionRate,
  payerRate,
  cppu,
  revenue,
  roas,
  arpu,
};
