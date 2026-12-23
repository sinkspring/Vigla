import {
  annotatedDates,
  annotationsFor,
} from "../../../entities/annotation/index.js";
import {
  buildTable,
  campaignLabel,
  campaignTableOptions,
  networkOf,
  renderTable,
} from "../../../entities/campaign/index.js";
import { currencyOptions } from "../../../features/currency/index.js";
import { renderUploadReport } from "../../../features/upload-csv/index.js";
import { backLink, screenHeading } from "../../../shared/ui/navigation.js";
import { renderAnnotations } from "./notes.js";

const TEXT_COLUMNS = [{ key: "label", label: "Date" }];

/** Campaign header: back link, name and network.
 *
 * @param {string} id - Campaign id
 * @param {string} label - See campaignLabel
 * @returns {HTMLElement}
 */
function renderCampaignHeader(id, label) {
  const network = document.createElement("p");
  network.textContent = `Network: ${networkOf(id)}`;

  const header = document.createElement("header");
  const currencySlot = document.createElement("div");
  currencySlot.className = "campaign-currency";
  header.append(backLink(), currencySlot, screenHeading(label), network);
  return header;
}

/** The open campaign's daily table with the current currency and rate; days with a note are marked.
 *
 * @param {Object} state - App state; `screen` is a campaign the dataset knows
 * @returns {HTMLTableElement}
 */
function campaignTable(state) {
  const { id } = state.screen;
  const table = buildTable(state.rows, {
    ...campaignTableOptions(state, id),
    ...currencyOptions(state),
  });
  return renderTable(table, {
    textColumns: TEXT_COLUMNS,
    marks: annotatedDates(annotationsFor(state.annotations, id)),
    emptyText: "No data for this campaign",
  });
}

/** Campaign screen: header with network name, one row per day with its notes marked, then the notes.
 *
 * @param {Object} state - App state; `screen` is a campaign the dataset knows
 * @param {HTMLElement} root - Container the screen goes into
 */
function renderCampaign(state, root) {
  const { id } = state.screen;
  const label = campaignLabel(state, id);

  document.title = `${label} · Vigla`;
  const content = [];
  const report = state.uploadReport;
  if (report && (!report.ok || report.accepted === 0)) {
    content.push(renderUploadReport(report));
  }
  content.push(
    renderCampaignHeader(id, label),
    campaignTable(state),
    renderAnnotations(annotationsFor(state.annotations, id), {
      editingId: state.editingId,
      open: state.formOpen,
      corrupted: state.annotationsCorrupted,
      unavailable: state.annotationsUnavailable,
    }),
  );
  root.replaceChildren(...content);
}

export { campaignTable, renderCampaign };
