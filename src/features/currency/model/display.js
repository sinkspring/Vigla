/** Currency and rate for `buildTable`; only loaded rates can switch from USD (ADR-028).
 *
 * @param {Object} state - App state: `rates`, `rate`, `currency`
 * @returns {{currency: "USD" | "EUR", rate: number | null}}
 */
function currencyOptions(state) {
  const rate = state.rate?.rates.EUR;
  if (
    state.rates.status !== "loaded" ||
    state.currency !== "EUR" ||
    rate == null
  ) {
    return { currency: "USD", rate: null };
  }
  return { currency: "EUR", rate };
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

/** What the currency selector and its note show.
 *
 * @param {Object} state - App state: `rates`, `rate`, `currency`
 * @returns {{value: "USD" | "EUR", disabled: boolean, note: string}}
 */
function currencyControls(state) {
  return {
    value: state.currency,
    disabled: state.rates.status === "loading",
    note: ratesNoteText(state),
  };
}

export { currencyOptions, currencyControls };
