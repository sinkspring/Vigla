/** Load status of the dataset: one field with five statuses, so no pair of
 * flags can contradict each other. `error` is set only in `failed`.
 *
 * The transitions take the whole state and return a new one, so `rows`,
 * `campaigns` and `asOf` stay next to `load`.
 */

/** The state before any rates request starts. */
const initialRates = { status: "notLoaded", error: null };

/** The state before the first load starts. */
const initialLoad = { status: "notLoaded", error: null };

/**
 * The message shown for a failed load, written for the person at the screen:
 * what happened and what to do next.
 *
 * @param {Error & {kind?: string, status?: number}} error
 * @returns {string}
 */
function failureMessage(error) {
  if (error.kind === "network") {
    return "Could not reach the server. Check your internet connection, then press Retry.";
  }
  if (error.kind === "status") {
    return `The server answered with status ${error.status}. Press Retry to try again.`;
  }
  if (error.kind === "format") {
    return "The data came back damaged. Press Retry to try again.";
  }
  return "The data could not be loaded. Press Retry to try again.";
}

/**
 * Puts the state into `loading` and drops the message of an earlier failure.
 *
 * @param {Object} state - App state
 * @returns {Object} A new state
 */
function startLoading(state) {
  return { ...state, load: { status: "loading", error: null } };
}

/**
 * Puts loaded data into the state; a file with no rows is `empty`, not
 * `loaded`. An upload's `fields` become `state.fields`; data without them
 * (the sample) clears fields from an earlier upload.
 *
 * @param {Object} state - App state
 * @param {{rows: Array<Object>, campaigns: Array<Object>, asOf: Object<string, string> | string, fields?: Array<string>}} data
 * @returns {Object} A new state
 */
function loaded(state, { rows, campaigns, asOf, fields = null }) {
  return {
    ...state,
    load: { status: rows.length === 0 ? "empty" : "loaded", error: null },
    rows,
    campaigns,
    asOf,
    fields,
  };
}

/**
 * Puts the state into `failed` with a message built from the error's kind.
 *
 * @param {Object} state - App state
 * @param {Error & {kind?: string, status?: number}} error
 * @returns {Object} A new state
 */
function failed(state, error) {
  return {
    ...state,
    load: { status: "failed", error: failureMessage(error) },
  };
}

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

export {
  initialLoad,
  startLoading,
  loaded,
  failed,
  initialRates,
  startRatesLoading,
  ratesLoaded,
  ratesFailed,
};
