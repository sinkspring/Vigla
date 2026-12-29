/** Builds a comparator for `Array.prototype.sort` / `toSorted`. Numbers sort
 * numerically, numbers before strings, strings with `localeCompare`, and
 * null/undefined go last in both directions.
 *
 * @param getValue - Picks the value to sort by, e.g. `(row) => row.cells.cpi.value`
 * @param direction - `"asc"` (default) or `"desc"`
 * @returns Comparator: negative if `a` goes first, positive if `b` goes first, 0 to keep order
 */
function compareBy<T>(
  getValue: (item: T) => number | string | null | undefined,
  direction: "asc" | "desc" = "asc",
): (a: T, b: T) => number {
  const sign = direction === "desc" ? -1 : 1;
  return (a, b) => {
    const x = getValue(a);
    const y = getValue(b);
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    if (typeof x === "string" && typeof y === "string")
      return sign * x.localeCompare(y);
    if (typeof x === "number" && typeof y === "number") return sign * (x - y);
    return sign * (typeof x === "number" ? -1 : 1);
  };
}

/** Returns a sorted copy of `rows`; the input array is not changed. Equal values keep their order (stable sort).
 *
 * @param rows - Items to sort, of any type
 * @param getValue - Picks the value to sort by, see `compareBy`
 * @param direction - `"asc"` (default) or `"desc"`
 * @returns New array with the same items in sorted order
 */
function sortRows<T>(
  rows: T[],
  getValue: (item: T) => number | string | null | undefined,
  direction: "asc" | "desc" = "asc",
): T[] {
  return rows.toSorted(compareBy(getValue, direction));
}

export { compareBy, sortRows };
