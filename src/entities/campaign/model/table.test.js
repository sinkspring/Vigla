import { describe, expect, test } from "vitest";
import { fixture, asOf, campaigns } from "./fixture.js";
import { networkOf } from "./metrics.js";
import { buildTable } from "./table.js";

describe("buildTable", () => {
  const columns = [
    { metric: "spend" },
    { metric: "cpi" },
    { metric: "cpm" },
    { metric: "cppu", n: 1 },
    { metric: "roas", n: 7 },
  ];

  test("one row per campaign and a blended total CPI", () => {
    const table = buildTable(fixture, {
      keyFunc: (r) => r.campaignId,
      columns,
      asOf,
    });
    expect(table.rows).toHaveLength(7);
    expect(table.total.cells.spend.value).toBe(36070);
    expect(table.total.cells.cpi.value).toBeCloseTo(36070 / 8980, 4);
  });

  test("marks partial, blank and undefined cells", () => {
    const table = buildTable(fixture, {
      keyFunc: (r) => r.campaignId,
      columns,
      asOf,
    });
    const cellsOf = (key) => table.rows.find((r) => r.key === key).cells;
    // Meta: 4,100 of 6,300 spend is D7-mature → 65% coverage
    expect(cellsOf("meta:23861450").roasD7).toMatchObject({
      state: "partial",
      text: "16.7%*",
    });
    // Mintegral: no impressions → 0% coverage
    expect(cellsOf("mintegral:77d0e1").cpm).toMatchObject({
      state: "blank",
      text: "",
    });
    // Unity BR: 0 payers by D1 → no denominator
    expect(cellsOf("unity:b81c4d07").cppuD1).toMatchObject({
      state: "undefined",
      text: "—",
    });
  });

  test("applies filters and sorts by a column", () => {
    const table = buildTable(fixture, {
      keyFunc: (r) => r.campaignId,
      columns,
      asOf,
      filters: { networks: ["unity"] },
      sort: { column: "spend", direction: "desc" },
    });
    expect(table.rows.map((r) => r.key)).toEqual([
      "unity:a3e9f210",
      "unity:b81c4d07",
    ]);
  });

  test.each([
    ["empty input", [], {}],
    ["filters exclude everything", fixture, { networks: ["tiktok"] }],
  ])("%s: no rows, columns kept, blank total", (_, input, filters) => {
    const table = buildTable(input, {
      keyFunc: (r) => r.campaignId,
      columns,
      asOf,
      filters,
    });

    expect(table.rows).toEqual([]);
    expect(table.columns).toHaveLength(columns.length);
    for (const cell of Object.values(table.total.cells)) {
      expect(cell).toMatchObject({ value: null, state: "blank", text: "" });
    }
  });

  test("zero-spend group: shows spend and installs, ROAS is undefined", () => {
    const rows = [
      {
        date: "2026-10-01",
        campaignId: "organic:x",
        country: "US",
        spend: 0,
        installs: 5,
        iapRevD0: 3,
      },
    ];
    const { cells } = buildTable(rows, {
      keyFunc: (r) => r.campaignId,
      columns: [
        { metric: "spend" },
        { metric: "installs" },
        { metric: "roas" },
      ],
      asOf,
    }).rows[0];
    expect(cells.spend).toMatchObject({ text: "$0", state: "value" });
    expect(cells.installs).toMatchObject({ text: "5", state: "value" });
    // Denominator (spend) is 0 → "—", not a blank cell
    expect(cells.roasD0).toMatchObject({
      value: null,
      text: "—",
      state: "undefined",
    });
  });

  describe("cell state thresholds (ADR-012)", () => {
    const twoRows = (matureSpend, youngSpend) => [
      {
        date: "2026-10-20",
        campaignId: "test:a",
        country: "US",
        spend: matureSpend,
        installs: 10,
        iapRevD7: 20,
      },
      {
        date: "2026-11-02", // D7 not over by asOf
        campaignId: "test:a",
        country: "US",
        spend: youngSpend,
        installs: 10,
      },
    ];

    test.each([
      [100, 100, "partial"], // exactly 50%
      [99, 101, "blank"], // 49.5%
      [199, 1, "partial"], // 99.5%
      [200, 0, "value"], // 100%
    ])("%i mature + %i young spend → %s", (mature, young, state) => {
      const table = buildTable(twoRows(mature, young), {
        keyFunc: (r) => r.campaignId,
        columns: [{ metric: "roas", n: 7 }],
        asOf,
      });
      expect(table.rows[0].cells.roasD7.state).toBe(state);
    });
  });

  test("builds column keys and labels", () => {
    const table = buildTable(fixture, {
      keyFunc: (r) => r.campaignId,
      columns: [{ metric: "spend" }, { metric: "roas", n: 7 }],
      asOf,
    });
    expect(table.columns).toEqual([
      { key: "spend", label: "Spend" },
      { key: "roasD7", label: "ROAS D7" },
    ]);
  });

  describe("row labels", () => {
    const names = new Map(campaigns.map((c) => [c.id, c.name]));
    const options = {
      keyFunc: (r) => r.campaignId,
      labelOf: (key) => names.get(key),
      columns,
      asOf,
    };
    const keys = (table) => table.rows.map((r) => r.key);

    test("rows get campaign names, the total its own", () => {
      const table = buildTable(fixture, options);
      const row = table.rows.find((r) => r.key === "applovin:5f8a66qb");
      expect(row.label).toBe("US_Puzzle,Android_ROAS");
      expect(table.total.label).toBe("Total");
    });

    test("a key without a name shows the key itself", () => {
      const table = buildTable(fixture, {
        ...options,
        labelOf: () => undefined,
      });
      for (const row of table.rows) expect(row.label).toBe(row.key);
    });

    test.each(["asc", "desc"])(
      "sorts by name %s, equal names keep their order",
      (direction) => {
        const before = keys(buildTable(fixture, options));
        const table = buildTable(fixture, {
          ...options,
          sort: { column: "label", direction },
        });

        const labels = table.rows.map((r) => r.label);
        const expected = labels.toSorted((a, b) => a.localeCompare(b));
        expect(labels).toEqual(
          direction === "asc" ? expected : expected.toReversed(),
        );

        // Both are named "DE_Puzzle_Android"
        const pair = ["applovin:7c21d9ka", "google:48210377"];
        const pairOrder = (list) => list.filter((key) => pair.includes(key));
        expect(pairOrder(keys(table))).toEqual(pairOrder(before));
      },
    );
  });
  describe("hidden columns", () => {
    const keys = (table) => table.columns.map((column) => column.key);
    const baseFields = ["date", "campaignId", "country", "spend", "installs"];

    test("an upload without revenue columns hides Revenue, ROAS and ARPU", () => {
      const table = buildTable(fixture, {
        keyFunc: (r) => r.campaignId,
        columns: [
          { metric: "spend" },
          { metric: "installs" },
          { metric: "cpi" },
          { metric: "revenue", n: 7 },
          { metric: "roas", n: 7 },
          { metric: "arpu", n: 7 },
        ],
        fields: baseFields,
        asOf,
      });
      expect(table.columns).toEqual([
        { key: "spend", label: "Spend" },
        { key: "installs", label: "Installs" },
        { key: "cpi", label: "CPI" },
      ]);
    });

    test("an upload with revD7 only shows ROAS D7 and Revenue D7", () => {
      const table = buildTable(fixture, {
        keyFunc: (r) => r.campaignId,
        columns: [
          { metric: "roas", n: 7 },
          { metric: "revenue", n: 7 },
        ],
        fields: [...baseFields, "revD7"],
        asOf,
      });
      expect(keys(table)).toEqual(["roasD7", "revenueD7"]);
    });

    test("an upload without impressions hides CPM and IPM", () => {
      const table = buildTable(fixture, {
        keyFunc: (r) => r.campaignId,
        columns: [{ metric: "spend" }, { metric: "cpm" }, { metric: "ipm" }],
        fields: baseFields,
        asOf,
      });
      expect(keys(table)).toEqual(["spend"]);
    });

    test("an upload with iapRevD30 shows ROAS D30 with blank cells while immature", () => {
      const table = buildTable([fixture[0]], {
        keyFunc: (r) => r.campaignId,
        columns: [{ metric: "roas", n: 30 }],
        fields: [...baseFields, "iapRevD30"],
        asOf,
      });
      expect(keys(table)).toEqual(["roasD30"]);
      expect(table.rows[0].cells.roasD30).toMatchObject({
        state: "blank",
        text: "",
      });
    });

    test("without retainedD7 or payersD7, RR, Payer % and CPPU are hidden", () => {
      const table = buildTable(fixture, {
        keyFunc: (r) => r.campaignId,
        columns: [
          { metric: "spend" },
          { metric: "rr", n: 7 },
          { metric: "payerRate", n: 7 },
          { metric: "cppu", n: 7 },
        ],
        fields: baseFields,
        asOf,
      });
      expect(keys(table)).toEqual(["spend"]);
    });

    test("an upload with revD7 only hides revenue columns for other windows", () => {
      const table = buildTable(fixture, {
        keyFunc: (r) => r.campaignId,
        columns: [
          { metric: "roas", n: 7 },
          { metric: "roas", n: 30 },
        ],
        fields: [...baseFields, "revD7"],
        asOf,
      });
      expect(keys(table)).toEqual(["roasD7"]);
    });
  });

  describe("currency conversion", () => {
    const rows = [
      {
        date: "2026-10-01",
        campaignId: "test:a",
        country: "US",
        spend: 100,
        installs: 10,
        retainedD7: 3,
        iapRevD7: 50,
      },
    ];
    const options = {
      keyFunc: (r) => r.campaignId,
      columns: [
        { metric: "spend" },
        { metric: "cpi" },
        { metric: "roas", n: 7 },
        { metric: "rr", n: 7 },
        { metric: "installs" },
      ],
      asOf: "2026-12-01",
    };

    test("one rate converts money, leaving ratios and counts alone", () => {
      const table = buildTable(rows, {
        ...options,
        currency: "EUR",
        rate: 0.5,
      });

      expect(table.total.cells.spend).toMatchObject({
        value: 50,
        text: "€50",
      });
      expect(table.total.cells.cpi).toMatchObject({
        value: 5,
        text: "€5.00",
      });
      expect(table.total.cells.roasD7).toMatchObject({
        value: 0.375, // net IAP 50 × 0.75, over spend 100
        text: "37.5%",
      });
      expect(table.total.cells.rrD7).toMatchObject({
        value: 0.3,
        text: "30.0%",
      });
      expect(table.total.cells.installs).toMatchObject({
        value: 10,
        text: "10",
      });
    });

    test("missing money stays a blank cell, not zero", () => {
      const table = buildTable([{ ...rows[0], iapRevD7: null }], {
        ...options,
        columns: [{ metric: "revenue", n: 7 }],
        currency: "EUR",
        rate: 0.5,
      });

      expect(table.total.cells.revenueD7).toMatchObject({
        value: null,
        text: "",
        state: "blank",
      });
    });

    test("a null computed money value stays undefined, not zero", () => {
      const table = buildTable([{ ...rows[0], installs: 0 }], {
        ...options,
        columns: [{ metric: "cpi" }],
        currency: "EUR",
        rate: 0.5,
      });

      expect(table.total.cells.cpi).toMatchObject({
        value: null,
        text: "—",
        state: "undefined",
      });
    });

    test("a null rate falls back to USD", () => {
      const table = buildTable(rows, {
        ...options,
        currency: "EUR",
        rate: null,
      });

      expect(table.total.cells.spend).toMatchObject({
        value: 100,
        text: "$100",
      });
      expect(table.total.cells.cpi).toMatchObject({
        value: 10,
        text: "$10.00",
      });
    });

    test("an unsupported currency throws even with no cells to format", () => {
      expect(() =>
        buildTable([], {
          keyFunc: (r) => r.campaignId,
          columns: [{ metric: "spend" }],
          asOf: "2026-12-01",
          currency: "GBP",
        }),
      ).toThrow("Unknown currency: GBP");
    });

    test("USD accepts only rate 1", () => {
      expect(() => buildTable(rows, { ...options, rate: 0.5 })).toThrow(
        "USD requires a rate of 1",
      );
    });

    test("a non-positive or non-numeric rate throws", () => {
      expect(() =>
        buildTable(rows, { ...options, currency: "EUR", rate: 0 }),
      ).toThrow("Invalid rate: 0");
      expect(() =>
        buildTable(rows, { ...options, currency: "EUR", rate: "0.5" }),
      ).toThrow("Invalid rate: 0.5");
    });
  });

  describe("row attributes", () => {
    const options = {
      keyFunc: (r) => r.campaignId,
      attributes: { network: networkOf },
      columns,
      asOf,
    };

    test("rows get their network, the total gets null", () => {
      const table = buildTable(fixture, options);
      const row = table.rows.find((r) => r.key === "google:48210377");
      expect(row.attributes.network).toBe("google");
      expect(table.total.attributes.network).toBeNull();
    });

    test("sorts by an attribute", () => {
      const table = buildTable(fixture, {
        ...options,
        sort: { column: "network", direction: "asc" },
      });
      expect(table.rows.map((r) => r.attributes.network)).toEqual([
        "applovin",
        "applovin",
        "google",
        "meta",
        "mintegral",
        "unity",
        "unity",
      ]);
    });
  });
});
