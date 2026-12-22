import { routeHref } from "../routes/route.js";

/** A link back to the campaign list.
 *
 * @returns {HTMLAnchorElement}
 */
function backLink() {
  const arrow = document.createElement("span");
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = "← ";

  const link = document.createElement("a");
  link.href = routeHref({ name: "list" });
  link.append(arrow, "All campaigns");
  return link;
}

/** A screen heading that focus can move to after navigation.
 *
 * @param {string} text
 * @returns {HTMLHeadingElement}
 */
function screenHeading(text) {
  const heading = document.createElement("h2");
  heading.tabIndex = -1;
  heading.textContent = text;
  return heading;
}

export { backLink, screenHeading };
