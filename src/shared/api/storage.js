/**
 * The part of `localStorage` the storage modules use; tests pass an in-memory
 * fake.
 *
 * @typedef {Object} Store
 * @property {(key: string) => string | null} getItem
 * @property {(key: string, value: string) => void} setItem
 */

/**
 * Whether a value can be the id of a stored item: a non-empty string.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
function isValidId(value) {
  return typeof value === "string" && value.length > 0;
}

/**
 * Writes the items under a key as `{ version, items }` (ADR-023).
 *
 * @param {Store} store
 * @param {string} key
 * @param {number} version - The stored shape's version
 * @param {unknown[]} items
 */
function writeItems(store, key, version, items) {
  store.setItem(key, JSON.stringify({ version, items }));
}

/**
 * Appends one raw value to the key's corrupt log, `<key>:corrupt` (ADR-023).
 * The log is a JSON array of strings, one per corruption, so an older backup is
 * never overwritten. A value that is already in the log is not added again.
 *
 * @param {Store} store
 * @param {string} key
 * @param {string} entry
 */
function appendCorrupt(store, key, entry) {
  const corruptKey = `${key}:corrupt`;
  const raw = store.getItem(corruptKey);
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
  store.setItem(corruptKey, JSON.stringify(entries));
}

/**
 * Reads the stored items without checking them, so a save keeps the items it
 * does not understand. Unreadable data is appended to the corrupt log and
 * reported (ADR-023); bad data is returned, not thrown.
 *
 * @param {Store} store
 * @param {string} key
 * @returns {{ items: unknown[], corrupted: boolean }}
 */
function readItems(store, key) {
  const raw = store.getItem(key);
  if (raw == null) return { items: [], corrupted: false };

  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    appendCorrupt(store, key, raw);
    return { items: [], corrupted: true };
  }

  // Annotations of version 0 were a plain array; `{ version, items }` came later.
  const items = Array.isArray(value) ? value : value?.items;
  if (!Array.isArray(items)) {
    appendCorrupt(store, key, raw);
    return { items: [], corrupted: true };
  }
  return { items, corrupted: false };
}

/**
 * Saves one item, replacing the stored item with the same `id` and appending it
 * otherwise (ADR-022).
 *
 * @param {Store} store
 * @param {string} key
 * @param {number} version - The stored shape's version
 * @param {{ id: string }} item
 */
function putItem(store, key, version, item) {
  const { items } = readItems(store, key);
  const index = items.findIndex((stored) => stored?.id === item.id);
  if (index === -1) items.push(item);
  else items[index] = item;
  writeItems(store, key, version, items);
}

/**
 * Deletes the item with this `id`; an unknown id changes nothing.
 *
 * @param {Store} store
 * @param {string} key
 * @param {number} version - The stored shape's version
 * @param {string} id
 */
function deleteItem(store, key, version, id) {
  const { items } = readItems(store, key);
  const remaining = items.filter((item) => item?.id !== id);
  if (remaining.length === items.length) return;
  writeItems(store, key, version, remaining);
}

/**
 * Moves every stored item that is not valid to the corrupt log, then writes
 * only the valid items (ADR-023).
 *
 * @param {Store} store
 * @param {string} key
 * @param {number} version - The stored shape's version
 * @param {(item: unknown) => boolean} isValid
 */
function removeCorruptedItems(store, key, version, isValid) {
  const { items } = readItems(store, key);
  const valid = [];
  for (const item of items) {
    if (isValid(item)) valid.push(item);
    else appendCorrupt(store, key, JSON.stringify(item));
  }
  writeItems(store, key, version, valid);
}

export { isValidId, readItems, putItem, deleteItem, removeCorruptedItems };
