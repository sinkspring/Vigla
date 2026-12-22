/** Changes to the notes part of the app state: `annotations`, `editingId` and
 * `formOpen`. Each returns a new state.
 */

/** Opens the note form, empty or for the note being edited.
 *
 * @param {Object} state - App state
 * @param {string | null} [editingId] - The note to edit; null for a new one
 * @returns {Object} A new state
 */
function openForm(state, editingId = null) {
  return { ...state, editingId, formOpen: true };
}

/** Closes the note form.
 *
 * @param {Object} state - App state
 * @returns {Object} A new state
 */
function closeForm(state) {
  return { ...state, editingId: null, formOpen: false };
}

/** The note a submitted form describes: the edited one with the new values, or
 * a new one for the open campaign.
 *
 * @param {Object} state - App state: `annotations`, `editingId`, `screen`
 * @param {Object} values - Form values after `withDefaults`
 * @param {{id: string, createdAt: string}} created - Used only for a new note
 * @returns {Object}
 */
function noteFromForm(state, values, { id, createdAt }) {
  const edited = state.annotations.find((a) => a.id === state.editingId);
  if (edited) return { ...edited, ...values };
  return {
    ...values,
    id,
    createdAt,
    campaignId: state.screen.id,
    countries: [],
    author: null,
  };
}

/** Replaces the note with the same id, or adds it at the end.
 *
 * @param {Object} state - App state
 * @param {Object} note
 * @returns {Object} A new state
 */
function putNote(state, note) {
  const known = state.annotations.some((a) => a.id === note.id);
  return {
    ...state,
    annotations: known
      ? state.annotations.map((a) => (a.id === note.id ? note : a))
      : [...state.annotations, note],
  };
}

/** Removes the note with this id.
 *
 * @param {Object} state - App state
 * @param {string} id
 * @returns {Object} A new state
 */
function removeNote(state, id) {
  return {
    ...state,
    annotations: state.annotations.filter((a) => a.id !== id),
  };
}

export { openForm, closeForm, noteFromForm, putNote, removeNote };
