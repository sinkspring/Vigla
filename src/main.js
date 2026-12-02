import "./styles.css";
import { fixture, campaigns, asOf } from "./data/fixture.extended.js";
import { networkOf } from "./domain/metrics.js";
import { defaultView, nextSort } from "./state/view.js";
import { render } from "./ui/render.js";
import { parseRoute } from "./state/route.js";

const state = {
  rows: fixture,
  campaigns,
  asOf,
  view: structuredClone(defaultView),
  screen: null,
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

table.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-key]");
  if (!button) return;

  const { key } = button.dataset;
  state.view.sort = nextSort(state.view.sort, key);
  render(state, table);

  const buttons = table.querySelectorAll("button[data-key]");
  [...buttons].find((b) => b.dataset.key === key)?.focus();
});

navigate();
