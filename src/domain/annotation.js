import { Temporal } from "@js-temporal/polyfill";

const MAX_TEXT_LENGTH = 280;

/** An annotation outside these years is a typo, not a note; both ends are allowed. */
const MIN_DATE = Temporal.PlainDate.from("2015-01-01");
const MAX_DATE = Temporal.PlainDate.from("2050-12-31");

/** Data and storage use one canonical shape, so other Temporal input forms are not accepted (ADR-014). */
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Every kind an annotation can have (docs/domain.md, section 5). */
export const KINDS = new Set([
  "bid",
  "budget",
  "creative",
  "targeting",
  "release",
  "external",
  "data",
  "other",
]);

/** Defaults for the optional fields (docs/domain.md, section 5). */
const DEFAULTS = {
  endDate: null,
  kind: "other",
  countries: [],
  author: null,
  campaignId: null,
};

/**
 * One annotation draft, with dates as `"YYYY-MM-DD"` strings (ADR-014).
 * See docs/domain.md, section 5 for the fields and their defaults.
 *
 * @typedef {Object} AnnotationDraft
 * @property {string} [id]
 * @property {string} [date]
 * @property {string} [text]
 * @property {string} [createdAt]
 * @property {string | null} [campaignId]
 * @property {string} [kind]
 * @property {string[]} [countries]
 * @property {string | null} [endDate]
 * @property {string | null} [author]
 */

/**
 * Result of {@link validateAnnotation}.
 *
 * @typedef {Object} AnnotationValidation
 * @property {Object<string, string>} errors - One message per invalid required field
 * @property {Object<string, string>} warnings - One message per invalid optional field
 */

/** Parses a canonical date string, returning null when it is missing, not `"YYYY-MM-DD"`,
 * or not a real calendar date.
 *
 * @param {unknown} value
 * @returns {Temporal.PlainDate | null}
 */
function parseDate(value) {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) return null;
  try {
    return Temporal.PlainDate.from(value);
  } catch {
    return null;
  }
}

/** Whether a parsed date falls in the years annotations may use, both ends included.
 *
 * @param {Temporal.PlainDate} date
 * @returns {boolean}
 */
function isWithinYears(date) {
  return (
    Temporal.PlainDate.compare(date, MIN_DATE) >= 0 &&
    Temporal.PlainDate.compare(date, MAX_DATE) <= 0
  );
}

/** Whether a countries value is a list of ISO alpha-2 codes; missing means "all countries",
 * while `null` is not a valid value and gets the default.
 *
 * @param {unknown} countries
 * @returns {boolean}
 */
function isValidCountries(countries) {
  if (countries === undefined) return true;
  return (
    Array.isArray(countries) &&
    countries.every((code) => /^[A-Z]{2}$/.test(code))
  );
}

/**
 * Checks one annotation draft (ADR-021). Required fields (date, text) go into
 * `errors` and block saving; invalid optional fields go into `warnings` and are
 * reset with {@link withDefaults}. Dates must fall between 2015-01-01 and
 * 2050-12-31. Both objects are empty when the draft is valid.
 *
 * @param {AnnotationDraft} draft
 * @returns {AnnotationValidation}
 */
export function validateAnnotation(draft) {
  const errors = {};
  const warnings = {};

  const date = parseDate(draft.date);
  if (!draft.date) errors.date = "Required field";
  else if (!date) errors.date = "Not a valid date";
  else if (!isWithinYears(date))
    errors.date = "Date must be between 2015 and 2050";

  const text = typeof draft.text === "string" ? draft.text.trim() : "";
  if (!text) errors.text = "Required field";
  else if (text.length > MAX_TEXT_LENGTH)
    errors.text = "280 characters at most";

  if (draft.endDate != null) {
    const endDate = parseDate(draft.endDate);
    if (!endDate) warnings.endDate = "Not a valid date";
    else if (!isWithinYears(endDate))
      warnings.endDate = "End date must be between 2015 and 2050";
    else if (date && Temporal.PlainDate.compare(endDate, date) < 0)
      warnings.endDate = "End date is before the start date";
  }

  if (draft.kind !== undefined && !KINDS.has(draft.kind))
    warnings.kind = "Unknown kind";

  if (!isValidCountries(draft.countries))
    warnings.countries = "Expected ISO alpha-2 codes";

  return { errors, warnings };
}

/**
 * Returns a copy of the draft with every optional field named in `warnings`
 * reset to its default. The input is not changed; its `countries` array is
 * copied, so changing the result cannot change the input.
 *
 * @param {AnnotationDraft} draft
 * @param {Object<string, string>} warnings - The warnings from {@link validateAnnotation}
 * @returns {AnnotationDraft}
 */
export function withDefaults(draft, warnings) {
  const result = { ...draft };
  if (Array.isArray(draft.countries)) result.countries = [...draft.countries];
  for (const field of Object.keys(warnings)) {
    if (Object.hasOwn(DEFAULTS, field)) {
      const value = DEFAULTS[field];
      result[field] = Array.isArray(value) ? [...value] : value;
    }
  }
  return result;
}
