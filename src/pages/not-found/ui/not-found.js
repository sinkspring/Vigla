import { backLink, screenHeading } from "../../../shared/ui/navigation.js";

/** Not-found screen, for an unknown address or campaign id.
 *
 * @param {HTMLElement} root - Container the screen goes into
 */
function renderNotFound(root) {
  const text = document.createElement("p");
  text.textContent = "There is no campaign at this address.";

  document.title = "Not found · Vigla";
  root.replaceChildren(screenHeading("Not found"), text, backLink());
}

export { renderNotFound };
