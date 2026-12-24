import {
  deleteItem,
  isValidId,
  putItem,
  readItems,
  removeCorruptedItems,
} from "../../../shared/api/storage.js";
import { validateAnnotation, withDefaults } from "../model/annotation.js";

/** Where annotations live; the key is known only to this module (ADR-023). */
const STORAGE_KEY = "vigla:annotations";

/** Current stored shape; version 0 was a plain array of annotations (ADR-023). */
const VERSION = 1;

/** @typedef {import("../../../shared/api/storage.js").Store} Store */

/** Optional fields that get their default when missing (docs/domain.md, section 5). */
const OPTIONAL_FIELDS = [
  "endDate",
  "kind",
  "countries",
  "author",
  "campaignId",
];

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
  const { items, corrupted } = readItems(store, STORAGE_KEY);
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
  putItem(store, STORAGE_KEY, VERSION, normalized);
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
  deleteItem(store, STORAGE_KEY, VERSION, id);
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
  removeCorruptedItems(
    store,
    STORAGE_KEY,
    VERSION,
    (item) => toAnnotation(item) !== null,
  );
}

export {
  listAnnotations,
  saveAnnotation,
  deleteAnnotation,
  removeCorruptedAnnotations,
};
