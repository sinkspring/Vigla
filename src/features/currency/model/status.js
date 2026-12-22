/** The state before any rates request starts. */
const initialRates = { status: "notLoaded", error: null };

/**
 * The message shown when exchange rates fail, written for the person at the screen.
 *
 * @param {Error & {kind?: string, status?: number}} error
 * @returns {string}
 */
function ratesFailureMessage(error) {
  if (error.kind === "network") {
    return "Could not reach the ER server.";
  }
  if (error.kind === "status") {
    return `The ER server answered with status ${error.status}.`;
  }
  if (error.kind === "format") {
    return "The ER came back damaged.";
  }
  return "The ER could not be loaded.";
}

/**
 * Puts the rates status into `loading`, drops an earlier failure message and
 * clears the cached rate.
 *
 * @param {Object} state - App state
 * @returns {Object} A new state
 */
function startRatesLoading(state) {
  return {
    ...state,
    rates: { status: "loading", error: null },
    rate: null,
  };
}

/**
 * Puts the rates status into `loaded`.
 *
 * @param {Object} state - App state
 * @returns {Object} A new state
 */
function ratesLoaded(state) {
  return { ...state, rates: { status: "loaded", error: null } };
}

/**
 * Puts the rates status into `failed` with a message built from the error's kind.
 *
 * @param {Object} state - App state
 * @param {Error & {kind?: string, status?: number}} error
 * @returns {Object} A new state
 */
function ratesFailed(state, error) {
  return {
    ...state,
    rates: { status: "failed", error: ratesFailureMessage(error) },
  };
}

export { initialRates, startRatesLoading, ratesLoaded, ratesFailed };
