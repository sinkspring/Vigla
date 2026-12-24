/** Wraps `fn` so that it runs once, `ms` milliseconds after the last call, with
 * that call's arguments.
 *
 * @param {Function} fn
 * @param {number} ms
 * @returns {(...args: any[]) => void}
 */
function debounce(fn, ms) {
  let timerId;

  return function (...args) {
    clearTimeout(timerId);
    timerId = setTimeout(() => fn(...args), ms);
  };
}

export { debounce };
