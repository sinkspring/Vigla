/** The currency block's elements, looked up once at startup.
 *
 * @typedef {Object} CurrencyElements
 * @property {HTMLElement} block - The selector with its label and note
 * @property {HTMLSelectElement} select
 * @property {HTMLElement} note
 * @property {HTMLElement} home - Where the block sits on the list screen
 */

/** Writes the selector's value and state and the note beside it. An unchanged
 * note is not written again, so a screen reader doesn't repeat it.
 *
 * @param {CurrencyElements} elements
 * @param {{value: string, disabled: boolean, note: string}} controls - See currencyControls
 */
function fillCurrency(elements, { value, disabled, note }) {
  elements.select.disabled = disabled;
  elements.select.value = value;
  if (elements.note.textContent !== note) elements.note.textContent = note;
}

/** Puts the currency block under the search or the campaign back link.
 *
 * @param {CurrencyElements} elements
 * @param {HTMLElement} root - Container holding the current screen
 */
function placeCurrency({ block, home }, root) {
  const target = root.querySelector(".campaign-currency") ?? home;
  if (block.parentElement !== target) target.append(block);
}

/** Focuses the selector unless the user has moved focus elsewhere since.
 *
 * @param {CurrencyElements} elements
 */
function refocusCurrency({ select }) {
  if (document.activeElement === document.body) select.focus();
}

export { fillCurrency, placeCurrency, refocusCurrency };
