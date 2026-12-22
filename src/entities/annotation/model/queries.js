/**
 * The annotations a campaign screen shows: its own and the global ones
 * (`campaignId: null`), newest first.
 *
 * @param {Object[]} annotations - All annotations in state
 * @param {string} campaignId - Id of the campaign whose screen is shown
 * @returns {Object[]}
 */
function annotationsFor(annotations, campaignId) {
  return annotations
    .filter((a) => a.campaignId === campaignId || a.campaignId === null)
    .sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Every date these annotations cover: the `date` itself and, for a multi-day
 * annotation, each day up to and including `endDate` (ADR-014).
 *
 * @param {Object[]} annotations
 * @returns {Set<string>} `"YYYY-MM-DD"` strings
 */
function annotatedDates(annotations) {
  const dates = new Set();
  for (const { date, endDate } of annotations) {
    dates.add(date);
    if (!endDate) continue;

    const last = Temporal.PlainDate.from(endDate);
    let day = Temporal.PlainDate.from(date).add({ days: 1 });
    while (Temporal.PlainDate.compare(day, last) <= 0) {
      dates.add(day.toString());
      day = day.add({ days: 1 });
    }
  }
  return dates;
}

export { annotationsFor, annotatedDates };
