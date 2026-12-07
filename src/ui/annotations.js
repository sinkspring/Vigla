import { Temporal } from "@js-temporal/polyfill";

/**
 * The annotations a campaign screen shows: its own and the global ones
 * (`campaignId: null`), newest first.
 *
 * @param {Object[]} annotations - All annotations in state
 * @param {string} campaignId - Id of the campaign whose screen is shown
 * @returns {Object[]}
 */
export function annotationsFor(annotations, campaignId) {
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
export function annotatedDates(annotations) {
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

/**
 * One annotation line: its date, or the range when there is an `endDate`,
 * then the text. Text from data goes in through `textContent` (ADR-017).
 *
 * @param {Object} annotation
 * @returns {HTMLLIElement}
 */
function renderAnnotation(annotation) {
  const date = document.createElement("span");
  date.className = "annotation-date";
  date.textContent = annotation.endDate
    ? `${annotation.date} – ${annotation.endDate}`
    : annotation.date;

  const text = document.createElement("span");
  text.textContent = annotation.text;

  const item = document.createElement("li");
  item.append(date, ": ", text);
  return item;
}

/**
 * The notes section of a campaign screen: one line per annotation. Call it
 * only when there are annotations; a screen without notes has no section.
 *
 * @param {Object[]} annotations - See {@link annotationsFor}
 * @returns {HTMLElement}
 */
export function renderAnnotations(annotations) {
  const heading = document.createElement("h3");
  heading.textContent = "Notes";

  const list = document.createElement("ul");
  list.append(...annotations.map(renderAnnotation));

  const section = document.createElement("section");
  section.className = "annotations";
  section.append(heading, list);
  return section;
}
