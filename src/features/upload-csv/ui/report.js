/** Maximum rejected rows listed in the upload report. */
const REJECTED_ROWS_SHOWN = 100;

/** One problem as text: the field is named unless the reason already names it. */
function problemText({ field, reason }) {
  return field && !reason.includes(field) ? `${field}: ${reason}` : reason;
}

/** A file-level problem with its line number when it has one. */
function problemLine(problem) {
  const text = problemText(problem);
  return problem.line == null ? text : `Line ${problem.line}: ${text}`;
}

/** A heading element with its text set. */
function heading(level, text) {
  const element = document.createElement(level);
  element.textContent = text;
  return element;
}

/** A list of plain text items. */
function textList(items) {
  const list = document.createElement("ul");
  for (const item of items) {
    const li = document.createElement("li");
    li.textContent = item;
    list.append(li);
  }
  return list;
}

/** Adds the notes section when the report has notes. */
function appendNotes(section, notes) {
  if (notes.length === 0) return;
  section.append(heading("h3", "Notes"), textList(notes));
}

/**
 * The report of the last upload: rows accepted and rejected with line numbers
 * and reasons, uploaded campaign names, the notes, or a file-level problem.
 * All text from data goes in through `textContent` (ADR-017).
 *
 * @param {{ok: true, accepted: number, rejected: Array<Object>, notes: string[], campaigns: string[]} | {ok: false, problems: Array<Object>, notes: string[]}} report
 * @returns {HTMLElement}
 */
function renderUploadReport(report) {
  const section = document.createElement("section");
  section.className = "upload-report";
  section.setAttribute("aria-labelledby", "upload-report-heading");

  const title = heading("h2", "Upload report");
  title.id = "upload-report-heading";
  title.tabIndex = -1;
  section.append(title);

  if (!report.ok) {
    const message = document.createElement("p");
    message.textContent =
      "The file could not be imported. The current data is unchanged.";
    section.append(
      message,
      heading("h3", "Problems"),
      textList(report.problems.map(problemLine)),
    );
    appendNotes(section, report.notes);
    return section;
  }

  const summary = document.createElement("p");
  summary.textContent =
    report.accepted === 0
      ? `No rows accepted. Rows rejected: ${report.rejected.length}.`
      : `Rows accepted: ${report.accepted}. Rows rejected: ${report.rejected.length}.`;
  section.append(summary);

  if (report.rejected.length > 0) {
    section.append(
      heading("h3", "Rejected rows"),
      textList(
        report.rejected
          .slice(0, REJECTED_ROWS_SHOWN)
          .map(
            ({ line, problems }) =>
              `Line ${line}: ${problems.map(problemText).join("; ")}`,
          ),
      ),
    );
    const hidden = report.rejected.length - REJECTED_ROWS_SHOWN;
    if (hidden > 0) {
      const more = document.createElement("p");
      more.textContent = `${hidden} more rejected ${hidden === 1 ? "row" : "rows"} not shown.`;
      section.append(more);
    }
  }

  if (report.campaigns.length > 0) {
    section.append(heading("h3", "Campaigns"), textList(report.campaigns));
  }

  appendNotes(section, report.notes);
  return section;
}

/** Moves focus to the upload report heading so a screen reader announces it.
 *
 * @param {HTMLElement} root - Container holding the current screen
 */
function focusUploadReport(root) {
  root.querySelector(".upload-report h2")?.focus();
}

export { renderUploadReport, focusUploadReport };
