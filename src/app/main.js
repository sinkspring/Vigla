import "./styles.css";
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
  failed,
  fetchSample,
  fitFilters,
  latestAsOf,
  loaded,
  networksIn,
  nextSort,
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
import { fillFilters } from "../pages/campaign-list/index.js";
import {
  closeForm,
  focusNotes,
  noteFromForm,
  openForm,
  putNote,
  readDraft,
  removeNote,
  showErrors,
  showWarnings,
} from "../pages/campaign/index.js";
import { parseRoute, routeHref } from "../shared/routes/route.js";
import { render, updateTable } from "./render.js";
import { openScreen, shownControls } from "./store/screen.js";
import { initialState } from "./store/state.js";
import { applyUpload, restoreData } from "./store/upload.js";

let state = initialState(await listAnnotations(window.localStorage));

const table = document.querySelector("#mainContainer");
const filterBlock = document.querySelector('search[data-screen="list"]');
const filterControls = {
  network: document.querySelector("#networkFilter"),
  from: document.querySelector("#fromDate"),
  to: document.querySelector("#toDate"),
};
const searchInput = document.querySelector("#nameSearch");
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

searchInput.value = state.view.search;
csvSource.replaceChildren(
  ...SOURCES.map((source) => new Option(source.label, source.value)),
);
refreshDefaultExportDate();

// Drawing

/** Shows the controls that belong to the current screen and renders the screen. */
function renderScreen() {
  const shown = shownControls(state);
  filterBlock.hidden = !shown.filters;
  uploadBlock.hidden = !shown.upload;
  renderCurrency();
  render(state, table);
  settleCurrency();
}

/** Updates the currency controls and, when data is loaded, only the table. */
function renderRates() {
  renderCurrency();
  if (state.load.status === "loaded") updateTable(state, table);
  settleCurrency();
}

/** Updates the currency block's visibility, selector and note. */
function renderCurrency() {
  currency.block.hidden = !shownControls(state).currency;
  fillCurrency(currency, currencyControls(state));
}

/** Puts the currency block where the drawn screen has room for it, and returns
 * focus to the selector after a rates request if it was focused when disabled.
 */
function settleCurrency() {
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
  state = startLoading(state);
  renderScreen();
  try {
    const sample = await fetchSample();
    state = loaded(state, sample);
    showNewData();
  } catch (error) {
    state = failed(state, error);
    renderScreen();
  }
}

/** Fits the filters to the data just loaded, then draws it and asks for its rates. */
function showNewData() {
  state = fitFilters(state);
  fillFilters(
    filterControls,
    networksIn(state.rows),
    state.view.filters,
    latestAsOf(state.asOf),
  );
  loadRates({ renderAll: true });
}

/** Fetches USD→EUR rates for the current export date; a late or older answer is ignored. */
function loadRates({ renderAll = false } = {}) {
  const date = latestAsOf(state.asOf);
  if (!date) {
    if (renderAll) renderScreen();
    return;
  }
  const requestId = ++ratesRequestId;
  state = startRatesLoading(state);
  if (renderAll) renderScreen();
  else renderRates();

  const isCurrent = () =>
    requestId === ratesRequestId && latestAsOf(state.asOf) === date;

  fetchRates({ base: "USD", quotes: ["EUR"], date }).then(
    (rate) => {
      if (!isCurrent()) return;
      state = { ...ratesLoaded(state), rate };
      renderRates();
    },
    (error) => {
      if (!isCurrent()) return;
      state = { ...ratesFailed(state, error), currency: "USD" };
      renderRates();
    },
  );
}

// Uploading

/** Reads the chosen CSV file, imports it and merges it into the current data.
 * A file-level problem or a file with no accepted rows keeps the current data
 * and shows the report.
 */
async function uploadCsv(file, source, exportDate) {
  const previous = state;
  const dateProblem = exportDateProblem(
    exportDate,
    Temporal.Now.plainDateISO(),
  );
  if (dateProblem) {
    keepPreviousData(previous, failedReport([dateProblem]));
    csvInput.value = "";
    return;
  }
  state = { ...startLoading(state), parsing: false };
  renderScreen();

  try {
    let text;
    try {
      text = await file.text();
    } catch {
      const problem = fileProblem("The file could not be read.");
      keepPreviousData(previous, failedReport([problem]));
      return;
    }

    state = { ...state, parsing: true };
    renderScreen();
    const result = await importInParts(text, source);

    const report = uploadReport(result, exportDate);
    if (!report.ok || report.accepted === 0) {
      keepPreviousData(previous, report);
      return;
    }
    showUpload(mergeUpload(previous, result.dataset, exportDate), report);
  } finally {
    csvInput.value = "";
    refreshDefaultExportDate();
  }
}

/** Shows the data from before the upload again, with the upload's report. */
function keepPreviousData(previous, report) {
  state = restoreData(state, previous, report);
  renderScreen();
  focusUploadReport(table);
}

/** Shows the data after a successful upload; the address follows when the open
 * campaign is gone and the list replaces it.
 */
function showUpload(data, report) {
  const { screen } = state;
  state = applyUpload(state, data, report);
  if (state.screen !== screen) {
    history.replaceState(null, "", routeHref(state.screen));
  }
  showNewData();
  focusUploadReport(table);
}

// Notes

/** Saves the form's annotation: creates one with a new id, or updates the
 * edited one, then writes it to storage. The change listener has already shown
 * a warning under each field that `withDefaults` resets (ADR-021).
 */
async function saveFormAnnotation(form) {
  const draft = readDraft(form);
  const { errors, warnings } = validateAnnotation(draft);
  if (Object.keys(errors).length > 0) {
    showErrors(form, errors);
    return;
  }

  const note = noteFromForm(state, withDefaults(draft, warnings), {
    id: crypto.randomUUID(),
    createdAt: Temporal.Now.instant().toString(),
  });
  state = putNote(state, note);
  await saveAnnotation(window.localStorage, note);
  state = closeForm(state);
  renderScreen();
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
  if (action === "create") state = openForm(state);
  else if (action === "edit") state = openForm(state, id);
  else if (action === "cancel") state = closeForm(state);
  else if (action === "delete") {
    if (!window.confirm("Delete this note?")) return;
    await deleteAnnotation(window.localStorage, state.editingId);
    state = closeForm(removeNote(state, state.editingId));
  } else if (action === "remove-corrupted") {
    if (!window.confirm("Remove corrupted notes?")) return;
    await removeCorruptedAnnotations(window.localStorage);
    state = { ...state, annotationsCorrupted: false };
  }
  renderScreen();
  focusNotes(table);
}

// Navigation

/** Reads the screen from the address, shows the controls that belong to it and renders it. */
function navigate() {
  state = openScreen(state, parseRoute(location.hash));
  renderScreen();
}

// Events

filterControls.network.addEventListener("change", (event) => {
  const { value } = event.target;
  state.view.filters.networks = value ? [value] : [];
  renderScreen();
});

filterControls.from.addEventListener("change", (event) => {
  state.view.filters.from = event.target.value || null;
  renderScreen();
});

filterControls.to.addEventListener("change", (event) => {
  state.view.filters.to = event.target.value || null;
  renderScreen();
});

searchInput.addEventListener("input", (event) => {
  state.view.search = event.target.value;
  renderScreen();
});

currency.select.addEventListener("change", (event) => {
  state = { ...state, currency: event.target.value };
  if (state.rates.status === "loaded") {
    renderRates();
  } else {
    currencyWasFocused = document.activeElement === currency.select;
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
  const previous = state.screen;
  navigate();
  if (state.screen.name === "list") {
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
  state.view.sort = nextSort(currentSort(state), key);
  renderScreen();

  const buttons = table.querySelectorAll("button[data-key]");
  [...buttons].find((b) => b.dataset.key === key)?.focus();
});

navigate();
loadSample();
