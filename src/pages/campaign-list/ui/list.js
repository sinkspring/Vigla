import {
  buildTable,
  currentSort,
  renderTable,
  tableOptions,
} from "../../../entities/campaign/index.js";
import { currencyOptions } from "../../../features/currency/index.js";
import { renderUploadReport } from "../../../features/upload-csv/index.js";

const TEXT_COLUMNS = [
  { key: "label", label: "Campaigns" },
  { key: "network", label: "Network" },
];

/** The campaign list's table with the current currency and rate.
 *
 * @param {Object} state - App state
 * @returns {HTMLTableElement}
 */
function listTable(state) {
  const table = buildTable(state.rows, {
    ...tableOptions(state),
    ...currencyOptions(state),
  });
  return renderTable(table, {
    textColumns: TEXT_COLUMNS,
    sort: currentSort(state),
    linked: true,
    emptyText: "No campaigns match the filters",
  });
}

/** Renders the upload report, when there is one, and the campaign table into `root`
 *
 * @param {Object} state - App state: `rows`, `campaigns`, `asOf`, `view`, `uploadReport`
 * @param {HTMLElement} root - Container the table goes into
 */
function renderList(state, root) {
  document.title = "Vigla - UA Dashboard";
  const content = [];
  if (state.uploadReport) content.push(renderUploadReport(state.uploadReport));
  content.push(listTable(state));
  root.replaceChildren(...content);
}

export { listTable, renderList };
