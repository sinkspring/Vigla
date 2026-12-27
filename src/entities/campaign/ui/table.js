import { routeHref } from "../../../shared/routes/route.js";
import { formatMetric } from "../model/format.js";

/** Header row: the text columns, then the metric columns, in order.
 * With `sort`, every header is a sort button; without it, headers are plain text.
 *
 * @param {Array<{key: string, label: string}>} textColumns - e.g. `TEXT_COLUMNS`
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

/** A `buildTable` result as a table element, with the revenue label as its caption; when no rows are left, one message row replaces the rows and the total.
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
  if (table.revenueLabel) {
    element.createCaption().textContent = table.revenueLabel;
  }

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

/** Puts a new table in place of the one on screen. Focus on a sort button or a
 * campaign link moves to the same control in the new table.
 *
 * @param {HTMLTableElement} oldTable - The table on screen
 * @param {HTMLTableElement} newTable - See renderTable
 */
function replaceTable(oldTable, newTable) {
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

export { renderTable, replaceTable };
