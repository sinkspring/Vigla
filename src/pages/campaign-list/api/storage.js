import {
  defaultView,
  isMetric,
  LAST_DAYS,
} from "../../../entities/campaign/index.js";
import {
  deleteItem,
  isValidId,
  putItem,
  readItems,
  removeCorruptedItems,
} from "../../../shared/api/storage.js";

/** Where saved views live; the key is known only to this module (ADR-023). */
const STORAGE_KEY = "vigla:views";

/** Current stored shape (ADR-023). */
const VERSION = 1;

/** The cohort windows the data has (ADR-002). */
const COHORT_DAYS = [0, 1, 3, 7, 14, 30];

/** @typedef {import("../../../shared/api/storage.js").Store} Store */

/**
 * A view saved under a name.
 *
 * @typedef {Object} SavedView
 * @property {string} id
 * @property {string} name
 * @property {{columns: Object[], sort: Object, filters: Object, search: string}} view - Same shape as `state.view`
 */

/** Whether a value is a plain object: not `null` and not an array. */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Whether a value is a list of strings. */
function isTextList(value) {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

/** Whether a value is a `"YYYY-MM-DD"` date, or `null` for an open end. */
function isDateOrOpen(value) {
  if (value === null) return true;
  if (typeof value !== "string") return false;
  try {
    return Temporal.PlainDate.from(value).toString() === value;
  } catch {
    return false;
  }
}

/** Whether a value is one of the date ranges of ADR-036. */
function isRange(value) {
  switch (value?.kind) {
    case "all":
      return true;
    case "last":
      return LAST_DAYS.includes(value.days);
    case "fixed":
      return isDateOrOpen(value.from) && isDateOrOpen(value.to);
    default:
      return false;
  }
}

/** Whether a value is a column the table can build: a known metric and, when
 * set, a cohort window of ADR-002.
 */
function isColumn(value) {
  return (
    isMetric(value?.metric) &&
    (value.n === undefined || COHORT_DAYS.includes(value.n))
  );
}

/** Whether a value is a sort: a column key and a direction. */
function isSort(value) {
  return (
    typeof value?.column === "string" &&
    ["asc", "desc"].includes(value.direction)
  );
}

/**
 * Turns one stored item, or a view about to be saved, into a clean saved view,
 * or `null` when its `id`, `name` or `view` is invalid or none of its columns
 * is valid (ADR-023). Columns with an unknown metric or window are dropped;
 * other missing or invalid parts of the view get their defaults. The input is
 * not changed.
 *
 * @param {unknown} item
 * @returns {{ savedView: SavedView, columnsDropped: boolean } | null}
 */
function toSavedView(item) {
  if (!isObject(item) || !isObject(item.view) || !isValidId(item.id)) {
    return null;
  }
  if (typeof item.name !== "string" || item.name.trim() === "") return null;

  const defaults = structuredClone(defaultView);
  const { columns, sort, filters, search } = item.view;
  const wanted = Array.isArray(columns) ? columns : defaults.columns;
  const known = wanted.filter(isColumn);
  if (known.length === 0) return null;

  const view = {
    columns: known,
    sort: isSort(sort) ? sort : defaults.sort,
    filters: {
      range: isRange(filters?.range) ? filters.range : defaults.filters.range,
      networks: isTextList(filters?.networks) ? filters.networks : [],
      countries: isTextList(filters?.countries) ? filters.countries : [],
    },
    search: typeof search === "string" ? search : defaults.search,
  };
  return {
    savedView: { id: item.id, name: item.name, view },
    columnsDropped: known.length < wanted.length,
  };
}

/**
 * Lists the saved views in save order (ADR-023). An invalid view is left out
 * and reported through `corrupted`; `columnsDropped` says that a listed view
 * lost a column with an unknown metric or window.
 *
 * @param {Store} store
 * @returns {Promise<{ views: SavedView[], corrupted: boolean, columnsDropped: boolean }>}
 */
async function listViews(store) {
  const { items, corrupted } = readItems(store, STORAGE_KEY);
  const results = items.map(toSavedView);
  const valid = results.filter((result) => result !== null);

  return {
    views: valid.map((result) => result.savedView),
    corrupted: corrupted || valid.length < results.length,
    columnsDropped: valid.some((result) => result.columnsDropped),
  };
}

/**
 * Saves one view, replacing the stored view with the same `id` and appending it
 * otherwise (ADR-022). An invalid view writes nothing (see toSavedView).
 *
 * @param {Store} store
 * @param {SavedView} savedView
 * @returns {Promise<void>}
 */
async function saveView(store, savedView) {
  const result = toSavedView(savedView);
  if (result === null) return;
  putItem(store, STORAGE_KEY, VERSION, result.savedView);
}

/**
 * Deletes the saved view with this `id`; an unknown id changes nothing.
 *
 * @param {Store} store
 * @param {string} id
 * @returns {Promise<void>}
 */
async function deleteView(store, id) {
  deleteItem(store, STORAGE_KEY, VERSION, id);
}

/**
 * Moves every stored item that is not a valid saved view to the corrupt log,
 * then writes only the valid items (ADR-023). A view that only lost some
 * columns is valid and stays as it is stored.
 *
 * @param {Store} store
 * @returns {Promise<void>}
 */
async function removeCorruptedViews(store) {
  removeCorruptedItems(
    store,
    STORAGE_KEY,
    VERSION,
    (item) => toSavedView(item) !== null,
  );
}

export { listViews, saveView, deleteView, removeCorruptedViews };
