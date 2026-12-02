import { describe, expect, test } from "vitest";
import {
  defaultView,
  tableOptions,
  campaignTableOptions,
  campaignLabel,
  nextSort,
} from "./view.js";
import { buildTable } from "../domain/table.js";
import { fixture, asOf, campaigns } from "../data/fixture.js";

test("view survives a JSON round trip", () => {
  expect(JSON.parse(JSON.stringify(defaultView))).toEqual(defaultView);
});

test("default view is a valid table config", () => {
  const state = { asOf, campaigns, view: defaultView };
  expect(() => buildTable(fixture, tableOptions(state))).not.toThrow();
});

test("tableOptions gives rows their campaign names and networks", () => {
  const state = { asOf, campaigns, view: defaultView };
  const table = buildTable(fixture, tableOptions(state));
  const row = table.rows.find((r) => r.key === "applovin:5f8a66qb");
  expect(row.label).toBe("US_Puzzle,Android_ROAS");
  expect(row.attributes.network).toBe("applovin");
});

describe("name search", () => {
  const tableFor = (search) =>
    buildTable(
      fixture,
      tableOptions({ asOf, campaigns, view: { ...defaultView, search } }),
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
  const state = { asOf, campaigns, view: defaultView };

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
    const options = campaignTableOptions({ asOf, campaigns, view }, id);
    expect(buildTable(fixture, options).rows).toHaveLength(4);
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
