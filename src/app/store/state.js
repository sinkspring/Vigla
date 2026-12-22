import { defaultView, initialLoad } from "../../entities/campaign/index.js";
import { initialRates } from "../../features/currency/index.js";

/** The app state before anything has loaded.
 *
 * @param {{annotations: Array<Object>, corrupted: boolean}} stored - See listAnnotations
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
    editingId: null,
    formOpen: false,
    parsing: false,
    uploadReport: null,
  };
}

export { initialState };
