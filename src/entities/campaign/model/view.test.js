import { describe, expect, test } from "vitest";
import {
  defaultView,
  currentSort,
  tableOptions,
  campaignTableOptions,
  campaignLabel,
  nextSort,
  fitFilters,
} from "./view.js";
import { buildTable } from "./table.js";
import { fixture, asOf, campaigns } from "./fixture.js";

test("view survives a JSON round trip", () => {
  expect(JSON.parse(JSON.stringify(defaultView))).toEqual(defaultView);
});

test("default view is a valid table config", () => {
  const state = { rows: fixture, asOf, campaigns, view: defaultView };
  expect(() => buildTable(fixture, tableOptions(state))).not.toThrow();
});

test("tableOptions gives rows their campaign names and networks", () => {
  const state = { rows: fixture, asOf, campaigns, view: defaultView };
  const table = buildTable(fixture, tableOptions(state));
  const row = table.rows.find((r) => r.key === "applovin:5f8a66qb");
  expect(row.label).toBe("US_Puzzle,Android_ROAS");
  expect(row.attributes.network).toBe("applovin");
});

describe("name search", () => {
  const tableFor = (search) =>
    buildTable(
      fixture,
      tableOptions({
        rows: fixture,
        asOf,
        campaigns,
        view: { ...defaultView, search },
      }),
    );

  test.each(["puzzle", "PUZZLE", "  puzzle "])(
    "%j finds the four puzzle campaigns; the total covers only them",
    (search) => {
      const table = tableFor(search);
      expect(table.rows).toHaveLength(4);
      expect(table.total.cells.spend.value).toBe(25000);
    },
  );

  test("a blank search keeps every campaign", () => {
    expect(tableFor("   ").rows).toHaveLength(7);
  });

  test("no match leaves no rows", () => {
    expect(tableFor("tiktok").rows).toEqual([]);
  });

  test("a search matches a campaign that only the rows know by its id", () => {
    const state = {
      rows: fixture,
      asOf,
      campaigns: [],
      view: { ...defaultView, search: "applovin:5f8a66qb" },
    };
    const table = buildTable(fixture, tableOptions(state));

    expect(table.rows.map((row) => row.key)).toEqual(["applovin:5f8a66qb"]);
    expect(table.rows[0].label).toBe("applovin:5f8a66qb");
  });
});

describe("nextSort", () => {
  const sort = { column: "spend", direction: "desc" };

  test.each([
    ["cpi", "desc"],
    ["roasD7", "desc"],
    ["label", "asc"],
    ["network", "asc"],
  ])("a new column %s starts %s", (column, direction) => {
    expect(nextSort(sort, column)).toEqual({ column, direction });
  });

  test.each([
    ["asc", "desc"],
    ["desc", "asc"],
  ])("the same column flips %s → %s", (from, to) => {
    expect(nextSort({ column: "cpi", direction: from }, "cpi")).toEqual({
      column: "cpi",
      direction: to,
    });
  });
});

describe("campaignTableOptions", () => {
  const id = "applovin:5f8a66qb";
  const state = { rows: fixture, asOf, campaigns, view: defaultView };

  test("one row per day of the campaign, newest first", () => {
    const options = campaignTableOptions(state, id);
    const table = buildTable(fixture.toReversed(), options);
    expect(table.rows.map((r) => r.key)).toEqual([
      "2026-11-02",
      "2026-10-22",
      "2026-10-21",
      "2026-10-20",
    ]);
  });

  test("the daily total equals the campaign's row in the list", () => {
    const list = buildTable(fixture, tableOptions(state));
    const days = buildTable(fixture, campaignTableOptions(state, id));
    expect(days.total.cells).toEqual(list.rows.find((r) => r.key === id).cells);
  });

  test("the list's dates, network, search and sort don't apply", () => {
    const view = {
      ...defaultView,
      sort: { column: "network", direction: "asc" },
      filters: {
        ...defaultView.filters,
        from: "2026-10-01",
        to: "2026-10-01",
        networks: ["meta"],
      },
      search: "tiktok",
    };
    const options = campaignTableOptions(
      { rows: fixture, asOf, campaigns, view },
      id,
    );
    expect(buildTable(fixture, options).rows).toHaveLength(4);
  });
});

describe("hidden columns", () => {
  const baseState = { rows: fixture, asOf, campaigns, view: defaultView };
  const withoutRevenue = ["date", "campaignId", "country", "spend", "installs"];
  const keys = (table) => table.columns.map((column) => column.key);

  test("the sample's fields show every current column", () => {
    const table = buildTable(fixture, tableOptions(baseState));
    expect(keys(table)).toEqual([
      "spend",
      "installs",
      "cpi",
      "cpm",
      "ipm",
      "rrD7",
      "payerRateD7",
      "cppuD7",
      "revenueD7",
      "roasD7",
      "arpuD7",
    ]);
  });

  test("view.sort on roasD7 falls back to the default when revenue is hidden", () => {
    const view = {
      ...defaultView,
      sort: { column: "roasD7", direction: "asc" },
    };
    const state = { ...baseState, fields: withoutRevenue, view };
    const options = tableOptions(state);
    expect(options.sort).toEqual(defaultView.sort);
    expect(currentSort(state)).toEqual(defaultView.sort);
    expect(() => buildTable(fixture, options)).not.toThrow();
  });

  test("hiding doesn't change view.columns; the columns come back with the sample", () => {
    const view = structuredClone(defaultView);
    const hiddenState = { ...baseState, fields: withoutRevenue, view };
    const hidden = buildTable(fixture, tableOptions(hiddenState));
    expect(keys(hidden)).not.toContain("revenueD7");
    expect(view.columns).toEqual(defaultView.columns);

    const sample = buildTable(fixture, tableOptions({ ...baseState, view }));
    expect(keys(sample)).toContain("revenueD7");
  });

  test("the campaign daily table hides the same columns as the list", () => {
    const state = { ...baseState, fields: withoutRevenue };
    const table = buildTable(
      fixture,
      campaignTableOptions(state, "applovin:5f8a66qb"),
    );
    expect(keys(table)).not.toContain("revenueD7");
  });

  test("a visible metric sort is kept with the sample's fields", () => {
    const sort = { column: "roasD7", direction: "asc" };
    const state = { ...baseState, view: { ...defaultView, sort } };
    expect(tableOptions(state).sort).toEqual(sort);
    expect(currentSort(state)).toEqual(sort);
  });

  test("a text sort is kept without revenue", () => {
    const sort = { column: "network", direction: "asc" };
    const state = {
      ...baseState,
      fields: withoutRevenue,
      view: { ...defaultView, sort },
    };
    expect(tableOptions(state).sort).toEqual(sort);
    expect(currentSort(state)).toEqual(sort);
  });
});

describe("campaignLabel", () => {
  const state = { rows: fixture, campaigns };

  test("a known campaign gives its name", () => {
    expect(campaignLabel(state, "applovin:5f8a66qb")).toBe(
      "US_Puzzle,Android_ROAS",
    );
  });

  test("a campaign only the rows know gives its id", () => {
    const rows = [...fixture, { ...fixture[0], campaignId: "tiktok:new" }];
    expect(campaignLabel({ ...state, rows }, "tiktok:new")).toBe("tiktok:new");
  });

  test("an unknown id gives undefined", () => {
    expect(campaignLabel(state, "applovin:nope")).toBeUndefined();
  });
});

describe("fitFilters", () => {
  const rows = [{ campaignId: "unity:1" }, { campaignId: "meta:1" }];
  const stateWith = (networks) => ({
    rows,
    asOf: { unity: "2026-10-02", meta: "2026-10-05" },
    view: {
      ...defaultView,
      filters: { ...defaultView.filters, networks },
    },
  });

  test("the end date becomes the latest export date", () => {
    const old = stateWith([]);
    expect(fitFilters(old).view.filters.to).toBe("2026-10-05");
    expect(old.view.filters.to).toBeNull();
  });

  test("no rows give no end date and no selected network", () => {
    const empty = { ...stateWith(["unity"]), rows: [], asOf: {} };
    const { filters } = fitFilters(empty).view;
    expect(filters.to).toBeNull();
    expect(filters.networks).toEqual([]);
  });

  test.each([
    [["unity"], ["unity"]],
    [["tiktok"], []],
    [[], []],
  ])("selected networks %j become %j", (networks, fitted) => {
    const { filters } = fitFilters(stateWith(networks)).view;
    expect(filters.networks).toEqual(fitted);
  });
});
