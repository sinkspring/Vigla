/** Turns a location hash into a route; the hash is read in `main.js`
 *
 * An empty hash or `#/` is the list.
 *
 * @param {string} hash - `location.hash`, e.g. `"#/campaign/applovin%3A5f8a66qb"` or `""`
 * @returns {{name: "list"} | {name: "campaign", id: string} | {name: "notFound"}}
 */
function parseRoute(hash) {
  const path = hash.replace(/^#/, "");
  if (path === "" || path === "/") return { name: "list" };

  const match = path.match(/^\/campaign\/([^/]+)$/);
  if (!match) return { name: "notFound" };
  try {
    return { name: "campaign", id: decodeURIComponent(match[1]) };
  } catch {
    return { name: "notFound" };
  }
}

/** Link address of a route; the id is encoded
 *
 * @param {{name: "list"} | {name: "campaign", id: string}} route
 * @returns {string} e.g. `"#/"` or `"#/campaign/applovin%3A5f8a66qb"`
 */
function routeHref(route) {
  if (route.name === "campaign") {
    return `#/campaign/${encodeURIComponent(route.id)}`;
  }
  return "#/";
}

export { parseRoute, routeHref };
