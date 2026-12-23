import { defaultView, initialLoad } from "../../entities/campaign/index.js";
import { initialRates } from "../../features/currency/index.js";

/** The app state before anything has loaded.
 *
 * @param {{annotations: Array<Object>, corrupted: boolean, unavailable?: boolean}} stored - See
 * listAnnotations; `unavailable` when the browser's storage could not be read
 * @returns {Object}
 */
function initialState(stored) {
  return {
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
    annotationsUnavailable: stored.unavailable ?? false,
    editingId: null,
    formOpen: false,
    parsing: false,
    uploadReport: null,
  };
}

export { initialState };
