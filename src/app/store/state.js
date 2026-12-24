import { defaultView, initialLoad } from "../../entities/campaign/index.js";
import { initialRates } from "../../features/currency/index.js";

/** Nothing saved yet; see listViews. */
const NO_VIEWS = { views: [], corrupted: false, columnsDropped: false };

/** The app state before anything has loaded.
 *
 * @param {{annotations: Array<Object>, corrupted: boolean, unavailable?: boolean}} stored - See
 * listAnnotations; `unavailable` when the browser's storage could not be read
 * @param {{views: Array<Object>, corrupted: boolean, columnsDropped: boolean, unavailable?: boolean}} [savedViews] - See
 * listViews; `unavailable` as for the notes
 * @returns {Object}
 */
function initialState(stored, savedViews = NO_VIEWS) {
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
    savedViews,
    appliedViewId: null,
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
