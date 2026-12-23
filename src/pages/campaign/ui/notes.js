import { KINDS } from "../../../entities/annotation/index.js";

/**
 * A day as the dates are written here: `"2026-10-21"` becomes `"21.10.2026"`.
 *
 * @param {string | Temporal.PlainDate} date
 * @returns {string}
 */
function formatDate(date) {
  const { day, month, year } = Temporal.PlainDate.from(date);
  return `${String(day).padStart(2, "0")}.${String(month).padStart(2, "0")}.${year}`;
}

/** The kind as it is shown: `"budget"` becomes `"Budget"`.
 *
 * @param {string} kind
 * @returns {string}
 */
function kindLabel(kind) {
  return kind[0].toUpperCase() + kind.slice(1);
}

/**
 * One annotation line: its date, or the range when there is an `endDate`,
 * then the kind, the text and an Edit button. Text from data goes in through
 * `textContent` (ADR-017).
 *
 * @param {Object} annotation
 * @returns {HTMLLIElement}
 */
function renderAnnotation({
  id,
  date,
  endDate,
  kind,
  text,
  createdAt,
  showAddedDate,
}) {
  const dateLine = document.createElement("span");
  dateLine.className = "annotation-date";
  dateLine.textContent = endDate
    ? `${formatDate(date)} – ${formatDate(endDate)}`
    : formatDate(date);

  const kindName = document.createElement("span");
  kindName.className = "annotation-kind";
  kindName.textContent = `${kindLabel(kind)}:`;

  const body = document.createElement("span");
  body.textContent = text;

  const edit = document.createElement("button");
  edit.type = "button";
  edit.className = "annotation-edit";
  edit.dataset.action = "edit";
  edit.dataset.id = id;
  edit.textContent = "Edit";

  const content = document.createElement("span");
  content.className = "annotation-content";
  content.append(dateLine, ": ", kindName, " ", body);
  if (showAddedDate !== false) {
    const added = document.createElement("em");
    added.className = "annotation-added";
    added.textContent = `added ${formatDate(
      Temporal.Instant.from(createdAt).toZonedDateTimeISO("UTC").toPlainDate(),
    )}`;
    content.append(" ", added);
  }

  const item = document.createElement("li");
  item.append(content, edit);
  return item;
}

/**
 * Puts a message under `control` and links it with `aria-describedby`; an
 * invalid control is also marked with `aria-invalid`. The kind lets a later
 * pass replace the messages of one kind and leave the other alone.
 *
 * @param {HTMLElement} control - A form control inside the form
 * @param {string} message
 * @param {"error" | "warning"} kind
 */
function addMessage(control, message, kind) {
  const note = document.createElement("p");
  note.className = "annotation-message";
  note.id = `${control.id}-message`;
  note.dataset.kind = kind;
  note.textContent = message;

  if (kind === "error") control.setAttribute("aria-invalid", "true");
  control.setAttribute("aria-describedby", note.id);
  control.insertAdjacentElement("afterend", note);
}

/**
 * Removes the messages of one kind and the links that point at them.
 *
 * @param {HTMLFormElement} form
 * @param {"error" | "warning"} kind
 */
function clearMessages(form, kind) {
  for (const note of form.querySelectorAll(`[data-kind="${kind}"]`)) {
    const control = note.previousElementSibling;
    if (control.getAttribute("aria-describedby") === note.id) {
      control.removeAttribute("aria-describedby");
    }
    if (kind === "error") control.removeAttribute("aria-invalid");
    note.remove();
  }
}

/**
 * An `<input>` named `name`, with a matching id for its label.
 *
 * @param {string} type
 * @param {string} name
 * @param {string} value
 * @returns {HTMLInputElement}
 */
function fieldInput(type, name, value) {
  const control = document.createElement("input");
  control.type = type;
  control.id = `annotation-${name}`;
  control.name = name;
  control.value = value;
  return control;
}

/**
 * One kind per option, with the current one selected.
 *
 * @param {string} value
 * @returns {HTMLSelectElement}
 */
function kindSelect(value) {
  const control = document.createElement("select");
  control.id = "annotation-kind";
  control.name = "kind";
  control.append(
    ...[...KINDS].map((kind) => new Option(kindLabel(kind), kind)),
  );
  control.value = value;
  return control;
}

/**
 * A label and its control.
 *
 * @param {string} labelText
 * @param {HTMLElement} control
 * @returns {HTMLDivElement}
 */
function field(labelText, control) {
  const label = document.createElement("label");
  label.htmlFor = control.id;
  label.textContent = labelText;

  const wrapper = document.createElement("div");
  wrapper.className = "annotation-field";
  if (control.type === "checkbox") {
    wrapper.classList.add("annotation-checkbox");
    wrapper.append(control, label);
  } else {
    wrapper.append(label, control);
  }
  return wrapper;
}

/**
 * The form for one annotation: prefilled when editing, empty for a new one.
 * `novalidate` leaves the checks to `validateAnnotation` (ADR-021); values are
 * read on submit (ADR-020).
 *
 * @param {Object | null} annotation - The annotation being edited, or null
 * @returns {HTMLFormElement}
 */
function annotationForm(annotation) {
  const date = fieldInput(
    "date",
    "date",
    annotation?.date ?? Temporal.Now.plainDateISO("UTC").toString(),
  );
  const endDate = fieldInput("date", "endDate", annotation?.endDate ?? "");
  const kind = kindSelect(annotation?.kind ?? "other");

  const text = document.createElement("textarea");
  text.id = "annotation-text";
  text.name = "text";
  text.rows = 3;
  text.value = annotation?.text ?? "";

  const showAddedDate = document.createElement("input");
  showAddedDate.type = "checkbox";
  showAddedDate.id = "annotation-showAddedDate";
  showAddedDate.name = "showAddedDate";
  showAddedDate.checked = annotation?.showAddedDate !== false;

  const save = document.createElement("button");
  save.type = "submit";
  save.textContent = "Save";

  const actions = document.createElement("div");
  actions.className = "annotation-actions";
  actions.append(save);

  for (const [action, label] of [
    ["cancel", "Cancel"],
    ["delete", "Delete"],
  ]) {
    if (action === "delete" && !annotation) continue;

    const button = document.createElement("button");
    button.type = "button";
    button.dataset.action = action;
    button.textContent = label;
    actions.append(button);
  }

  const form = document.createElement("form");
  form.className = "annotation-form";
  form.noValidate = true;
  form.append(
    field("Date", date),
    field("End date", endDate),
    field("Kind", kind),
    field("Note", text),
    field("Add note date", showAddedDate),
    actions,
  );
  return form;
}

/**
 * Shows one message under every field in `errors`, marks those fields invalid
 * and moves focus to the first of them (ADR-021). Messages from an earlier save
 * are removed, also when `errors` is empty. The messages go into the live form:
 * a blocked save changes no state, so nothing is re-rendered.
 *
 * @param {HTMLFormElement} form
 * @param {Object<string, string>} errors - `errors` from `validateAnnotation`
 */
function showErrors(form, errors) {
  clearMessages(form, "error");
  form.querySelector('[role="alert"]')?.remove();
  for (const [name, message] of Object.entries(errors)) {
    addMessage(form.elements[name], message, "error");
  }

  [...form.elements].find((control) => errors[control.name])?.focus();
}

/**
 * Shows a warning under every optional field that saving would reset to its
 * default, and removes the ones that no longer apply. Warnings never mark a
 * field invalid and never block saving (ADR-021); a saved annotation drops them
 * with the form.
 *
 * @param {HTMLFormElement} form
 * @param {Object<string, string>} warnings - `warnings` from `validateAnnotation`
 */
function showWarnings(form, warnings) {
  clearMessages(form, "warning");
  for (const [name, message] of Object.entries(warnings)) {
    addMessage(
      form.elements[name],
      `${message} — it will be reset to the default`,
      "warning",
    );
  }
}

/**
 * Shows that a change to the notes was not stored: in the form when it is open,
 * otherwise under the section's header. Nothing is re-rendered, so the
 * typed text stays (ADR-034).
 *
 * @param {HTMLElement} root - Container holding the campaign screen
 * @param {string} text
 */
function showStorageProblem(root, text) {
  const section = root.querySelector(".annotations");
  section.querySelector('[role="alert"]')?.remove();

  const message = document.createElement("p");
  message.className = "annotation-message";
  message.role = "alert";
  message.textContent = text;

  const form = section.querySelector(".annotation-form");
  if (form) form.append(message);
  else section.querySelector(".annotations-header").after(message);
}

/**
 * The notes section of a campaign screen: the list (or a line when it is empty),
 * "Add note", and the form once it is open. It is rebuilt with the screen on
 * every render (ADR-018), so the app listens on a parent element instead of the
 * form.
 *
 * @param {Object[]} annotations - See annotationsFor
 * @param {Object} [state] - The form's state
 * @param {string | null} [state.editingId] - Id of the annotation being edited
 * @param {boolean} [state.open] - The form is shown
 * @param {boolean} [state.corrupted] - Some stored annotations could not be read
 * @param {boolean} [state.unavailable] - The storage could not be read at startup
 * @returns {HTMLElement}
 */
function renderAnnotations(
  annotations,
  {
    editingId = null,
    open = false,
    corrupted = false,
    unavailable = false,
  } = {},
) {
  const heading = document.createElement("h3");
  heading.textContent = "Notes";

  const list = document.createElement(annotations.length > 0 ? "ul" : "p");
  if (annotations.length > 0) list.append(...annotations.map(renderAnnotation));
  else if (!unavailable) list.textContent = "No notes yet";

  const header = document.createElement("div");
  header.className = "annotations-header";
  header.append(heading);

  const section = document.createElement("section");
  section.className = "annotations";
  section.append(header);

  if (corrupted || unavailable) {
    const message = document.createElement("p");
    message.className = "annotation-message";
    message.textContent = unavailable
      ? "Saved notes are unavailable."
      : "Some saved notes could not be read and were skipped.";
    section.prepend(message);
  }

  if (open) {
    const edited = annotations.find((a) => a.id === editingId) ?? null;
    section.append(list, annotationForm(edited));
  } else {
    const add = document.createElement("button");
    add.type = "button";
    add.className = "annotation-add";
    add.dataset.action = "create";
    add.textContent = "Add note";
    header.append(add);

    if (corrupted) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "annotation-remove-corrupted";
      remove.dataset.action = "remove-corrupted";
      remove.textContent = "Remove corrupted";
      header.append(remove);
    }

    section.append(list);
  }
  return section;
}

/** Reads the form into an annotation draft (ADR-020): dates as
 * `"YYYY-MM-DD"` strings, an empty end date as `null`, text trimmed, the
 * checkbox as a boolean.
 *
 * @param {HTMLFormElement} form
 * @returns {Object}
 */
function readDraft(form) {
  const { date, endDate, kind, text, showAddedDate } = form.elements;
  return {
    date: date.value,
    endDate: endDate.value || null,
    kind: kind.value,
    text: text.value.trim(),
    showAddedDate: showAddedDate.checked,
  };
}

/** Moves focus into the notes section after a render: the first form field when
 * the form is open, the Add note button when it is closed.
 *
 * @param {HTMLElement} root - Container holding the campaign screen
 */
function focusNotes(root) {
  const target =
    root.querySelector(".annotation-form input") ??
    root.querySelector(".annotation-add");
  target?.focus();
}

export {
  showErrors,
  showWarnings,
  showStorageProblem,
  renderAnnotations,
  readDraft,
  focusNotes,
};
