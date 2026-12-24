import { describe, expect, test } from "vitest";
import { defaultView } from "../../../entities/campaign/index.js";
import { isEqual } from "./equal.js";

/** A fresh copy of the default view, the shape of a saved view's `view`. */
const view = () => structuredClone(defaultView);

describe("isEqual", () => {
  test("key order doesn't matter", () => {
    const first = view();
    const second = {
      search: first.search,
      filters: {
        countries: first.filters.countries,
        networks: first.filters.networks,
        range: first.filters.range,
      },
      sort: { direction: first.sort.direction, column: first.sort.column },
      columns: first.columns,
    };
    expect(isEqual(first, second)).toBe(true);
  });

  test("nested filters are compared by value", () => {
    const first = view();
    first.filters.networks = ["unity"];
    first.filters.countries = ["US"];
    const second = structuredClone(first);
    expect(isEqual(first, second)).toBe(true);

    second.filters.countries = ["GB"];
    expect(isEqual(first, second)).toBe(false);
  });

  test("array order in networks matters", () => {
    const first = view();
    first.filters.networks = ["unity", "meta"];
    const second = structuredClone(first);
    expect(isEqual(first, second)).toBe(true);

    second.filters.networks.reverse();
    expect(isEqual(first, second)).toBe(false);
  });

  test("a missing field makes the views different", () => {
    const first = view();
    const second = view();
    delete second.search;
    expect(isEqual(first, second)).toBe(false);
  });

  test("null against an absent field is different", () => {
    const openStart = view();
    openStart.filters.range = {
      kind: "fixed",
      from: null,
      to: "2026-09-30",
    };
    const absent = structuredClone(openStart);
    delete absent.filters.range.from;
    expect(isEqual(openStart, absent)).toBe(false);
    expect(isEqual(openStart, structuredClone(openStart))).toBe(true);
  });

  test.each([
    ["all", { kind: "all" }, { kind: "last", days: 7 }],
    [
      "last",
      { kind: "last", days: 30 },
      { kind: "fixed", from: "2026-09-01", to: "2026-09-30" },
    ],
    [
      "fixed",
      { kind: "fixed", from: "2026-09-01", to: "2026-09-30" },
      { kind: "all" },
    ],
  ])(
    "a %s date range changed and changed back is equal again",
    (_, saved, changed) => {
      const savedView = view();
      savedView.filters.range = structuredClone(saved);
      const current = structuredClone(savedView);
      current.filters.range = structuredClone(changed);
      expect(isEqual(savedView, current)).toBe(false);

      current.filters.range = structuredClone(saved);
      expect(isEqual(savedView, current)).toBe(true);
    },
  );

  test.each([
    [[], {}],
    [null, {}],
    [["unity"], ["unity", "meta"]],
    [{ days: 7 }, { days: "7" }],
    [{ from: undefined }, { to: undefined }],
  ])("%j and %j are different, in both orders", (first, second) => {
    expect(isEqual(first, second)).toBe(false);
    expect(isEqual(second, first)).toBe(false);
  });

  test("a view equals its JSON round trip", () => {
    const original = view();
    original.filters.range = {
      kind: "fixed",
      from: "2026-09-01",
      to: null,
    };
    expect(isEqual(original, JSON.parse(JSON.stringify(original)))).toBe(true);
  });
});
