import "./styles.css";
import { Temporal } from "@js-temporal/polyfill";
import { fetchJson } from "./data/http.js";
import {
  deleteAnnotation,
  listAnnotations,
  removeCorruptedAnnotations,
  saveAnnotation,
} from "./data/storage.js";
import { networkOf } from "./domain/metrics.js";
import { currentSort, defaultView, nextSort } from "./state/view.js";
import { failed, initialLoad, loaded, startLoading } from "./state/load.js";
import { render } from "./ui/render.js";
import { parseRoute } from "./state/route.js";
import { validateAnnotation, withDefaults } from "./domain/annotation.js";
import { showErrors, showWarnings } from "./ui/annotations.js";

const stored = listAnnotations(window.localStorage);

let state = {
  rows: [],
  campaigns: [],
  asOf: null,
  load: initialLoad,
  view: structuredClone(defaultView),
  screen: null,
  annotations: stored.annotations,
  annotationsCorrupted: stored.corrupted,
  editingId: null,
  formOpen: false,
};

const table = document.querySelector("#mainContainer");
const networkSelect = document.querySelector("#networkFilter");
const fromInput = document.querySelector("#fromDate");
const toInput = document.querySelector("#toDate");
const searchInput = document.querySelector("#nameSearch");
const listControls = document.querySelectorAll('[data-screen="list"]');

searchInput.value = state.view.search;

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

/** Shows the list's filter controls only when the list is on screen with data,
 * then renders the screen.
 */
function renderScreen() {
  for (const control of listControls) {
    control.hidden =
      state.screen.name !== "list" || state.load.status !== "loaded";
  }
  render(state, table);
}

/** Fills the controls that depend on the loaded dataset: the network options,
 * the date inputs' limits and the filter values.
 */
function fillControls() {
  state.view.filters.to = state.asOf;

  const networks = new Set(state.rows.map((r) => networkOf(r.campaignId)));
  networkSelect.append(...[...networks].sort().map((n) => new Option(n)));

  fromInput.max = state.asOf;
  toInput.max = state.asOf;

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
      state = loaded(state, data);
      fillControls();
      renderScreen();
    } catch (error) {
      showFailure(error);
    }
  }, showFailure);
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
    table.querySelector("h2")?.focus();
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
 */
function saveFormAnnotation(form) {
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
  saveAnnotation(window.localStorage, annotation);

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
 */
function runAnnotationAction(action, id) {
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
    deleteAnnotation(window.localStorage, state.editingId);
    state.annotations = state.annotations.filter(
      (a) => a.id !== state.editingId,
    );
    state.editingId = null;
    state.formOpen = false;
  } else if (action === "remove-corrupted") {
    if (!window.confirm("Remove corrupted notes?")) return;
    removeCorruptedAnnotations(window.localStorage);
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
