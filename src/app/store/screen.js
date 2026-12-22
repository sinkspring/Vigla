import { campaignLabel } from "../../entities/campaign/index.js";

/** Opens a screen with the note form closed.
 *
 * @param {Object} state - App state
 * @param {{name: string, id?: string}} screen - See parseRoute
 * @returns {Object} A new state
 */
function openScreen(state, screen) {
  return { ...state, screen, editingId: null, formOpen: false };
}

/** Which screen is drawn for this state.
 *
 * A load status other than `loaded` replaces every screen except Not found, so
 * a campaign deep link waits for the data. A campaign nothing in the data knows
 * is not found.
 *
 * @param {Object} state - App state: `screen`, `load`, `campaigns`, `rows`
 * @returns {"notFound" | "load" | "campaign" | "list"}
 */
function shownScreen(state) {
  const { name, id } = state.screen;
  if (name === "notFound") return "notFound";
  if (state.load.status !== "loaded") return "load";
  if (name === "campaign" && campaignLabel(state, id) === undefined) {
    return "notFound";
  }
  return name;
}

/** Which controls outside the redrawn area are shown: the filters when the list
 * is on screen with data, the upload block also when the data is empty or
 * failed, the currency block on the list and campaign screens with data, not on
 * Not found.
 *
 * @param {Object} state - App state: `screen`, `load`, `campaigns`, `rows`
 * @returns {{filters: boolean, upload: boolean, currency: boolean}}
 */
function shownControls(state) {
  const { status } = state.load;
  const onList = state.screen.name === "list";
  const screen = shownScreen(state);
  return {
    filters: onList && status === "loaded",
    upload: onList && ["loaded", "empty", "failed"].includes(status),
    currency: screen === "list" || screen === "campaign",
  };
}

export { openScreen, shownScreen, shownControls };
