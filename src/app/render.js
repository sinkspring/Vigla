import { replaceTable } from "../entities/campaign/index.js";
import { renderUploadReport } from "../features/upload-csv/index.js";
import { listTable, renderList } from "../pages/campaign-list/index.js";
import { campaignTable, renderCampaign } from "../pages/campaign/index.js";
import { renderNotFound } from "../pages/not-found/index.js";
import { shownScreen } from "./store/screen.js";

const LOAD_TEXT = {
  notLoaded: "The data has not loaded yet.",
  loading: "Loading the data…",
  empty: "The data arrived, but it's empty.",
};

/** One view for every status before or instead of the table: nothing loaded,
 * loading, loaded but empty, or failed with the reason and a Retry button.
 *
 * @param {{status: string, error: string | null}} load - `state.load`
 * @param {HTMLElement} root - Container the view goes into
 * @param {boolean} [parsing] - Show "Parsing…" while an upload is parsed
 */
function renderLoad(load, root, parsing = false) {
  const message = document.createElement("p");
  message.textContent =
    load.status === "failed"
      ? load.error
      : parsing
        ? "Parsing…"
        : LOAD_TEXT[load.status];

  const view = document.createElement("div");
  view.className = "load-view";
  view.append(message);

  if (load.status === "failed") {
    const retry = document.createElement("button");
    retry.type = "button";
    retry.dataset.action = "retry";
    retry.className = "load-retry";
    retry.textContent = "Retry";
    view.append(retry);
  }

  document.title = "Vigla - UA Dashboard";
  root.replaceChildren(view);
}

/** Replaces only the current list or campaign table after a rates or currency change, keeping focus inside it.
 *
 * @param {Object} state - App state
 * @param {HTMLElement} root - Container holding the current screen
 */
function updateTable(state, root) {
  const oldTable = root.querySelector("table");
  if (!oldTable) return;

  const screen = shownScreen(state);
  if (screen === "campaign") replaceTable(oldTable, campaignTable(state));
  else if (screen === "list") replaceTable(oldTable, listTable(state));
}

/** Renders the screen `shownScreen` picks into `root`. On `failed` and `empty`,
 * an upload report is shown below the load view.
 *
 * @param {Object} state - App state
 * @param {HTMLElement} root - Container the screen goes into
 */
function render(state, root) {
  const screen = shownScreen(state);
  if (screen === "notFound") renderNotFound(root);
  else if (screen === "campaign") renderCampaign(state, root);
  else if (screen === "list") renderList(state, root);
  else {
    const { status } = state.load;
    renderLoad(state.load, root, state.parsing);
    if (state.uploadReport && (status === "failed" || status === "empty")) {
      root.append(renderUploadReport(state.uploadReport));
    }
  }
}

export { updateTable, render };
