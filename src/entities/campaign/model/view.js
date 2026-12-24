import { earliestDate, lastDate, networksIn } from "./dataset.js";
import { matchesName, networkOf } from "./metrics.js";
import { visibleColumns } from "./table.js";

const defaultView = {
  columns: [
    { metric: "spend" },
    { metric: "installs" },
    { metric: "cpi" },
    { metric: "cpm" },
    { metric: "ipm" },
    { metric: "rr", n: 7 },
    { metric: "payerRate", n: 7 },
    { metric: "cppu", n: 7 },
    { metric: "revenue", n: 7 },
    { metric: "roas", n: 7 },
    { metric: "arpu", n: 7 },
  ],
  sort: { column: "spend", direction: "desc" },
  filters: { range: { kind: "all" }, networks: [], countries: [] },
  search: "",
};

const TEXT_COLUMNS = ["label", "network"];

/** The day counts offered for a "last N days" range (ADR-036). */
const LAST_DAYS = [7, 14, 30, 90];

/** Which dates a view covers (ADR-036). A fixed range can have one open end (`null`).
 *
 * @typedef {{kind: "all"} | {kind: "last", days: number} | {kind: "fixed", from: string | null, to: string | null}} DateRange
 */

/** The first and last day a range covers in these rows. The last N days are
 * counted back from the last day that has data, which is one of the N.
 *
 * @param {DateRange} range - `state.view.filters.range`
 * @param {Array<Object>} rows - All daily rows, before filters
 * @returns {{from: string | null, to: string | null}} Both null when there are no rows and the range isn't fixed
 */
function rangeDates(range, rows) {
  if (range.kind === "fixed") return { from: range.from, to: range.to };

  const to = lastDate(rows);
  if (range.kind === "all" || to === null) {
    return { from: earliestDate(rows), to };
  }
  const from = Temporal.PlainDate.from(to).subtract({ days: range.days - 1 });
  return { from: from.toString(), to };
}

/** The range for a choice in the list's date control. "Fixed dates" starts from
 * the dates shown at that moment.
 *
 * @param {string} choice - `"all"`, `"fixed"` or a number of days, e.g. `"30"`
 * @param {{from: string | null, to: string | null}} dates - The shown dates, see rangeDates
 * @returns {DateRange}
 */
function rangeForChoice(choice, dates) {
  if (choice === "all") return { kind: "all" };
  if (choice === "fixed") return { kind: "fixed", ...dates };
  return { kind: "last", days: Number(choice) };
}

/** DailyRow fields of the dataset: the upload's header fields when present, otherwise
 * the keys present in its rows, which is how the sample gets its field list.
 *
 * @param {Object} state - App state: `fields` and `rows`
 * @returns {Array<string>}
 */
function datasetFields(state) {
  if (state.fields) return state.fields;
  return [...new Set(state.rows.flatMap((row) => Object.keys(row)))];
}

/** The current sort when its column is shown for these fields, otherwise the default sort.
 *
 * @param {Object} view - `state.view`
 * @param {Array<string>} fields - DailyRow fields of the dataset
 * @returns {{column: string, direction: "asc" | "desc"}}
 */
function visibleSort(view, fields) {
  const { sort } = view;
  if (TEXT_COLUMNS.includes(sort.column)) return sort;
  const shown = visibleColumns(view.columns, fields).some(
    (column) => column.key === sort.column,
  );
  return shown ? sort : defaultView.sort;
}

/**
 * The sort shown and applied on the campaign list: `state.view.sort` when its
 * column is visible for the dataset fields, otherwise `defaultView.sort`.
 *
 * @param {Object} state - App state
 * @returns {{column: string, direction: "asc" | "desc"}}
 */
function currentSort(state) {
  return visibleSort(state.view, datasetFields(state));
}

/** Turns state into `buildTable` options for the campaign list.
 *
 * The name search becomes a `campaignIds` filter, so the total covers only the found campaigns.
 *
 * @param {Object} state - App state
 * @returns {Object} Options for `buildTable`
 */
function tableOptions(state) {
  const names = new Map(state.campaigns.map((c) => [c.id, c.name]));
  const { search, filters } = state.view;
  const { range, networks, countries } = filters;
  const fields = datasetFields(state);
  const campaignIds = search.trim()
    ? [
        ...new Set([...names.keys(), ...state.rows.map((r) => r.campaignId)]),
      ].filter((id) => matchesName(names.get(id) ?? id, search))
    : undefined;

  return {
    keyFunc: (r) => r.campaignId,
    labelOf: (key) => names.get(key),
    attributes: { network: networkOf },
    asOf: state.asOf,
    columns: state.view.columns,
    fields,
    filters: {
      ...rangeDates(range, state.rows),
      networks,
      countries,
      campaignIds,
    },
    sort: visibleSort(state.view, fields),
  };
}

/** Turns state into `buildTable` options for one campaign's daily table.
 *
 * Every day of the campaign is shown, so of the view's filters only countries apply.
 *
 * @param {Object} state - App state
 * @param {string} id - Campaign id, e.g. `"applovin:5f8a66qb"`
 * @returns {Object} Options for `buildTable`
 */
function campaignTableOptions(state, id) {
  return {
    keyFunc: (r) => r.date,
    asOf: state.asOf,
    columns: state.view.columns,
    fields: datasetFields(state),
    filters: { countries: state.view.filters.countries, campaignIds: [id] },
    sort: { column: "label", direction: "desc" },
  };
}

/** Name shown on a campaign's screen: its name, or its id when only the data rows know it, as in the list.
 *
 * @param {Object} state - App state: `rows`, `campaigns`
 * @param {string} id - Campaign id
 * @returns {string | undefined} undefined when neither the campaigns nor the rows know the id
 */
function campaignLabel(state, id) {
  const name = state.campaigns.find((c) => c.id === id)?.name;
  if (name !== undefined) return name;
  return state.rows.some((r) => r.campaignId === id) ? id : undefined;
}

/** Sort after a click on a column header: the same column flips direction, another one starts with its first direction.
 *
 * @param {{column: string, direction: "asc" | "desc"}} sort - Current `view.sort`
 * @param {string} column - Clicked column key
 * @returns {{column: string, direction: "asc" | "desc"}}
 */
function nextSort(sort, column) {
  if (sort.column === column) {
    return { column, direction: sort.direction === "asc" ? "desc" : "asc" };
  }
  return { column, direction: TEXT_COLUMNS.includes(column) ? "asc" : "desc" };
}

/** Fits the filters to a newly loaded dataset: a selected network the dataset
 * lacks is cleared. The date range stays as it is (ADR-036).
 *
 * @param {Object} state - App state: `rows`, `view`
 * @returns {Object} A new state
 */
function fitFilters(state) {
  const { filters } = state.view;
  const networks = networksIn(state.rows);
  return {
    ...state,
    view: {
      ...state.view,
      filters: {
        ...filters,
        networks: networks.includes(filters.networks[0])
          ? filters.networks
          : [],
      },
    },
  };
}

export {
  defaultView,
  LAST_DAYS,
  rangeDates,
  rangeForChoice,
  currentSort,
  tableOptions,
  campaignTableOptions,
  campaignLabel,
  nextSort,
  fitFilters,
};
