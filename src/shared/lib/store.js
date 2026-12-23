/** Holds one state object and tells its listeners about every change (ADR-033).
 *
 * `setState` takes some top-level fields, or a function that gets the current
 * state and returns them. Fields it doesn't name stay; a nested object is
 * replaced as a whole, so copy its other fields.
 *
 * `subscribe` adds a listener and returns a function that removes it. Every
 * `setState` calls the listeners with the current and the previous state before
 * it returns.
 *
 * @param {Object} initialState
 * @returns {{
 *   getState: () => Object,
 *   setState: (change: Object | ((previous: Object) => Object)) => void,
 *   subscribe: (listener: (state: Object, previous: Object) => void) => () => void,
 * }}
 */
function createStore(initialState) {
  let state = initialState;
  const listeners = new Set();

  function getState() {
    return state;
  }

  function setState(change) {
    const previous = state;
    const partial = typeof change === "function" ? change(previous) : change;
    state = { ...previous, ...partial };
    // Reads `state` on each call: a listener may have changed it again
    for (const listener of listeners) listener(state, previous);
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  return { getState, setState, subscribe };
}

export { createStore };
