import { LAST_DAYS } from "../../../entities/campaign/index.js";

/** Writes the filters into the list's controls: the network and date range
 * options, the date inputs' limits and the selected values.
 *
 * @param {{network: HTMLSelectElement, range: HTMLSelectElement, from: HTMLInputElement, to: HTMLInputElement}} controls
 * @param {Array<string>} networks - Networks the dataset has, in option order
 * @param {Object} filters - `state.view.filters`, already fitted to the dataset (see fitFilters)
 * @param {{from: string | null, to: string | null}} dates - The dates the range covers, see rangeDates
 * @param {string | null} latest - The latest export date; the date inputs allow nothing later
 */
function fillFilters(controls, networks, filters, dates, latest) {
  controls.network.replaceChildren(
    new Option("All networks", ""),
    ...networks.map((n) => new Option(n)),
  );
  controls.range.replaceChildren(
    new Option("All dates", "all"),
    ...LAST_DAYS.map((days) => new Option(`Last ${days} days`, days)),
    new Option("Fixed dates", "fixed"),
  );
  controls.from.max = latest ?? "";
  controls.to.max = latest ?? "";

  controls.network.value = filters.networks[0] ?? "";
  const { range } = filters;
  controls.range.value = range.kind === "last" ? range.days : range.kind;
  controls.from.value = dates.from ?? "";
  controls.to.value = dates.to ?? "";
}

export { fillFilters };
