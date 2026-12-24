import "./styles.css";
// Before the other imports, so the error banner works while they load
import { logExpected } from "./errors.js";
import {
  deleteAnnotation,
  listAnnotations,
  removeCorruptedAnnotations,
  saveAnnotation,
  validateAnnotation,
  withDefaults,
} from "../entities/annotation/index.js";
import {
  currentSort,
  defaultView,
  failed,
  fetchSample,
  fitFilters,
  latestAsOf,
  loaded,
  networksIn,
  nextSort,
  rangeDates,
  rangeForChoice,
  startLoading,
} from "../entities/campaign/index.js";
import {
  currencyControls,
  fetchRates,
  fillCurrency,
  placeCurrency,
  ratesFailed,
  ratesLoaded,
  refocusCurrency,
  startRatesLoading,
} from "../features/currency/index.js";
import {
  exportDateProblem,
  failedReport,
  fileProblem,
  focusUploadReport,
  importInParts,
  mergeUpload,
  SOURCES,
  uploadReport,
} from "../features/upload-csv/index.js";
import {
  deleteView,
  fillFilters,
  focusView,
  listViews,
  openNameDialog,
  readName,
  removeCorruptedViews,
  renderViews,
  saveView,
} from "../pages/campaign-list/index.js";
import {
  closeForm,
  focusNotes,
  noteFromForm,
  openForm,
  putNote,
  readDraft,
  removeNote,
  showErrors,
  showStorageProblem,
  showWarnings,
} from "../pages/campaign/index.js";
import { HttpError } from "../shared/api/http.js";
import { debounce } from "../shared/lib/debounce.js";
import { createStore } from "../shared/lib/store.js";
import { parseRoute, routeHref } from "../shared/routes/route.js";
import { render, updateTable } from "./render.js";
import { openScreen, shownControls } from "./store/screen.js";
import { initialState } from "./store/state.js";
import { applyUpload, restoreData } from "./store/upload.js";

/** State fields that change only the currency block and the numbers in the table. */
const CURRENCY_FIELDS = ["currency", "rate", "rates"];

const store = createStore(
  initialState(await readStoredNotes(), await readStoredViews()),
);

const table = document.querySelector("#mainContainer");
const filterBlock = document.querySelector('search[data-screen="list"]');
const filterControls = {
  network: document.querySelector("#networkFilter"),
  range: document.querySelector("#dateRange"),
  from: document.querySelector("#fromDate"),
  to: document.querySelector("#toDate"),
};
const searchInput = document.querySelector("#nameSearch");
const viewsBlock = document.querySelector("#savedViews");
const viewsList = document.querySelector("#viewsList");
const resetButton = viewsBlock.querySelector('[data-action="reset"]');
const viewsProblem = document.querySelector("#viewsProblem");
const viewDialog = document.querySelector("#viewDialog");
const currency = {
  block: document.querySelector("#currencyControls"),
  select: document.querySelector("#currency"),
  note: document.querySelector("#ratesNote"),
  home: document.querySelector("#currencySlot"),
};
const uploadBlock = document.querySelector(".upload");
const csvSource = document.querySelector("#csvSource");
const exportDateInput = document.querySelector("#exportDate");
const csvInput = document.querySelector("#csvFile");

let exportDateEdited = false;
let currencyWasFocused = false;
let ratesRequestId = 0;
let renamedViewId = null;

searchInput.value = store.getState().view.search;
csvSource.replaceChildren(
  ...SOURCES.map((source) => new Option(source.label, source.value)),
);
refreshDefaultExportDate();
store.subscribe(draw);

// Drawing

/** Draws the page after every state change. A change to the currency fields alone
 * redraws only the table, so the rest of the screen keeps its focus and input.
 * An update that changes no field redraws the screen: pressing Edit again on the
 * note being edited resets the form.
 */
function draw(state, previous) {
  const changed = Object.keys(state).filter(
    (field) => state[field] !== previous[field],
  );
  const onlyCurrency =
    changed.length > 0 &&
    changed.every((field) => CURRENCY_FIELDS.includes(field));
  if (onlyCurrency) renderRates(state);
  else renderScreen(state);
}

/** Shows the controls that belong to the current screen and renders the screen. */
function renderScreen(state) {
  const shown = shownControls(state);
  filterBlock.hidden = !shown.filters;
  viewsBlock.hidden = !shown.filters;
  uploadBlock.hidden = !shown.upload;
  renderCurrency(state);
  renderViews(state, viewsList);
  resetButton.disabled = !savedViewById(state.appliedViewId);
  render(state, table);
  settleCurrency(state);
}

/** Updates the currency controls and, when data is loaded, only the table. */
function renderRates(state) {
  renderCurrency(state);
  if (state.load.status === "loaded") updateTable(state, table);
  settleCurrency(state);
}

/** Updates the currency block's visibility, selector and note. */
function renderCurrency(state) {
  currency.block.hidden = !shownControls(state).currency;
  fillCurrency(currency, currencyControls(state));
}

/** Puts the currency block where the drawn screen has room for it, and returns
 * focus to the selector after a rates request if it was focused when disabled.
 */
function settleCurrency(state) {
  placeCurrency(currency, table);
  if (currencyWasFocused && state.rates.status !== "loading") {
    currencyWasFocused = false;
    refocusCurrency(currency);
  }
}

/** Sets the export-date cap to today and its default when the manager has
 * not chosen another date. Keeps a chosen date across uploads.
 */
function refreshDefaultExportDate() {
  const today = Temporal.Now.plainDateISO().toString();
  exportDateInput.max = today;
  if (!exportDateEdited) exportDateInput.value = today;
}

// Loading data and rates

/** Loads the sample into the state: at startup, and again when Retry is pressed
 * after a failure.
 */
async function loadSample() {
  store.setState(startLoading);
  let sample;
  try {
    sample = await fetchSample();
  } catch (error) {
    store.setState((state) => failed(state, error));
    logExpected(error, HttpError);
    return;
  }
  showNewData((state) => loaded(state, sample));
}

/** Shows new data: puts it into the state with the filters fitted to it, fills
 * the filter controls and requests its rates. The data, the filters and the
 * `loading` rates status go in one `setState`, so the table isn't built for each.
 *
 * @param {(state: Object) => Object} addData - Returns the state with the new data
 */
function showNewData(addData) {
  store.setState((previous) => {
    const next = fitFilters(addData(previous));
    return latestAsOf(next.asOf) ? startRatesLoading(next) : next;
  });
  showFilters();
  loadRates();
}

/** Writes the state's filters into the filter controls. */
function showFilters() {
  const { rows, view, asOf } = store.getState();
  fillFilters(
    filterControls,
    networksIn(rows),
    view.filters,
    shownDates(),
    latestAsOf(asOf),
  );
}

/** The dates the current range covers. */
function shownDates() {
  const { rows, view } = store.getState();
  return rangeDates(view.filters.range, rows);
}

/** Fetches USD→EUR rates for the current export date; a late or older answer is
 * ignored. The caller has already set the rates status to `loading`.
 */
function loadRates() {
  const date = latestAsOf(store.getState().asOf);
  if (!date) return;
  const requestId = ++ratesRequestId;

  const isCurrent = () =>
    requestId === ratesRequestId && latestAsOf(store.getState().asOf) === date;

  fetchRates({ base: "USD", quotes: ["EUR"], date }).then(
    (rate) => {
      if (!isCurrent()) return;
      store.setState((state) => ({ ...ratesLoaded(state), rate }));
    },
    (error) => {
      if (isCurrent()) {
        store.setState((state) => ({
          ...ratesFailed(state, error),
          currency: "USD",
        }));
      }
      logExpected(error, HttpError);
    },
  );
}

// Uploading

/** Reads the chosen CSV file, imports it and merges it into the current data.
 * A file-level problem or a file with no accepted rows keeps the current data
 * and shows the report. A bug before the new data is ready keeps the current data
 * too, without a report.
 */
async function uploadCsv(file, source, exportDate) {
  const previous = store.getState();
  const dateProblem = exportDateProblem(
    exportDate,
    Temporal.Now.plainDateISO(),
  );
  if (dateProblem) {
    keepPreviousData(previous, failedReport([dateProblem]));
    csvInput.value = "";
    return;
  }
  store.setState((state) => ({ ...startLoading(state), parsing: false }));

  let data;
  let report;
  try {
    let text;
    try {
      text = await file.text();
    } catch {
      const problem = fileProblem("The file could not be read.");
      keepPreviousData(previous, failedReport([problem]));
      return;
    }

    store.setState({ parsing: true });
    const result = await importInParts(text, source);

    report = uploadReport(result, exportDate);
    if (!report.ok || report.accepted === 0) {
      keepPreviousData(previous, report);
      return;
    }
    data = mergeUpload(previous, result.dataset, exportDate);
  } catch (error) {
    store.setState((state) => restoreData(state, previous, null));
    throw error;
  } finally {
    csvInput.value = "";
    refreshDefaultExportDate();
  }
  showUpload(data, report);
}

/** Shows the data from before the upload again, with the upload's report. */
function keepPreviousData(previous, report) {
  store.setState((state) => restoreData(state, previous, report));
  focusUploadReport(table);
}

/** Shows the data after a successful upload; the address follows when the open
 * campaign is gone and the list replaces it.
 */
function showUpload(data, report) {
  const before = store.getState().screen;
  showNewData((state) => applyUpload(state, data, report));
  const { screen } = store.getState();
  if (screen !== before) history.replaceState(null, "", routeHref(screen));
  focusUploadReport(table);
}

// Notes

/** Reads the saved notes at startup. When the browser's storage is full or
 * blocked, the app starts without them.
 */
async function readStoredNotes() {
  try {
    return await listAnnotations(window.localStorage);
  } catch (error) {
    logExpected(error, DOMException);
    return { annotations: [], corrupted: false, unavailable: true };
  }
}

/** Runs one change of the stored notes. When the storage is full or blocked, it
 * says so in the notes section.
 *
 * @param {(storage: Storage) => Promise<void>} change
 * @param {string} problem - What did not happen, e.g. `"The note was not saved"`
 * @returns {Promise<boolean>} Whether the change was stored
 */
async function changeStoredNotes(change, problem) {
  try {
    await change(window.localStorage);
    return true;
  } catch (error) {
    logExpected(error, DOMException);
    showStorageProblem(
      table,
      `${problem}: the browser's storage is full or blocked.`,
    );
    return false;
  }
}

/** Saves the form's annotation: creates one with a new id, or updates the
 * edited one. It goes to storage first and to the state after that (ADR-034).
 * The change listener has already shown a warning under each field that
 * `withDefaults` resets (ADR-021).
 */
async function saveFormAnnotation(form) {
  const draft = readDraft(form);
  const { errors, warnings } = validateAnnotation(draft);
  showErrors(form, errors);
  if (Object.keys(errors).length > 0) return;

  const values = withDefaults(draft, warnings);
  const note = noteFromForm(store.getState(), values, {
    id: crypto.randomUUID(),
    createdAt: Temporal.Now.instant().toString(),
  });
  const saved = await changeStoredNotes(
    (storage) => saveAnnotation(storage, note),
    "The note was not saved",
  );
  if (!saved) return;
  store.setState((state) => closeForm(putNote(state, note)));
  focusNotes(table);
}

/** Add, edit, cancel, delete or remove corrupted notes from the notes section.
 * Delete asks first.
 *
 * @param {string} action - `"create"`, `"edit"`, `"cancel"`, `"delete"` or
 * `"remove-corrupted"`
 * @param {string} [id] - The annotation an Edit button belongs to
 * @returns {Promise<void>}
 */
async function runAnnotationAction(action, id) {
  if (action === "create") store.setState((state) => openForm(state));
  else if (action === "edit") store.setState((state) => openForm(state, id));
  else if (action === "cancel") store.setState(closeForm);
  else if (action === "delete") {
    if (!window.confirm("Delete this note?")) return;
    const { editingId } = store.getState();
    const deleted = await changeStoredNotes(
      (storage) => deleteAnnotation(storage, editingId),
      "The note was not deleted",
    );
    if (!deleted) return;
    store.setState((state) => closeForm(removeNote(state, editingId)));
  } else if (action === "remove-corrupted") {
    if (!window.confirm("Remove corrupted notes?")) return;
    const removed = await changeStoredNotes(
      removeCorruptedAnnotations,
      "The corrupted notes were not removed",
    );
    if (!removed) return;
    store.setState({ annotationsCorrupted: false });
  }
  focusNotes(table);
}

// Saved views

/** Reads the saved views at startup. When the browser's storage is full or
 * blocked, the app starts without them.
 */
async function readStoredViews() {
  try {
    return await listViews(window.localStorage);
  } catch (error) {
    logExpected(error, DOMException);
    return {
      views: [],
      corrupted: false,
      columnsDropped: false,
      unavailable: true,
    };
  }
}

/** Runs one change of the stored views and reads them back, so the state gets
 * what was stored (ADR-034). When the storage is full or blocked, it says so.
 *
 * @param {(storage: Storage) => Promise<void>} change
 * @param {string} problem - What did not happen, e.g. `"The view was not saved"`
 * @param {HTMLElement} place - Where the problem is shown
 * @returns {Promise<Object | null>} The new `state.savedViews`, or null when the change was not stored
 */
async function changeStoredViews(change, problem, place) {
  viewsProblem.textContent = "";
  try {
    await change(window.localStorage);
    return await listViews(window.localStorage);
  } catch (error) {
    logExpected(error, DOMException);
    place.textContent = `${problem}: the browser's storage is full or blocked.`;
    return null;
  }
}

/** The saved view with this id. */
function savedViewById(id) {
  return store.getState().savedViews.views.find((view) => view.id === id);
}

/** Shows a copy of a view, so later changes don't reach the original.
 *
 * @param {Object} original - A saved view's `view`, or `defaultView`
 * @param {string | null} appliedViewId - The saved view it belongs to
 */
function showView(original, appliedViewId) {
  const view = structuredClone(original);
  store.setState((state) => fitFilters({ ...state, view, appliedViewId }));
  showFilters();
  searchInput.value = view.search;
}

/** Saves the name from the dialog: renames the view being renamed, or saves the
 * current view, which is then the applied view. Saving under a name that is
 * already used replaces that view after a question; renaming to it is refused.
 */
async function saveNamedView() {
  const name = readName(viewDialog);
  if (name === "") return;

  const { view, appliedViewId, savedViews: current } = store.getState();
  const problem = viewDialog.querySelector('[role="alert"]');
  problem.textContent = "";
  const sameNames = current.views.filter(
    (other) => other.name === name && other.id !== renamedViewId,
  );
  // Views saved before names had to differ: the applied one is the one meant
  const sameName =
    sameNames.find((other) => other.id === appliedViewId) ?? sameNames[0];
  if (sameName && renamedViewId) {
    problem.textContent = "Another view already has this name.";
    return;
  }
  if (
    sameName &&
    !window.confirm(`Replace the view "${name}" with the current one?`)
  ) {
    return;
  }

  const savedView = renamedViewId
    ? { ...savedViewById(renamedViewId), name }
    : { id: sameName?.id ?? crypto.randomUUID(), name, view };
  const savedViews = await changeStoredViews(
    (storage) => saveView(storage, savedView),
    "The view was not saved",
    problem,
  );
  if (!savedViews) return;
  store.setState({
    savedViews,
    appliedViewId: renamedViewId ? appliedViewId : savedView.id,
  });
  viewDialog.close();
  focusView(viewsList, savedView.id);
}

/** Saves the current view into the applied one, under the same id and name. When
 * the data lacks the view's network, the app cleared that filter itself (see
 * fitFilters), so it asks before the filter is lost.
 */
async function updateView() {
  changeSearch();
  const { appliedViewId, view, rows } = store.getState();
  const applied = savedViewById(appliedViewId);
  const [network] = applied.view.filters.networks;
  if (
    network &&
    view.filters.networks.length === 0 &&
    !networksIn(rows).includes(network) &&
    !window.confirm(
      `This data has no ${network} campaigns, so the view's network filter was cleared. Update "${applied.name}" without it?`,
    )
  ) {
    return;
  }

  const savedView = { ...applied, view };
  const savedViews = await changeStoredViews(
    (storage) => saveView(storage, savedView),
    "The view was not updated",
    viewsProblem,
  );
  if (!savedViews) return;
  store.setState({ savedViews });
  focusView(viewsList, appliedViewId);
}

/** Save, apply, reset, update, rename, delete or remove corrupted views from the views block.
 * Delete and remove ask first.
 *
 * @param {string} action - `"save"`, `"apply"`, `"reset"`, `"update"`, `"rename"`,
 * `"delete"` or `"remove-corrupted"`
 * @param {string} [id] - The view the button belongs to
 * @returns {Promise<void>}
 */
async function runViewAction(action, id) {
  if (action === "apply") {
    showView(savedViewById(id).view, id);
    focusView(viewsList, id);
  } else if (action === "reset") {
    showView(defaultView, null);
    viewsBlock.querySelector('button[data-action="save"]').focus();
  } else if (action === "update") await updateView();
  else if (action === "save") {
    renamedViewId = null;
    changeSearch();
    openNameDialog(viewDialog, "Save view", "");
  } else if (action === "rename") {
    renamedViewId = id;
    openNameDialog(viewDialog, "Rename view", savedViewById(id).name);
  } else if (action === "delete") {
    if (!window.confirm(`Delete the view "${savedViewById(id).name}"?`)) return;
    const savedViews = await changeStoredViews(
      (storage) => deleteView(storage, id),
      "The view was not deleted",
      viewsProblem,
    );
    if (!savedViews) return;
    store.setState({ savedViews });
    viewsBlock.querySelector('button[data-action="save"]').focus();
  } else if (action === "remove-corrupted") {
    if (!window.confirm("Remove corrupted views?")) return;
    const savedViews = await changeStoredViews(
      removeCorruptedViews,
      "The corrupted views were not removed",
      viewsProblem,
    );
    if (!savedViews) return;
    store.setState({ savedViews });
    viewsBlock.querySelector('button[data-action="save"]').focus();
  }
}

// Navigation

/** Opens the screen the address names. */
function navigate() {
  const route = parseRoute(location.hash);
  store.setState((state) => openScreen(state, route));
}

// Events

/** Changes some of the list's filters; the others stay. */
function changeFilters(changes) {
  store.setState(({ view }) => ({
    view: { ...view, filters: { ...view.filters, ...changes } },
  }));
}

/** Puts the typed search into the state, unless it is already there: a view was
 * applied or saved before the debounce ran.
 */
function changeSearch() {
  const search = searchInput.value;
  if (search === store.getState().view.search) return;
  store.setState(({ view }) => ({ view: { ...view, search } }));
}

/** Switches to fixed dates with one of them changed. The date inputs aren't
 * filled again: that would erase a date the user is still typing. A year longer
 * than four digits, which Safari may let through, puts the previous date back.
 *
 * @param {HTMLInputElement} input
 * @param {"from" | "to"} end - The end of the range the input sets
 */
function changeDate(input, end) {
  const dates = shownDates();
  if (input.value.length > "YYYY-MM-DD".length) {
    input.value = dates[end] ?? "";
    return;
  }
  const range = { kind: "fixed", ...dates, [end]: input.value || null };
  changeFilters({ range });
  filterControls.range.value = "fixed";
}

filterControls.network.addEventListener("change", (event) => {
  const { value } = event.target;
  changeFilters({ networks: value ? [value] : [] });
});

filterControls.range.addEventListener("change", (event) => {
  changeFilters({ range: rangeForChoice(event.target.value, shownDates()) });
  showFilters();
});

filterControls.from.addEventListener("change", (event) => {
  changeDate(event.target, "from");
});

filterControls.to.addEventListener("change", (event) => {
  changeDate(event.target, "to");
});

searchInput.addEventListener("input", debounce(changeSearch, 500));

viewsBlock.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (button) runViewAction(button.dataset.action, button.dataset.id);
});

viewDialog.addEventListener("submit", (event) => {
  event.preventDefault();
  saveNamedView();
});

viewDialog
  .querySelector('button[data-action="cancel"]')
  .addEventListener("click", () => viewDialog.close());

currency.select.addEventListener("change", (event) => {
  const { value } = event.target;
  if (store.getState().rates.status === "loaded") {
    store.setState({ currency: value });
  } else {
    // Read before drawing: the selector loses focus once it is disabled
    currencyWasFocused = document.activeElement === currency.select;
    store.setState((state) => ({
      ...startRatesLoading(state),
      currency: value,
    }));
    loadRates();
  }
});

exportDateInput.addEventListener("input", () => {
  exportDateEdited = true;
});
exportDateInput.addEventListener("focus", refreshDefaultExportDate);

csvInput.addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (file) {
    refreshDefaultExportDate();
    uploadCsv(file, csvSource.value, exportDateInput.value);
  }
});

// Focus goes to the new heading, or back to the campaign's link
window.addEventListener("hashchange", () => {
  const previous = store.getState().screen;
  viewDialog.close();
  navigate();
  if (store.getState().screen.name === "list") {
    const links = table.querySelectorAll("a[data-id]");
    [...links].find((a) => a.dataset.id === previous.id)?.focus();
  } else {
    const heading =
      table.querySelector("header h2") ?? table.querySelector("h2");
    heading?.focus();
  }
});

table.addEventListener("change", (event) => {
  const form = event.target.form;
  if (!form) return;
  const { warnings } = validateAnnotation(readDraft(form));
  showWarnings(form, warnings);
});

table.addEventListener("submit", (event) => {
  event.preventDefault();
  saveFormAnnotation(event.target);
});

table.addEventListener("click", (event) => {
  if (event.target.closest('button[data-action="retry"]')) {
    loadSample();
    return;
  }

  const action = event.target.closest("button[data-action]");
  if (action) {
    runAnnotationAction(action.dataset.action, action.dataset.id);
    return;
  }

  const button = event.target.closest("button[data-key]");
  if (!button) return;

  const { key } = button.dataset;
  store.setState((state) => ({
    view: { ...state.view, sort: nextSort(currentSort(state), key) },
  }));

  const buttons = table.querySelectorAll("button[data-key]");
  [...buttons].find((b) => b.dataset.key === key)?.focus();
});

navigate();
loadSample();
