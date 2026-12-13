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
import { defaultView, nextSort } from "./state/view.js";
import { render } from "./ui/render.js";
import { parseRoute } from "./state/route.js";
import { validateAnnotation, withDefaults } from "./domain/annotation.js";
import { showErrors, showWarnings } from "./ui/annotations.js";

const stored = listAnnotations(window.localStorage);

const state = {
  rows: [],
  campaigns: [],
  asOf: null,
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
  render(state, table);
});

fromInput.addEventListener("change", (event) => {
  state.view.filters.from = event.target.value || null;
  render(state, table);
});

toInput.addEventListener("change", (event) => {
  state.view.filters.to = event.target.value || null;
  render(state, table);
});

searchInput.addEventListener("input", (event) => {
  state.view.search = event.target.value;
  render(state, table);
});

/** Puts the fetched sample into the state and fills the controls that depend on
 * it: the network options, the date inputs' limits and the filter values.
 *
 * @param {{ rows: Array<Object>, campaigns: Array<Object>, asOf: string }} data
 */
function applyDataset({ rows, campaigns, asOf }) {
  state.rows = rows;
  state.campaigns = campaigns;
  state.asOf = asOf;
  state.view.filters.to = asOf;

  const networks = new Set(rows.map((r) => networkOf(r.campaignId)));
  networkSelect.append(...[...networks].sort().map((n) => new Option(n)));

  fromInput.max = asOf;
  toInput.max = asOf;

  networkSelect.value = state.view.filters.networks[0] ?? "";
  fromInput.value = state.view.filters.from ?? "";
  toInput.value = state.view.filters.to ?? "";

  render(state, table);
}

/** Reads the screen from the address, shows the controls that belong to it and renders it. */
function navigate() {
  state.screen = parseRoute(location.hash);
  state.editingId = null;
  state.formOpen = false;
  for (const control of listControls) {
    control.hidden = state.screen.name !== "list";
  }
  render(state, table);
}

// Focus goes to the new heading, or back to the campaign's link
window.addEventListener("hashchange", () => {
  const previous = state.screen;
  navigate();
  if (state.screen.name === "list") {
    const links = table.querySelectorAll("a[data-id]");
    [...links].find((a) => a.dataset.id === previous.id)?.focus();
  } else {
    table.querySelector("h2").focus();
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
  render(state, table);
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
  render(state, table);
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
  const action = event.target.closest("button[data-action]");
  if (action) {
    runAnnotationAction(action.dataset.action, action.dataset.id);
    return;
  }

  const button = event.target.closest("button[data-key]");
  if (!button) return;

  const { key } = button.dataset;
  state.view.sort = nextSort(state.view.sort, key);
  render(state, table);

  const buttons = table.querySelectorAll("button[data-key]");
  [...buttons].find((b) => b.dataset.key === key)?.focus();
});

navigate();

fetchJson("/data/sample.json").then(applyDataset);
