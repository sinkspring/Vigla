import { asOfForRows, isMature } from "../../../entities/campaign/index.ts";
import { mergeRows } from "./import.js";

/** The upload's rows with cohort values that aren't final on its export date
 * emptied and named in `unfinished`. The table doesn't show them, and a later
 * upload moves the network's export date forward, which would make them look final.
 */
function markUnfinished(rows, fields, exportDate) {
  const cohortFields = fields.filter((field) => /D\d+$/.test(field));
  const unfinishedByDate = new Map();

  return rows.map((row) => {
    let unfinished = unfinishedByDate.get(row.date);
    if (!unfinished) {
      unfinished = cohortFields.filter((field) => {
        const n = Number(/\d+$/.exec(field)[0]);
        return !isMature(row.date, n, exportDate);
      });
      unfinishedByDate.set(row.date, unfinished);
    }
    if (unfinished.length === 0) return row;

    const result = { ...row, unfinished };
    for (const field of unfinished) result[field] = null;
    return result;
  });
}

/** The fields of both datasets, keeping the first dataset's order. */
function mergeFields(current, incoming) {
  return [...new Set([...current, ...incoming])];
}

/** Adds or updates the upload's campaigns by id; a newer name replaces the old one. */
function mergeCampaigns(current, incoming) {
  const byId = new Map(current.map((c) => [c.id, c]));
  for (const campaign of incoming) byId.set(campaign.id, campaign);
  return [...byId.values()];
}

/** The dataset after an upload. The first upload replaces the sample; later
 * ones merge by row key and column, and only the networks in the file get the new export
 * date.
 *
 * @param {Object} previous - App state before the upload: `source`, `rows`, `campaigns`, `fields`, `asOf`
 * @param {{rows: Array<Object>, campaigns: Array<Object>, fields: Array<string>}} dataset - From importCsv
 * @param {string} exportDate - `"YYYY-MM-DD"`
 * @returns {{rows: Array<Object>, campaigns: Array<Object>, fields: Array<string>, asOf: Object<string, string>}}
 */
function mergeUpload(previous, dataset, exportDate) {
  const asOf = asOfForRows(dataset.rows, exportDate);
  const current =
    previous.source === "sample"
      ? { rows: [], campaigns: [], fields: [], asOf: {} }
      : previous;
  const rows = markUnfinished(dataset.rows, dataset.fields, exportDate);
  return {
    rows: mergeRows(current.rows, rows, dataset.fields).rows,
    campaigns: mergeCampaigns(current.campaigns, dataset.campaigns),
    fields: mergeFields(current.fields ?? [], dataset.fields),
    asOf: { ...current.asOf, ...asOf },
  };
}

export { mergeUpload };
