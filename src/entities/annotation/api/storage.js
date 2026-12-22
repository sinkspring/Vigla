import { validateAnnotation, withDefaults } from "../model/annotation.js";

/** Where annotations live; these keys are known only to this module (ADR-023). */
const STORAGE_KEY = "vigla:annotations";
const CORRUPT_KEY = "vigla:annotations:corrupt";

/** Current stored shape; version 0 was a plain array of annotations (ADR-023). */
const VERSION = 1;

/** Optional fields that get their default when missing (docs/domain.md, section 5). */
const OPTIONAL_FIELDS = [
  "endDate",
  "kind",
  "countries",
  "author",
  "campaignId",
];

/**
 * Whether a value can be an annotation id: a non-empty string.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
function isValidId(value) {
  return typeof value === "string" && value.length > 0;
}

/**
 * Whether a value is a timestamp the UI can format (docs/domain.md, section 5).
 *
 * @param {unknown} value
 * @returns {boolean}
 */
function isValidCreatedAt(value) {
  if (typeof value !== "string") return false;
  try {
    Temporal.Instant.from(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * The part of `localStorage` this module uses; tests pass an in-memory fake.
 *
 * @typedef {Object} Store
 * @property {(key: string) => string | null} getItem
 * @property {(key: string, value: string) => void} setItem
 */

/**
 * Writes the annotations in the current shape (ADR-023).
 *
 * @param {Store} store
 * @param {unknown[]} items
 */
function write(store, items) {
  store.setItem(STORAGE_KEY, JSON.stringify({ version: VERSION, items }));
}

/**
 * Appends one raw value to the corrupt log (ADR-023). The log is a JSON array
 * of strings, one per corruption, so an older backup is never overwritten. A
 * value that is already in the log is not added again.
 *
 * @param {Store} store
 * @param {string} entry
 */
function appendCorrupt(store, entry) {
  const raw = store.getItem(CORRUPT_KEY);
  const entries = [];
  if (raw != null) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) entries.push(...parsed);
      else entries.push(raw);
    } catch {
      entries.push(raw);
    }
  }
  if (entries.includes(entry)) return;
  entries.push(entry);
  store.setItem(CORRUPT_KEY, JSON.stringify(entries));
}

/**
 * Reads the stored items without checking them, so a save keeps the items it
 * does not understand. Unreadable data is appended to the corrupt log and
 * reported (ADR-023); bad data is returned, not thrown.
 *
 * @param {Store} store
 * @returns {{ items: unknown[], corrupted: boolean }}
 */
function readItems(store) {
  const raw = store.getItem(STORAGE_KEY);
  if (raw == null) return { items: [], corrupted: false };

  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    appendCorrupt(store, raw);
    return { items: [], corrupted: true };
  }

  // Version 0 stored a plain array; newer versions store `{ version, items }`.
  const items = Array.isArray(value) ? value : value?.items;
  if (!Array.isArray(items)) {
    appendCorrupt(store, raw);
    return { items: [], corrupted: true };
  }
  return { items, corrupted: false };
}

/**
 * Turns one stored item, or an annotation about to be saved, into a clean
 * annotation, or `null` when a required field (`id`, `createdAt`, `date` or
 * `text`) is invalid (ADR-021, ADR-023).
 * Invalid and missing optional fields get their defaults; the input is not
 * changed.
 *
 * @param {unknown} item
 * @returns {Object | null}
 */
function toAnnotation(item) {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return null;
  }
  if (!isValidId(item.id) || !isValidCreatedAt(item.createdAt)) return null;

  const { errors, warnings } = validateAnnotation(item);
  if (Object.keys(errors).length > 0) return null;

  const resets = { ...warnings };
  for (const field of OPTIONAL_FIELDS) {
    if (item[field] === undefined) resets[field] = "";
  }
  return withDefaults(item, resets);
}

/**
 * Lists the stored annotations in save order (ADR-023). An item with an invalid
 * required field is left out and reported through `corrupted`; missing optional
 * fields and invalid ones get their defaults.
 *
 * @param {Store} store
 * @returns {Promise<{ annotations: Object[], corrupted: boolean }>}
 */
async function listAnnotations(store) {
  const { items, corrupted } = readItems(store);
  const annotations = [];
  let badData = corrupted;

  for (const item of items) {
    const annotation = toAnnotation(item);
    if (annotation === null) badData = true;
    else annotations.push(annotation);
  }

  return { annotations, corrupted: badData };
}

/**
 * Validates one annotation and saves it, replacing the stored item with the
 * same `id` and appending it otherwise (ADR-021, ADR-022, ADR-023). An invalid
 * required field writes nothing and returns nothing; invalid or missing
 * optional fields are saved with their defaults, so storage only holds clean
 * items.
 *
 * @param {Store} store
 * @param {Object} annotation
 * @returns {Promise<void>}
 */
async function saveAnnotation(store, annotation) {
  const normalized = toAnnotation(annotation);
  if (normalized === null) return;

  const { items } = readItems(store);
  const index = items.findIndex((item) => item?.id === normalized.id);
  if (index === -1) items.push(normalized);
  else items[index] = normalized;
  write(store, items);
}

/**
 * Deletes the annotation with this `id`; an unknown id changes nothing
 * (ADR-023).
 *
 * @param {Store} store
 * @param {string} id
 * @returns {Promise<void>}
 */
async function deleteAnnotation(store, id) {
  const { items } = readItems(store);
  const remaining = items.filter((item) => item?.id !== id);
  if (remaining.length === items.length) return;
  write(store, remaining);
}

/**
 * Moves every stored item that is not a valid annotation to the corrupt log,
 * then writes only the valid items (ADR-023). The Notes section's Remove
 * corrupted button calls this; reporting the log is deferred.
 *
 * @param {Store} store
 * @returns {Promise<void>}
 */
async function removeCorruptedAnnotations(store) {
  const { items } = readItems(store);
  const valid = [];
  for (const item of items) {
    if (toAnnotation(item) === null) appendCorrupt(store, JSON.stringify(item));
    else valid.push(item);
  }
  write(store, valid);
}

export {
  listAnnotations,
  saveAnnotation,
  deleteAnnotation,
  removeCorruptedAnnotations,
};
