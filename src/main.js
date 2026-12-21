import "./styles.css";
import { fetchJson } from "./data/http.js";
import { fetchRates } from "./data/rates.js";
import { SOURCES } from "./domain/mappings.js";
import {
  deleteAnnotation,
  listAnnotations,
  removeCorruptedAnnotations,
  saveAnnotation,
} from "./data/storage.js";
import { importCsvParts, mergeRows } from "./domain/import.js";
import { networkOf } from "./domain/metrics.js";
import {
  campaignLabel,
  currentSort,
  defaultView,
  nextSort,
} from "./state/view.js";
import {
  failed,
  initialLoad,
  initialRates,
  loaded,
  ratesFailed,
  ratesLoaded,
  startLoading,
  startRatesLoading,
} from "./state/load.js";
import { render, updateTable } from "./ui/render.js";
import { parseRoute, routeHref } from "./state/route.js";
import { validateAnnotation, withDefaults } from "./domain/annotation.js";
import { showErrors, showWarnings } from "./ui/annotations.js";

const stored = await listAnnotations(window.localStorage);

let state = {
  rows: [],
  campaigns: [],
  asOf: null,
  fields: null,
  source: "sample",
  load: initialLoad,
  rates: initialRates,
  rate: null,
  view: structuredClone(defaultView),
  currency: "USD",
  screen: null,
  annotations: stored.annotations,
  annotationsCorrupted: stored.corrupted,
  editingId: null,
  formOpen: false,
  parsing: false,
  uploadReport: null,
};

const table = document.querySelector("#mainContainer");
const networkSelect = document.querySelector("#networkFilter");
const fromInput = document.querySelector("#fromDate");
const toInput = document.querySelector("#toDate");
const searchInput = document.querySelector("#nameSearch");
const currencySelect = document.querySelector("#currency");
const currencyBlock = document.querySelector("#currencyControls");
const currencyHome = document.querySelector("#currencySlot");
const ratesNote = document.querySelector("#ratesNote");
const csvSource = document.querySelector("#csvSource");
const exportDateInput = document.querySelector("#exportDate");
const csvInput = document.querySelector("#csvFile");
const listControls = document.querySelectorAll('search[data-screen="list"]');
const uploadBlock = document.querySelector(".upload");

searchInput.value = state.view.search;
csvSource.replaceChildren(
  ...SOURCES.map((source) => new Option(source.label, source.value)),
);

let exportDateEdited = false;
let refocusCurrency = false;
let ratesRequestId = 0;

/** Sets the export-date cap to today and its default when the manager has
 * not chosen another date. Keeps a chosen date across uploads.
 */
function refreshDefaultExportDate() {
  const today = Temporal.Now.plainDateISO().toString();
  exportDateInput.max = today;
  if (!exportDateEdited) exportDateInput.value = today;
}

refreshDefaultExportDate();
exportDateInput.addEventListener("input", () => {
  exportDateEdited = true;
});
exportDateInput.addEventListener("focus", refreshDefaultExportDate);

networkSelect.addEventListener("change", (event) => {
  const { value } = event.target;
  state.view.filters.networks = value ? [value] : [];
  renderScreen();
});

fromInput.addEventListener("change", (event) => {
  state.view.filters.from = event.target.value || null;
  renderScreen();
});

toInput.addEventListener("change", (event) => {
  state.view.filters.to = event.target.value || null;
  renderScreen();
});

searchInput.addEventListener("input", (event) => {
  state.view.search = event.target.value;
  renderScreen();
});

currencySelect.addEventListener("change", (event) => {
  state = { ...state, currency: event.target.value };
  if (state.rates.status === "loaded") {
    renderRates();
  } else {
    refocusCurrency = document.activeElement === currencySelect;
    loadRates();
  }
});

csvInput.addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (file) {
    refreshDefaultExportDate();
    uploadCsv(file, csvSource.value, exportDateInput.value);
  }
});

/** Shows the list's filter controls only when the list is on screen with data,
 * the upload block when the list is on screen with data, empty or failed, then
 * renders the screen.
 */
function renderScreen() {
  const onList = state.screen.name === "list";
  const status = state.load.status;
  for (const control of listControls) {
    control.hidden = !onList || status !== "loaded";
  }
  uploadBlock.hidden =
    !onList ||
    (status !== "loaded" && status !== "empty" && status !== "failed");
  updateCurrencyControls();
  render(state, table);
  placeCurrency();
  restoreCurrencyFocus();
}

/** Updates the currency controls and, when data is loaded, only the table. */
function renderRates() {
  updateCurrencyControls();
  if (state.load.status === "loaded") updateTable(state, table);
  placeCurrency();
  restoreCurrencyFocus();
}

/** Updates the currency selector state and the note beside it. */
function updateCurrencyControls() {
  currencyBlock.hidden =
    state.load.status !== "loaded" || state.screen.name === "notFound";
  currencySelect.disabled = state.rates.status === "loading";
  currencySelect.value = state.currency;
  const note = ratesNoteText(state);
  if (ratesNote.textContent !== note) ratesNote.textContent = note;
}

/** Puts the currency block under the search or the campaign back link. */
function placeCurrency() {
  const target = table.querySelector(".campaign-currency") ?? currencyHome;
  if (currencyBlock.parentElement !== target) target.append(currencyBlock);
}

/** Returns focus to the selector after a rates request if it was focused when disabled. */
function restoreCurrencyFocus() {
  if (refocusCurrency && state.rates.status !== "loading") {
    refocusCurrency = false;
    if (document.activeElement === document.body) currencySelect.focus();
  }
}

/** The note beside the currency selector: loading, failure, or the euro rate and credit line. */
function ratesNoteText(state) {
  if (state.rates.status === "loading") {
    return "Loading ER. Showing USD.";
  }
  if (state.rates.status === "failed") {
    return `${state.rates.error} Showing USD. Choose EUR to try again.`;
  }
  if (
    state.rates.status === "loaded" &&
    state.rate &&
    state.currency === "EUR"
  ) {
    return `EUR at ${state.rate.date} rate. ER: Frankfurter (frankfurter.dev)`;
  }
  return "";
}

/** Fetches USD→EUR rates for the current export date; a late or older answer is ignored. */
function loadRates({ renderAll = false } = {}) {
  const requestedDate = latestAsOf(state.asOf);
  if (!requestedDate) {
    if (renderAll) renderScreen();
    return;
  }
  const requestId = ++ratesRequestId;
  state = startRatesLoading(state);
  if (renderAll) renderScreen();
  else renderRates();

  fetchRates({ base: "USD", quotes: ["EUR"], date: requestedDate }).then(
    (data) => {
      if (
        requestId !== ratesRequestId ||
        latestAsOf(state.asOf) !== requestedDate
      ) {
        return;
      }
      state = { ...ratesLoaded(state), rate: data };
      renderRates();
    },
    (error) => {
      if (
        requestId !== ratesRequestId ||
        latestAsOf(state.asOf) !== requestedDate
      ) {
        return;
      }
      state = { ...ratesFailed(state, error), currency: "USD" };
      renderRates();
    },
  );
}

/** Fills the controls that depend on the loaded dataset: the network options,
 * the date inputs' limits and the filter values.
 */
function fillControls() {
  const latest = latestAsOf(state.asOf);
  state.view.filters.to = latest;

  const networks = [
    ...new Set(state.rows.map((r) => networkOf(r.campaignId))),
  ].sort();
  networkSelect.replaceChildren(
    new Option("All networks", ""),
    ...networks.map((n) => new Option(n)),
  );

  fromInput.max = latest ?? "";
  toInput.max = latest ?? "";

  const selectedNetwork = state.view.filters.networks[0] ?? "";
  if (selectedNetwork && !networks.includes(selectedNetwork)) {
    state.view.filters.networks = [];
  }
  networkSelect.value = state.view.filters.networks[0] ?? "";
  fromInput.value = state.view.filters.from ?? "";
  toInput.value = state.view.filters.to ?? "";
}

/** Loads the sample into the state: at startup, and again when Retry is pressed
 * after a failure.
 */
function loadSample() {
  state = startLoading(state);
  renderScreen();

  const showFailure = (error) => {
    state = failed(state, error);
    renderScreen();
  };

  fetchJson("/data/sample.json").then((data) => {
    try {
      state = loaded(state, {
        ...data,
        asOf: asOfForRows(data.rows, data.asOf),
      });
      fillControls();
      loadRates({ renderAll: true });
    } catch (error) {
      showFailure(error);
    }
  }, showFailure);
}

/** The later of two `"YYYY-MM-DD"` dates, ignoring a missing one. */
function latestDate(first, second) {
  if (!first) return second;
  if (!second) return first;
  const comparison = Temporal.PlainDate.compare(
    Temporal.PlainDate.from(first),
    Temporal.PlainDate.from(second),
  );
  return comparison >= 0 ? first : second;
}

/** Export dates for every network present in these rows. */
function asOfForRows(rows, exportDate) {
  return Object.fromEntries(
    [...new Set(rows.map((r) => networkOf(r.campaignId)))].map((network) => [
      network,
      exportDate,
    ]),
  );
}

/** The latest YYYY-MM-DD among the per-network export dates, or null. */
function latestAsOf(asOf) {
  let latest = null;
  for (const date of Object.values(asOf ?? {})) {
    latest = latestDate(latest, date);
  }
  return latest;
}

/** The fields of both datasets, keeping the first dataset's order. */
function mergeFields(current, incoming) {
  return [...new Set([...current, ...incoming])];
}

/** The earliest `"YYYY-MM-DD"` date among these rows, or null when there are none. */
function earliestDate(rows) {
  let earliest = null;
  for (const row of rows) {
    if (
      earliest === null ||
      Temporal.PlainDate.compare(
        Temporal.PlainDate.from(row.date),
        Temporal.PlainDate.from(earliest),
      ) < 0
    ) {
      earliest = row.date;
    }
  }
  return earliest;
}

/** Adds or updates the upload's campaigns by id; a newer name replaces the old one. */
function mergeCampaigns(current, incoming) {
  const byId = new Map(current.map((c) => [c.id, c]));
  for (const campaign of incoming) byId.set(campaign.id, campaign);
  return [...byId.values()];
}

/** Lets the browser paint and answer input between import parts. */
function nextTask() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Moves focus to the upload report heading so a screen reader announces it. */
function focusUploadReport() {
  table.querySelector(".upload-report h2")?.focus();
}

/** Restores the previous data and status, keeping the screen and current UI/annotation state (ADR-030). */
function restoreData(previous, uploadReport) {
  state = {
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

/** Keeps the loaded data and status, and shows a file-level upload problem. */
function showUploadFailure(previous, problems, notes = []) {
  restoreData(previous, { ok: false, problems, notes });
  renderScreen();
  focusUploadReport();
}

/** Reads the chosen CSV file, imports it and merges it into the current data.
 * The first upload replaces the sample; later ones merge by row key. A
 * file-level problem keeps the current data and shows the problem. A file over
 * the part cap is parsed in parts with a yield between them.
 */
async function uploadCsv(file, source, exportDate) {
  const previous = state;
  if (!exportDate) {
    showUploadFailure(previous, [
      { line: null, field: null, reason: "Enter the day the export was made." },
    ]);
    csvInput.value = "";
    return;
  }
  if (
    Temporal.PlainDate.compare(
      Temporal.PlainDate.from(exportDate),
      Temporal.Now.plainDateISO(),
    ) > 0
  ) {
    showUploadFailure(previous, [
      {
        line: null,
        field: null,
        reason: "The day the export was made cannot be in the future.",
      },
    ]);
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
      showUploadFailure(previous, [
        { line: null, field: null, reason: "The file could not be read." },
      ]);
      return;
    }

    state = { ...state, parsing: true };
    renderScreen();
    await nextTask();

    const steps = importCsvParts(text, { source });
    let step = steps.next();
    while (!step.done) {
      if (step.value.part > 1) await nextTask();
      step = steps.next();
    }
    const result = step.value;

    if (!result.ok) {
      showUploadFailure(previous, result.problems, result.notes);
      return;
    }
    if (
      result.dataset.asOf !== null &&
      Temporal.PlainDate.compare(
        Temporal.PlainDate.from(exportDate),
        Temporal.PlainDate.from(result.dataset.asOf),
      ) < 0
    ) {
      showUploadFailure(
        previous,
        [
          {
            line: null,
            field: null,
            reason: `The day the export was made is before the latest date in the file (${result.dataset.asOf}).`,
          },
        ],
        result.report.notes,
      );
      return;
    }

    const uploadReport = {
      ok: true,
      ...result.report,
      campaigns: result.dataset.campaigns.map((c) => c.name),
    };
    if (result.dataset.rows.length === 0) {
      restoreData(previous, uploadReport);
      renderScreen();
      focusUploadReport();
      return;
    }

    const fromSample = previous.source === "sample";
    const { rows } = mergeRows(
      fromSample ? [] : previous.rows,
      result.dataset.rows,
    );
    const campaigns = mergeCampaigns(
      fromSample ? [] : previous.campaigns,
      result.dataset.campaigns,
    );
    const fields = mergeFields(
      fromSample ? [] : (previous.fields ?? []),
      result.dataset.fields,
    );
    const incomingAsOf = asOfForRows(result.dataset.rows, exportDate);
    state.view.filters.from = earliestDate(rows);
    state = {
      ...loaded(state, {
        rows,
        campaigns,
        asOf: fromSample ? incomingAsOf : { ...previous.asOf, ...incomingAsOf },
        fields,
      }),
      source: "upload",
      parsing: false,
      uploadReport,
    };
    if (
      state.screen.name === "campaign" &&
      campaignLabel(state, state.screen.id) === undefined
    ) {
      uploadReport.notes = [
        ...uploadReport.notes,
        "The campaign you had open is not in this upload.",
      ];
      state.screen = { name: "list" };
      state.editingId = null;
      state.formOpen = false;
      history.replaceState(null, "", routeHref({ name: "list" }));
    }
    fillControls();
    loadRates({ renderAll: true });
    focusUploadReport();
  } finally {
    csvInput.value = "";
    refreshDefaultExportDate();
  }
}

/** Reads the screen from the address, shows the controls that belong to it and renders it. */
function navigate() {
  state.screen = parseRoute(location.hash);
  state.editingId = null;
  state.formOpen = false;
  renderScreen();
}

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

/** Reads the form into an annotation draft (ADR-020): dates as
 * `"YYYY-MM-DD"` strings, an empty end date as `null`, text trimmed, the
 * checkbox as a boolean.
 *
 * @param {HTMLFormElement} form
 * @returns {Object}
 */
function readDraft(form) {
  const { date, endDate, kind, text, showAddedDate } = form.elements;
  return {
    date: date.value,
    endDate: endDate.value || null,
    kind: kind.value,
    text: text.value.trim(),
    showAddedDate: showAddedDate.checked,
  };
}

/** Moves focus into the notes section after a render: the first form field when
 * the form is open, the Add note button when it is closed.
 */
function focusNotes() {
  const target =
    table.querySelector(".annotation-form input") ??
    table.querySelector(".annotation-add");
  target?.focus();
}

/** Saves the form's annotation: creates one with a new id, or updates the
 * edited one, then writes it to storage. The change listener has already shown
 * a warning under each field that `withDefaults` resets (ADR-021).
 *
 * @param {HTMLFormElement} form
 * @returns {Promise<void>}
 */
async function saveFormAnnotation(form) {
  const draft = readDraft(form);
  const { errors, warnings } = validateAnnotation(draft);
  if (Object.keys(errors).length > 0) {
    showErrors(form, errors);
    return;
  }

  const saved = withDefaults(draft, warnings);
  const edited = state.annotations.find((a) => a.id === state.editingId);
  let annotation;
  if (edited) {
    annotation = Object.assign(edited, saved);
  } else {
    annotation = {
      ...saved,
      id: crypto.randomUUID(),
      createdAt: Temporal.Now.instant().toString(),
      campaignId: state.screen.id,
      countries: [],
      author: null,
    };
    state.annotations.push(annotation);
  }
  await saveAnnotation(window.localStorage, annotation);

  state.editingId = null;
  state.formOpen = false;
  renderScreen();
  focusNotes();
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
  if (action === "create") {
    state.editingId = null;
    state.formOpen = true;
  } else if (action === "edit") {
    state.editingId = id;
    state.formOpen = true;
  } else if (action === "cancel") {
    state.editingId = null;
    state.formOpen = false;
  } else if (action === "delete") {
    if (!window.confirm("Delete this note?")) return;
    await deleteAnnotation(window.localStorage, state.editingId);
    state.annotations = state.annotations.filter(
      (a) => a.id !== state.editingId,
    );
    state.editingId = null;
    state.formOpen = false;
  } else if (action === "remove-corrupted") {
    if (!window.confirm("Remove corrupted notes?")) return;
    await removeCorruptedAnnotations(window.localStorage);
    state.annotationsCorrupted = false;
  }
  renderScreen();
  focusNotes();
}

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
