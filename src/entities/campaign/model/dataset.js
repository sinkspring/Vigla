import { networkOf } from "./metrics.js";

/** The networks present in these rows, sorted by name.
 *
 * @param {Array<Object>} rows - Daily rows
 * @returns {Array<string>}
 */
function networksIn(rows) {
  return [...new Set(rows.map((r) => networkOf(r.campaignId)))].sort();
}

/** Export dates for every network present in these rows.
 *
 * @param {Array<Object>} rows - Daily rows
 * @param {string} exportDate - `"YYYY-MM-DD"`
 * @returns {Object<string, string>} Network → export date
 */
function asOfForRows(rows, exportDate) {
  return Object.fromEntries(
    networksIn(rows).map((network) => [network, exportDate]),
  );
}

/** The later of two `"YYYY-MM-DD"` dates, ignoring a missing one. */
function latestDate(first, second) {
  if (!first) return second;
  if (!second) return first;
  const comparison = Temporal.PlainDate.compare(
    Temporal.PlainDate.from(first),
    Temporal.PlainDate.from(second),
  );
  return comparison >= 0 ? first : second;
}

/** The latest `"YYYY-MM-DD"` among the per-network export dates, or null.
 *
 * @param {Object<string, string> | null} asOf - Network → export date
 * @returns {string | null}
 */
function latestAsOf(asOf) {
  let latest = null;
  for (const date of Object.values(asOf ?? {})) {
    latest = latestDate(latest, date);
  }
  return latest;
}

/** The different `"YYYY-MM-DD"` dates among these rows, earliest first. */
function daysIn(rows) {
  return [...new Set(rows.map((row) => row.date))].sort(
    Temporal.PlainDate.compare,
  );
}

/** The earliest `"YYYY-MM-DD"` date among these rows, or null when there are none.
 *
 * @param {Array<Object>} rows - Daily rows
 * @returns {string | null}
 */
function earliestDate(rows) {
  return daysIn(rows)[0] ?? null;
}

/** The last `"YYYY-MM-DD"` date among these rows, or null when there are none.
 *
 * @param {Array<Object>} rows - Daily rows
 * @returns {string | null}
 */
function lastDate(rows) {
  return daysIn(rows).at(-1) ?? null;
}

export { networksIn, asOfForRows, latestAsOf, earliestDate, lastDate };
