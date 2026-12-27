import { isMatureRow, networkOf, revenueKind } from "./metrics.js";

/** Words for each kind of revenue, in the order the label lists them. */
const KIND_TEXT = {
  iapAndAd: "IAP net + ad",
  iap: "IAP net only",
  ad: "ad only",
  total: "total as reported",
};

/** Says what the revenue of these rows contains. When it differs between rows,
 * each kind names its networks. Rows too young for a window don't count, because
 * the table leaves their revenue out.
 *
 * @param {Array<Object>} rows - The daily rows a table is built from
 * @param {Array<number>} windows - Cohort windows of the table's revenue columns, e.g. `[7]`
 * @param {string | Temporal.PlainDate | Object<string, string>} asOf - Export date per network, or one date for all rows
 * @returns {string | null} e.g. `"Revenue: IAP net + ad"`; null when no row has revenue
 */
function revenueLabel(rows, windows, asOf) {
  const networksByKind = {};
  for (const row of rows) {
    for (const n of windows) {
      const kind = revenueKind(row, n);
      if (kind === null) continue;
      const network = networkOf(row.campaignId);
      if (networksByKind[kind]?.has(network)) continue;
      if (!isMatureRow(row, n, asOf)) continue;
      networksByKind[kind] ??= new Set();
      networksByKind[kind].add(network);
    }
  }

  const kinds = Object.keys(KIND_TEXT).filter((kind) => networksByKind[kind]);
  if (kinds.length === 0) return null;
  if (kinds.length === 1) return `Revenue: ${KIND_TEXT[kinds[0]]}`;

  const parts = kinds.map((kind) => {
    const networks = [...networksByKind[kind]].sort().join(", ");
    return `${KIND_TEXT[kind]} (${networks})`;
  });
  return `Revenue: ${parts.join("; ")}`;
}

export { revenueLabel };
