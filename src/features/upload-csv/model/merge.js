import { asOfForRows } from "../../../entities/campaign/index.js";
import { mergeRows } from "./import.js";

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
 * ones merge by row key, and only the networks in the file get the new export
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
  return {
    rows: mergeRows(current.rows, dataset.rows).rows,
    campaigns: mergeCampaigns(current.campaigns, dataset.campaigns),
    fields: mergeFields(current.fields ?? [], dataset.fields),
    asOf: { ...current.asOf, ...asOf },
  };
}

export { mergeUpload };
