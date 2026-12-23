import {
  campaignLabel,
  earliestDate,
  loaded,
} from "../../entities/campaign/index.js";
import { openScreen } from "./screen.js";

/** Puts the data and status from before an upload back, with the upload's
 * report; the screen and the annotations stay as they are now (ADR-030).
 *
 * @param {Object} state - App state
 * @param {Object} previous - App state from before the upload
 * @param {Object | null} uploadReport - See renderUploadReport; null shows none
 * @returns {Object} A new state
 */
function restoreData(state, previous, uploadReport) {
  return {
    ...state,
    rows: previous.rows,
    campaigns: previous.campaigns,
    asOf: previous.asOf,
    fields: previous.fields,
    source: previous.source,
    load: previous.load,
    parsing: false,
    uploadReport,
  };
}

/** Puts an upload's data and report into the state and starts the date filter
 * at the data's first day. When the data lacks the open campaign, the list
 * opens and the report says why (ADR-030).
 *
 * @param {Object} state - App state
 * @param {Object} data - See mergeUpload
 * @param {Object} uploadReport - See renderUploadReport
 * @returns {Object} A new state
 */
function applyUpload(state, data, uploadReport) {
  const filters = { ...state.view.filters, from: earliestDate(data.rows) };
  const next = {
    ...loaded(state, data),
    view: { ...state.view, filters },
    source: "upload",
    parsing: false,
    uploadReport,
  };
  if (
    next.screen.name !== "campaign" ||
    campaignLabel(next, next.screen.id) !== undefined
  ) {
    return next;
  }
  const notes = [
    ...uploadReport.notes,
    "The campaign you had open is not in this upload.",
  ];
  return {
    ...openScreen(next, { name: "list" }),
    uploadReport: { ...uploadReport, notes },
  };
}

export { restoreData, applyUpload };
