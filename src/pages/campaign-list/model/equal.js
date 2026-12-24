/** Whether two plain-data values are equal (ADR-035). Key order doesn't matter,
 * array order does, and `null` differs from a missing field.
 *
 * @param {unknown} first - JSON-like data: objects, arrays, strings, numbers, booleans, null
 * @param {unknown} second
 * @returns {boolean}
 */
function isEqual(first, second) {
  if (first === second) return true;
  if (typeof first !== "object" || typeof second !== "object") return false;
  if (first === null || second === null) return false;
  if (Array.isArray(first) !== Array.isArray(second)) return false;

  const keys = Object.keys(first);
  return (
    keys.length === Object.keys(second).length &&
    keys.every(
      (key) => Object.hasOwn(second, key) && isEqual(first[key], second[key]),
    )
  );
}

export { isEqual };
