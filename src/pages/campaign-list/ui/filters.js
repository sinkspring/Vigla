/** Writes the filters into the list's controls: the network options, the date
 * inputs' limits and the selected values.
 *
 * @param {{network: HTMLSelectElement, from: HTMLInputElement, to: HTMLInputElement}} controls
 * @param {Array<string>} networks - Networks the dataset has, in option order
 * @param {Object} filters - `state.view.filters`, already fitted to the dataset (see fitFilters)
 * @param {string | null} latest - The latest export date; the date inputs allow nothing later
 */
function fillFilters(controls, networks, filters, latest) {
  controls.network.replaceChildren(
    new Option("All networks", ""),
    ...networks.map((n) => new Option(n)),
  );
  controls.from.max = latest ?? "";
  controls.to.max = latest ?? "";

  controls.network.value = filters.networks[0] ?? "";
  controls.from.value = filters.from ?? "";
  controls.to.value = filters.to ?? "";
}

export { fillFilters };
