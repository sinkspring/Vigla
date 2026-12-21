import { buildTable } from "../domain/table.js";
import { formatMetric } from "../domain/format.js";
import { networkOf } from "../domain/metrics.js";
import {
  campaignLabel,
  campaignTableOptions,
  currentSort,
  tableOptions,
} from "../state/view.js";
import { routeHref } from "../state/route.js";
import {
  annotatedDates,
  annotationsFor,
  renderAnnotations,
} from "./annotations.js";
import { renderUploadReport } from "./upload.js";

const LIST_TEXT_COLUMNS = [
  { key: "label", label: "Campaigns" },
  { key: "network", label: "Network" },
];

const DAY_TEXT_COLUMNS = [{ key: "label", label: "Date" }];

const LOAD_TEXT = {
  notLoaded: "The data has not loaded yet.",
  loading: "Loading the data…",
  empty: "The data arrived, but it's empty.",
};

/** Header row: the text columns, then the metric columns, in order.
 * With `sort`, every header is a sort button; without it, headers are plain text.
 *
 * @param {Array<{key: string, label: string}>} textColumns - e.g. `LIST_TEXT_COLUMNS`
 * @param {Array<{key: string, label: string}>} columns - `table.columns`
 * @param {{column: string, direction: "asc" | "desc"} | null} sort - `currentSort(state)`, or null for a table with a fixed order
 * @returns {HTMLTableRowElement}
 */
function renderHeader(textColumns, columns, sort) {
  const tr = document.createElement("tr");

  for (const column of [...textColumns, ...columns]) {
    const th = document.createElement("th");
    th.scope = "col";
    tr.append(th);
    if (!sort) {
      th.textContent = column.label;
      continue;
    }

    const button = document.createElement("button");
    button.dataset.key = column.key;
    button.textContent = column.label;
    if (column.key === sort.column) {
      const ascending = sort.direction === "asc";
      th.setAttribute("aria-sort", ascending ? "ascending" : "descending");

      const arrow = document.createElement("span");
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = ascending ? " ▲" : " ▼"; // UX improvement
      button.append(arrow);
    }
    th.append(button);
  }
  return tr;
}

/** A span for screen readers
 *
 * @param {string} text
 * @returns {HTMLSpanElement}
 */
function hiddenText(text) {
  const span = document.createElement("span");
  span.className = "visually-hidden";
  span.textContent = text;
  return span;
}

/** Writes a cell's text and state into `element`, with words for screen readers where the eye reads "*", "—" or an empty cell.
 *
 * @param {HTMLElement} element - A `<td>`
 * @param {{text: string, state: string, coverage: number | null}} cell - A cell of `buildTable`
 */
function fillCell(element, cell) {
  element.dataset.state = cell.state;
  element.textContent = cell.text;
  if (cell.state === "partial") {
    const note = `Based on ${formatMetric(cell.coverage, "pct1")} of spend`;
    element.title = note;
    element.append(hiddenText(` (${note})`));
  }
  if (cell.state === "blank") element.append(hiddenText("Not enough data"));
  if (cell.state === "undefined") {
    element.append(hiddenText(" (not defined: nothing to divide by)"));
  }
}

/** One table row: the label as a row header, the other text columns, then one cell per column, in `columns` order.
 *
 * @param {{key: string, label: string, attributes: Object, cells: Object}} row - A row of `table.rows`, or `table.total`
 * @param {Array<{key: string, label: string}>} textColumns - The first is the label; the others are attribute names
 * @param {Array<{key: string, label: string}>} columns - `table.columns`
 * @param {boolean} [linked] - The label links to the campaign screen; false for the total
 * @param {Set<string>} [marks] - Row keys whose label gets a note marker
 * @returns {HTMLTableRowElement}
 */
function renderRow(row, textColumns, columns, linked = false, marks) {
  const tr = document.createElement("tr");

  const name = document.createElement("th");
  name.scope = "row";
  if (linked) {
    const link = document.createElement("a");
    link.href = routeHref({ name: "campaign", id: row.key });
    link.dataset.id = row.key;
    link.textContent = row.label;
    name.append(link);
  } else {
    name.textContent = row.label;
  }
  if (marks?.has(row.key)) {
    const mark = document.createElement("span");
    mark.className = "annotation-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = " •";
    name.append(mark, hiddenText(" Has a note"));
  }
  tr.append(name);

  // null in the total → empty cell
  for (const { key } of textColumns.slice(1)) {
    const td = document.createElement("td");
    td.className = key;
    td.textContent = row.attributes[key] ?? "";
    tr.append(td);
  }

  for (const column of columns) {
    const td = document.createElement("td");
    fillCell(td, row.cells[column.key]);
    tr.append(td);
  }
  return tr;
}

/** The row shown if filters are too strict / incorrect.
 *
 * @param {number} width - Number of table columns the message spans
 * @param {string} text - e.g. "No campaigns match the filters"
 * @returns {HTMLTableRowElement}
 */
function renderEmptyRow(width, text) {
  const td = document.createElement("td");
  td.colSpan = width;
  td.textContent = text;
  td.dataset.state = "empty";

  const tr = document.createElement("tr");
  tr.append(td);
  return tr;
}

/** A `buildTable` result as a table element; when no rows are left, one message row replaces the rows and the total.
 *
 * @param {Object} table - `buildTable` result
 * @param {Object} options
 * @param {Array<{key: string, label: string}>} options.textColumns - See renderRow
 * @param {{column: string, direction: "asc" | "desc"} | null} [options.sort] - See renderHeader
 * @param {boolean} [options.linked] - Row labels link to the campaign screen
 * @param {Set<string>} [options.marks] - Row keys that get a note marker; see renderRow
 * @param {string} options.emptyText - Message when no rows are left
 * @returns {HTMLTableElement}
 */
function renderTable(
  table,
  { textColumns, sort = null, linked = false, marks, emptyText },
) {
  const thead = document.createElement("thead");
  thead.append(renderHeader(textColumns, table.columns, sort));

  const tbody = document.createElement("tbody");
  const element = document.createElement("table");
  element.append(thead, tbody);

  // An empty total adds nothing to the message, so there is no footer
  if (table.rows.length === 0) {
    const width = textColumns.length + table.columns.length;
    tbody.append(renderEmptyRow(width, emptyText));
  } else {
    tbody.append(
      ...table.rows.map((row) =>
        renderRow(row, textColumns, table.columns, linked, marks),
      ),
    );

    const tfoot = document.createElement("tfoot");
    tfoot.append(renderRow(table.total, textColumns, table.columns));
    element.append(tfoot);
  }
  return element;
}

/** A link back to the campaign list.
 *
 * @returns {HTMLAnchorElement}
 */
function backLink() {
  const arrow = document.createElement("span");
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = "← ";

  const link = document.createElement("a");
  link.href = routeHref({ name: "list" });
  link.append(arrow, "All campaigns");
  return link;
}

/** A screen heading that focus can move to after navigation.
 *
 * @param {string} text
 * @returns {HTMLHeadingElement}
 */
function screenHeading(text) {
  const heading = document.createElement("h2");
  heading.tabIndex = -1;
  heading.textContent = text;
  return heading;
}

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

/** Currency and rate for `buildTable`; only loaded rates can switch from USD (ADR-028). */
function currencyOptions(state) {
  const rate = state.rate?.rates.EUR;
  if (
    state.rates.status !== "loaded" ||
    state.currency !== "EUR" ||
    rate == null
  ) {
    return { currency: "USD", rate: null };
  }
  return { currency: "EUR", rate };
}

/** One campaign's daily table element with the current currency and rate. */
function campaignTableElement(state, id, annotations) {
  const table = buildTable(state.rows, {
    ...campaignTableOptions(state, id),
    ...currencyOptions(state),
  });
  return renderTable(table, {
    textColumns: DAY_TEXT_COLUMNS,
    marks: annotatedDates(annotations),
    emptyText: "No data for this campaign",
  });
}

/** Campaign screen: header with network name, one row per day with its notes marked, then the notes; not found when nothing knows the id.
 *
 * @param {Object} state - App state: `annotations`, `annotationsCorrupted` plus what the table needs
 * @param {HTMLElement} root - Container the screen goes into
 */
function renderCampaign(state, root) {
  const { id } = state.screen;
  const label = campaignLabel(state, id);
  if (label === undefined) {
    renderNotFound(root);
    return;
  }

  const annotations = annotationsFor(state.annotations, id);
  document.title = `${label} · Vigla`;
  const content = [];
  const report = state.uploadReport;
  if (report && (!report.ok || report.accepted === 0)) {
    content.push(renderUploadReport(report));
  }
  content.push(
    renderCampaignHeader(id, label),
    campaignTableElement(state, id, annotations),
    renderAnnotations(annotations, {
      editingId: state.editingId,
      open: state.formOpen,
      corrupted: state.annotationsCorrupted,
    }),
  );
  root.replaceChildren(...content);
}

/** Not-found screen, for an unknown address or campaign id.
 *
 * @param {HTMLElement} root - Container the screen goes into
 */
function renderNotFound(root) {
  const text = document.createElement("p");
  text.textContent = "There is no campaign at this address.";

  document.title = "Not found · Vigla";
  root.replaceChildren(screenHeading("Not found"), text, backLink());
}

/** List table element with the current currency and rate. */
function listTableElement(state) {
  const table = buildTable(state.rows, {
    ...tableOptions(state),
    ...currencyOptions(state),
  });
  return renderTable(table, {
    textColumns: LIST_TEXT_COLUMNS,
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
  content.push(listTableElement(state));
  root.replaceChildren(...content);
}

/** Replaces only the current list or campaign table after a rates or currency change, keeping focus inside it.
 *
 * @param {Object} state - App state
 * @param {HTMLElement} root - Container holding the current screen
 */
export function updateTable(state, root) {
  const oldTable = root.querySelector("table");
  if (!oldTable) return;

  let newTable;
  if (state.screen.name === "campaign") {
    const { id } = state.screen;
    if (campaignLabel(state, id) === undefined) return;
    newTable = campaignTableElement(
      state,
      id,
      annotationsFor(state.annotations, id),
    );
  } else if (state.screen.name === "list") {
    newTable = listTableElement(state);
  } else {
    return;
  }

  const active = document.activeElement;
  let focusTarget = null;
  if (active != null && oldTable.contains(active)) {
    if (active.dataset.key != null) {
      focusTarget = [...newTable.querySelectorAll("button[data-key]")].find(
        (button) => button.dataset.key === active.dataset.key,
      );
    } else if (active.dataset.id != null) {
      focusTarget = [...newTable.querySelectorAll("a[data-id]")].find(
        (link) => link.dataset.id === active.dataset.id,
      );
    }
  }
  oldTable.replaceWith(newTable);
  focusTarget?.focus();
}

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

/** Renders the screen of `state.screen` into `root`
 *
 * A load status other than `loaded` replaces every screen, so a campaign deep
 * link waits for the data instead of showing Not found. On `failed` and `empty`,
 * an upload report is shown below the load view.
 *
 * @param {Object} state - App state: `load`, `rates`, `rate`, `currency`, `rows`, `campaigns`, `asOf`, `view`, `screen`, `annotations`, `annotationsCorrupted`, `uploadReport`
 * @param {HTMLElement} root - Container the screen goes into
 */
export function render(state, root) {
  const status = state.load.status;
  if (state.screen.name === "notFound") renderNotFound(root);
  else if (status !== "loaded") {
    renderLoad(state.load, root, state.parsing);
    if (state.uploadReport && (status === "failed" || status === "empty")) {
      root.append(renderUploadReport(state.uploadReport));
    }
  } else if (state.screen.name === "campaign") renderCampaign(state, root);
  else renderList(state, root);
}
