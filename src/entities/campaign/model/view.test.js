import { describe, expect, test } from "vitest";
import {
  defaultView,
  rangeDates,
  rangeForChoice,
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

describe("date range", () => {
  const rowsOn = (...dates) =>
    dates.map((date) => ({ date, campaignId: "unity:1" }));
  const rows = rowsOn("2026-09-20", "2026-10-31", "2026-11-03", "2026-10-28");

  test("the last 7 days are 7 days including the last day with data", () => {
    expect(rangeDates({ kind: "last", days: 7 }, rows)).toEqual({
      from: "2026-10-28",
      to: "2026-11-03",
    });
  });

  test("the last 30 days of a shorter dataset keep all its rows", () => {
    const short = rowsOn("2026-11-01", "2026-11-03");
    expect(rangeDates({ kind: "last", days: 30 }, short)).toEqual({
      from: "2026-10-05",
      to: "2026-11-03",
    });
  });

  test("all dates run from the first day with data to the last", () => {
    expect(rangeDates({ kind: "all" }, rows)).toEqual({
      from: "2026-09-20",
      to: "2026-11-03",
    });
  });

  test.each([
    ["2026-10-01", null],
    [null, "2026-10-01"],
    ["2026-10-01", "2026-10-05"],
  ])("fixed dates from %j to %j stay as they are", (from, to) => {
    const range = { kind: "fixed", from, to };
    expect(rangeDates(range, rows)).toEqual({ from, to });
  });

  test.each([[{ kind: "all" }], [{ kind: "last", days: 7 }]])(
    "no data loaded yet: %j has no dates",
    (range) => {
      expect(rangeDates(range, [])).toEqual({ from: null, to: null });
    },
  );

  test("the table covers only the range's days", () => {
    const range = { kind: "fixed", from: "2026-11-02", to: null };
    const view = {
      ...defaultView,
      filters: { ...defaultView.filters, range },
    };
    const options = tableOptions({ rows: fixture, asOf, campaigns, view });
    const expected = fixture.filter((row) => row.date >= "2026-11-02");
    expect(buildTable(fixture, options).total.cells.spend.value).toBe(
      expected.reduce((sum, row) => sum + row.spend, 0),
    );
  });

  test.each([
    ["all", { kind: "all" }],
    ["30", { kind: "last", days: 30 }],
    ["fixed", { kind: "fixed", from: "2026-10-28", to: "2026-11-03" }],
  ])("the choice %j gives %j", (choice, range) => {
    const dates = { from: "2026-10-28", to: "2026-11-03" };
    expect(rangeForChoice(choice, dates)).toEqual(range);
  });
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
        range: { kind: "fixed", from: "2026-10-01", to: "2026-10-01" },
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

  test("a saved view sorted by a hidden column builds a table with the default sort and no error", () => {
    const saved = {
      id: "v1",
      name: "ROAS weekly",
      view: {
        ...structuredClone(defaultView),
        sort: { column: "roasD7", direction: "asc" },
      },
    };
    const state = {
      ...baseState,
      fields: withoutRevenue,
      view: structuredClone(saved.view),
    };
    const options = tableOptions(state);
    expect(options.sort).toEqual(defaultView.sort);
    expect(() => buildTable(fixture, options)).not.toThrow();
    expect(saved.view.sort).toEqual({ column: "roasD7", direction: "asc" });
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
    view: {
      ...defaultView,
      filters: { ...defaultView.filters, networks },
    },
  });

  test("the date range stays as it is", () => {
    const range = { kind: "fixed", from: "2026-09-01", to: "2026-09-30" };
    const old = stateWith([]);
    old.view.filters.range = range;
    expect(fitFilters(old).view.filters.range).toEqual(range);
  });

  test("no rows give no selected network", () => {
    const empty = { ...stateWith(["unity"]), rows: [] };
    expect(fitFilters(empty).view.filters.networks).toEqual([]);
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
