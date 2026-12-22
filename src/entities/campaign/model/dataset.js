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

/** The earliest `"YYYY-MM-DD"` date among these rows, or null when there are none.
 *
 * @param {Array<Object>} rows - Daily rows
 * @returns {string | null}
 */
function earliestDate(rows) {
  let earliest = null;
  for (const row of rows) {
    if (
      earliest === null ||
      Temporal.PlainDate.compare(
        Temporal.PlainDate.from(row.date),
        Temporal.PlainDate.from(earliest),
      ) < 0
    ) {
      earliest = row.date;
    }
  }
  return earliest;
}

export { networksIn, asOfForRows, latestAsOf, earliestDate };
