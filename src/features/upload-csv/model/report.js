/** The report of an upload that failed as a whole; the current data stays.
 *
 * @param {Array<{line: number | null, field: string | null, reason: string}>} problems
 * @param {Array<string>} [notes]
 * @returns {{ok: false, problems: Array<Object>, notes: Array<string>}}
 */
function failedReport(problems, notes = []) {
  return { ok: false, problems, notes };
}

/** A problem with the file as a whole, not with a line or a field. */
function fileProblem(reason) {
  return { line: null, field: null, reason };
}

/** What is wrong with the export date before the file is read, or null.
 *
 * @param {string} exportDate - `"YYYY-MM-DD"`, or `""` when the field is empty
 * @param {Temporal.PlainDate} today
 * @returns {{line: null, field: null, reason: string} | null}
 */
function exportDateProblem(exportDate, today) {
  if (!exportDate) return fileProblem("Enter the day the export was made.");
  // Temporal can't read a year longer than four digits, which Safari may let through
  if (
    exportDate.length > "YYYY-MM-DD".length ||
    Temporal.PlainDate.compare(Temporal.PlainDate.from(exportDate), today) > 0
  ) {
    return fileProblem("The day the export was made cannot be in the future.");
  }
  return null;
}

/** The upload report for an import result. A file with a date after the export
 * date fails as a whole.
 *
 * @param {Object} result - See importCsv
 * @param {string} exportDate - `"YYYY-MM-DD"`
 * @returns {Object} See renderUploadReport
 */
function uploadReport(result, exportDate) {
  if (!result.ok) return failedReport(result.problems, result.notes);

  const { asOf, campaigns } = result.dataset;
  if (
    asOf !== null &&
    Temporal.PlainDate.compare(
      Temporal.PlainDate.from(exportDate),
      Temporal.PlainDate.from(asOf),
    ) < 0
  ) {
    return failedReport(
      [
        fileProblem(
          `The day the export was made is before the latest date in the file (${asOf}).`,
        ),
      ],
      result.report.notes,
    );
  }
  return {
    ok: true,
    ...result.report,
    campaigns: campaigns.map((c) => c.name),
  };
}

export { failedReport, fileProblem, exportDateProblem, uploadReport };
