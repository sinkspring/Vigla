import { isEqual } from "../model/equal.js";

/** How many characters of a long name stay visible after the cut. */
const NAME_END = 6;

/** A button of the views list; `data-action` and `data-id` say what it does.
 * The label is its tooltip and what a screen reader says.
 */
function viewButton(action, id, label) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.action = action;
  button.dataset.id = id;
  button.title = label;
  button.setAttribute("aria-label", label);
  return button;
}

/** A name in two parts, so CSS can cut a long one in the middle: the start
 * shrinks and ends in "…", the last characters always stay.
 */
function nameParts(name) {
  // Segments keep an emoji of several code points, such as a flag, in one piece
  const characters = Array.from(
    new Intl.Segmenter().segment(name),
    ({ segment }) => segment,
  );
  const start = document.createElement("span");
  start.className = "saved-view-name-start";
  start.textContent = characters.slice(0, -NAME_END).join("");
  const end = document.createElement("span");
  end.textContent = characters.slice(-NAME_END).join("");
  return [start, end];
}

/** An icon from the symbols in index.html. */
function icon(symbolId) {
  const namespace = "http://www.w3.org/2000/svg";
  const use = document.createElementNS(namespace, "use");
  use.setAttribute("href", `#${symbolId}`);
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.append(use);
  return svg;
}

/** One saved view: its name, which applies it, then the Rename and Delete icons.
 * The applied view is marked and has an Update icon too. When the current view
 * no longer matches it, it says "modified" and Update is enabled (ADR-035).
 *
 * @param {Object} savedView - `{ id, name, view }`
 * @param {Object} state - App state: `view`, `appliedViewId`
 * @returns {HTMLLIElement}
 */
function renderView({ id, name, view }, state) {
  const applied = id === state.appliedViewId;
  const isModified = applied && !isEqual(view, state.view);
  const apply = viewButton("apply", id, name);
  apply.className = "saved-view-name";
  apply.setAttribute("aria-pressed", String(applied));
  apply.append(...nameParts(name));

  const item = document.createElement("li");
  item.append(apply);
  if (isModified) {
    const modified = document.createElement("em");
    modified.id = "viewModified";
    modified.textContent = "modified";
    apply.setAttribute("aria-describedby", modified.id);
    item.append(modified);
  }

  const actions = [
    ["rename", "Rename"],
    ["delete", "Delete"],
  ];
  if (applied) actions.unshift(["update", "Update"]);
  for (const [action, label] of actions) {
    const button = viewButton(action, id, `${label} ${name}`);
    button.className = "saved-view-action";
    button.disabled = action === "update" && !isModified;
    button.append(icon(`icon-${action}`));
    item.append(button);
  }
  return item;
}

/** A line about the saved views as a whole. */
function message(text) {
  const line = document.createElement("p");
  line.className = "saved-views-message";
  line.textContent = text;
  return line;
}

/** Renders the saved views into `root`, with a message when some could not be
 * read or lost columns (ADR-023).
 *
 * @param {Object} state - App state: `savedViews`, `appliedViewId`, `view`
 * @param {HTMLElement} root - Container the list goes into
 */
function renderViews(state, root) {
  const { views, corrupted, columnsDropped, unavailable } = state.savedViews;
  const content = [];

  if (unavailable) content.push(message("Saved views are unavailable."));
  if (columnsDropped) {
    content.push(
      message("Some columns of the saved views could not be shown."),
    );
  }
  if (corrupted) {
    const line = message(
      "Some saved views could not be read and were skipped. ",
    );
    const remove = document.createElement("button");
    remove.type = "button";
    remove.dataset.action = "remove-corrupted";
    remove.textContent = "Remove corrupted";
    line.append(remove);
    content.push(line);
  }

  if (views.length > 0) {
    const list = document.createElement("ul");
    list.append(...views.map((savedView) => renderView(savedView, state)));
    content.push(list);
  } else if (!unavailable) {
    content.push(message("No saved views yet"));
  }
  root.replaceChildren(...content);
}

/** Moves focus to a saved view's name after the list was rendered again.
 *
 * @param {HTMLElement} root - Container of the list
 * @param {string} id
 */
function focusView(root, id) {
  const names = root.querySelectorAll('button[data-action="apply"]');
  [...names].find((button) => button.dataset.id === id)?.focus();
}

/** Opens the dialog that asks for a view's name.
 *
 * @param {HTMLDialogElement} dialog
 * @param {string} title - e.g. `"Save view"`
 * @param {string} name - The name to start with
 */
function openNameDialog(dialog, title, name) {
  dialog.querySelector("h2").textContent = title;
  dialog.querySelector('[role="alert"]').textContent = "";
  const input = dialog.querySelector("input");
  input.value = name;
  dialog.showModal();
  input.select();
}

/** Reads the name from the dialog, without spaces around it. A blank name is
 * reported at the field.
 *
 * @param {HTMLDialogElement} dialog
 * @returns {string} `""` when the name is blank
 */
function readName(dialog) {
  const input = dialog.querySelector("input");
  const name = input.value.trim();
  if (name === "") {
    input.value = "";
    input.reportValidity();
  }
  return name;
}

export { renderViews, focusView, openNameDialog, readName };
