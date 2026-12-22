import { fetchJson } from "../../../shared/api/http.js";
import { asOfForRows } from "../model/dataset.js";

/** Fetches the sample dataset, with its one export date given to every network.
 *
 * @returns {Promise<{rows: Array<Object>, campaigns: Array<Object>, asOf: Object<string, string>}>}
 * @throws {HttpError} See fetchJson
 */
async function fetchSample() {
  const data = await fetchJson("/data/sample.json");
  return { ...data, asOf: asOfForRows(data.rows, data.asOf) };
}

export { fetchSample };
