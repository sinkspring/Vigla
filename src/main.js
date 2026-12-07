import "./styles.css";
import { Temporal } from "@js-temporal/polyfill";
import { fixture, campaigns, asOf } from "./data/fixture.extended.js";
import { networkOf } from "./domain/metrics.js";
import { defaultView, nextSort } from "./state/view.js";
import { render } from "./ui/render.js";
import { parseRoute } from "./state/route.js";
import { validateAnnotation, withDefaults } from "./domain/annotation.js";
import { showErrors, showWarnings } from "./ui/annotations.js";

// Hard-coded annotations for step 3; storage replaces them in step 5.
const annotations = [
  {
    id: "6b1d7f0e-2c8a-4a5f-9d3e-1a0f2b4c6d8e",
    date: "2026-10-20",
    text: "Daily budget raised from $500 to $600",
    createdAt: "2026-10-20T08:15:00Z",
    campaignId: "applovin:5f8a66qb",
    kind: "budget",
    countries: [],
    endDate: "2026-10-22",
    author: null,
  },
  {
    id: "9e4c2a80-7f1b-4d6c-8a3e-5b0c7d9e1f2a",
    date: "2026-11-02",
    text: "Creative refresh: three new playables",
    createdAt: "2026-11-02T10:40:00Z",
    campaignId: "applovin:5f8a66qb",
    kind: "creative",
    countries: [],
    endDate: null,
    author: null,
  },
  {
    id: "3f8d0b2e-6a4c-4f9b-8e1d-7c5a2b0d9e4f",
    date: "2026-10-21",
    text: "Targeting cut to DE, AT and CH",
    createdAt: "2026-10-21T09:05:00Z",
    campaignId: "applovin:7c21d9ka",
    kind: "targeting",
    countries: [],
    endDate: null,
    author: null,
  },
  {
    id: "c2a7e4f1-9b3d-4e6a-8c0f-2d5b7a9c1e3f",
    date: "2026-10-22",
    text: "Starting of the Halloween event",
    createdAt: "2026-10-22T12:00:00Z",
    campaignId: null,
    kind: "external",
    countries: [],
    endDate: null,
    author: null,
  },
  {
    id: "1d5b9e3c-8a2f-4b7d-9c6e-0f4a2d8b5e7c",
    date: "2026-10-30",
    text: '<img src=x onerror="alert(1)">',
    createdAt: "2026-10-30T16:20:00Z",
    campaignId: "applovin:5f8a66qb",
    kind: "other",
    countries: [],
    endDate: null,
    author: null,
  },
];

const state = {
  rows: fixture,
  campaigns,
  asOf,
  view: structuredClone(defaultView),
  screen: null,
  annotations,
  editingId: null,
  formOpen: false,
};

state.view.filters.to = asOf;

const table = document.querySelector("#mainContainer");
const networkSelect = document.querySelector("#networkFilter");
const fromInput = document.querySelector("#fromDate");
const toInput = document.querySelector("#toDate");
const searchInput = document.querySelector("#nameSearch");
const listControls = document.querySelectorAll('[data-screen="list"]');

const networks = new Set(state.rows.map((r) => networkOf(r.campaignId)));
networkSelect.append(...[...networks].sort().map((n) => new Option(n)));

fromInput.max = asOf;
toInput.max = asOf;

networkSelect.value = state.view.filters.networks[0] ?? "";
fromInput.value = state.view.filters.from ?? "";
toInput.value = state.view.filters.to ?? "";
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
 * edited one. The change listener has already shown a warning under each field
 * that `withDefaults` resets (ADR-021).
 *
 * @param {HTMLFormElement} form
 */
function saveAnnotation(form) {
  const draft = readDraft(form);
  const { errors, warnings } = validateAnnotation(draft);
  if (Object.keys(errors).length > 0) {
    showErrors(form, errors);
    return;
  }

  const saved = withDefaults(draft, warnings);
  const edited = state.annotations.find((a) => a.id === state.editingId);
  if (edited) Object.assign(edited, saved);
  else
    state.annotations.push({
      ...saved,
      id: crypto.randomUUID(),
      createdAt: Temporal.Now.instant().toString(),
      campaignId: state.screen.id,
      countries: [],
      author: null,
    });

  state.editingId = null;
  state.formOpen = false;
  render(state, table);
  focusNotes();
}

/** Add, edit, cancel or delete from the notes section. Delete asks first.
 *
 * @param {string} action - `"create"`, `"edit"`, `"cancel"` or `"delete"`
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
    state.annotations = state.annotations.filter(
      (a) => a.id !== state.editingId,
    );
    state.editingId = null;
    state.formOpen = false;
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
  saveAnnotation(event.target);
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
