import { describe, expect, test } from "vitest";
import { fixture, asOf } from "./fixture.js";
import {
  sumBy,
  sumByFunc,
  safeDivide,
  groupBy,
  isMature,
  revenueD,
  networkOf,
  filterRows,
  matchesName,
  aggregate,
  cpi,
  cpm,
  ipm,
  retentionRate,
  payerRate,
  cppu,
  revenue,
  roas,
  arpu,
} from "./metrics.ts";

const rowsOf = (campaignId) =>
  fixture.filter((r) => r.campaignId === campaignId);

describe("sumBy", () => {
  // Normal case
  test("adds one field across rows", () => {
    expect(sumBy([{ spend: 10 }, { spend: 5.5 }], "spend")).toBe(15.5);
  });

  // Empty input
  test("returns null for empty input", () => {
    expect(sumBy([], "spend")).toBeNull();
  });

  // Edge cases: null vs 0
  test("skips null values", () => {
    expect(sumBy([{ spend: 10 }, { spend: null }], "spend")).toBe(10);
  });

  test("skips missing fields", () => {
    expect(sumBy([{ spend: 10 }, {}], "spend")).toBe(10);
  });

  test("returns null when every value is null", () => {
    expect(sumBy([{ spend: null }, { spend: null }], "spend")).toBeNull();
  });

  test("returns 0, not null, when every value is 0", () => {
    expect(sumBy([{ spend: 0 }, { spend: 0 }], "spend")).toBe(0);
  });

  // Edge cases from the fixture
  test("includes the zero-install day in Unity BR spend", () => {
    expect(sumBy(rowsOf("unity:b81c4d07"), "spend")).toBe(670);
  });

  test("returns null for Mintegral impressions", () => {
    expect(sumBy(rowsOf("mintegral:77d0e1"), "impressions")).toBeNull();
  });

  test("returns 0 for Unity BR day-0 IAP revenue (real zeros, not missing)", () => {
    expect(sumBy(rowsOf("unity:b81c4d07"), "iapRevD0")).toBe(0);
  });
});

describe("sumByFunc", () => {
  test("sums values returned by a function", () => {
    const rows = rowsOf("mintegral:77d0e1");
    expect(sumByFunc(rows, (row) => revenueD(row, 7))).toBe(310);
  });

  test("returns null when the function gives no values", () => {
    expect(sumByFunc([{ a: 1 }, { a: 2 }], () => null)).toBeNull();
  });

  test("works on plain numbers", () => {
    expect(sumByFunc([1, 2, 3], (value) => value)).toBe(6);
  });
});

describe("safeDivide", () => {
  // Normal case
  test("Normal division", () => {
    expect(safeDivide(1500, 75)).toBe(20);
  });
  // Zero
  test("returns null as denominator is 0", () => {
    expect(safeDivide(1500, 0)).toBe(null);
  });
  // Null denominator
  test("returns null as denominator is null", () => {
    expect(safeDivide(1500, null)).toBe(null);
  });
  // Null numerator
  test("returns null as nominator is null", () => {
    expect(safeDivide(null, 75)).toBe(null);
  });
});

describe("groupBy", () => {
  test("splits the fixture into one group per campaign", () => {
    const groups = groupBy(fixture, (row) => row.campaignId);
    expect(Object.keys(groups)).toHaveLength(7);
  });

  test("keeps every row of a group, in original order", () => {
    const groups = groupBy(fixture, (row) => row.campaignId);
    expect(groups["meta:23861450"]).toEqual(rowsOf("meta:23861450"));
    expect(groups["meta:23861450"]).toHaveLength(3); // absent on Oct 22
  });

  test("returns no groups for empty input", () => {
    expect(Object.keys(groupBy([], (row) => row.campaignId))).toHaveLength(0);
  });
});

describe("isMature", () => {
  test("mature when date + n is before asOf", () => {
    expect(isMature("2026-10-20", 7, asOf)).toBe(true);
  });

  test("mature when date + n equals asOf", () => {
    expect(isMature("2026-11-02", 3, asOf)).toBe(true);
  });

  test("not mature when date + n is after asOf", () => {
    expect(isMature("2026-11-02", 7, asOf)).toBe(false);
  });
});

describe("aggregate", () => {
  test("the `all` slice sums every row, coverage 100%", () => {
    const { all } = aggregate(rowsOf("meta:23861450"), 7, asOf);
    expect(all.spend).toBe(6300);
    expect(all.installs).toBe(780);
    expect(all.coverage).toBe(1);
  });

  test("ROAS D7 ignores cohorts younger than 7 days", () => {
    const { revenue } = aggregate(rowsOf("meta:23861450"), 7, asOf);
    // Net IAP (360 + 375) × 0.75 + ad 135
    expect(revenue.sum).toBeCloseTo(686.25, 4);
    expect(revenue.spend).toBe(4100);
    expect(revenue.coverage).toBeCloseTo(4100 / 6300, 4);
  });

  test("CPM coverage leaves out the Mintegral row (no impressions)", () => {
    const { impressions } = aggregate(fixture, 0, asOf);
    // 36,070 total spend − 1,000 Mintegral spend
    expect(impressions.spend).toBe(35070);
    expect(impressions.sum).toBe(1447000);
    expect(impressions.coverage).toBeCloseTo(35070 / 36070, 4);
    // CPM divides only the spend that has impressions
    const value = cpm(impressions.spend, impressions.sum);
    expect(value).toBeCloseTo((35070 / 1447000) * 1000, 4);
    expect(value).not.toBeCloseTo((36070 / 1447000) * 1000, 4);
  });

  test("whole fixture: net ROAS D7 over mature spend", () => {
    const { revenue, all } = aggregate(fixture, 7, asOf);
    // Net IAP: US 1,620 × 0.75, DE 705 × 0.75 ÷ 1.19, BR 10 × 0.7;
    // ad 2,945; Mintegral total 310
    expect(revenue.sum).toBeCloseTo(4921.3277, 4);
    expect(revenue.spend).toBe(26250);
    expect(all.spend).toBe(36070);
    expect(roas(revenue.sum, revenue.spend)).toBeCloseTo(0.1875, 4);
    expect(revenue.coverage).toBeCloseTo(26250 / 36070, 4);
  });

  test("payers slice leaves out Mintegral (no payersD7)", () => {
    const { payers } = aggregate(fixture, 7, asOf);
    // mature spend 26,250 − Mintegral 1,000
    expect(payers.spend).toBe(25250);
  });

  test("immature row with a partial value is still left out (ADR-003)", () => {
    const rows = [
      { date: "2026-10-20", spend: 100, installs: 10, payersD7: 1 },
      { date: "2026-11-02", spend: 100, installs: 10, payersD7: 1 }, // D7 not over yet
    ];
    const { payers } = aggregate(rows, 7, asOf);
    expect(payers.sum).toBe(1);
    expect(payers.coverage).toBe(0.5);
  });

  test("returns empty slices for empty input", () => {
    const empty = { sum: null, spend: null, installs: null, coverage: null };
    expect(aggregate([], 7, asOf)).toEqual({
      all: empty,
      impressions: empty,
      retained: empty,
      payers: empty,
      revenue: empty,
    });
  });

  test("zero-spend group: coverage is the share of rows that pass", () => {
    const rows = [
      { date: "2026-10-01", spend: 0, installs: 5, impressions: 100 },
      { date: "2026-10-02", spend: 0, installs: 3, impressions: null },
    ];
    const { all, impressions, revenue } = aggregate(rows, 7, asOf);
    // Spend share would be 0 ÷ 0, so rows are counted instead
    expect(all).toEqual({ sum: null, spend: 0, installs: 8, coverage: 1 });
    // 1 of 2 rows has impressions
    expect(impressions.coverage).toBe(0.5);
    // No row has D7 revenue
    expect(revenue.coverage).toBe(0);
  });

  test("group with spend: coverage is still the spend share, not the row share", () => {
    const rows = [
      { date: "2026-10-01", spend: 90, installs: 5, impressions: 100 },
      { date: "2026-10-02", spend: 10, installs: 3, impressions: null },
    ];
    // 1 of 2 rows, but 90 of 100 spend
    expect(aggregate(rows, 0, asOf).impressions.coverage).toBe(0.9);
  });
});

describe("networkOf", () => {
  test.each([
    ["applovin:5f8a66qb", "applovin"],
    ["google:48210377", "google"],
  ])("%s → %s", (campaignId, network) => {
    expect(networkOf(campaignId)).toBe(network);
  });
});

describe("filterRows", () => {
  test("keeps rows inside an inclusive date range", () => {
    // Oct 21: 7 rows, Oct 22: 5 rows (Meta is absent)
    const rows = filterRows(fixture, { from: "2026-10-21", to: "2026-10-22" });
    expect(rows).toHaveLength(12);
  });

  test("filters by network, read from campaignId", () => {
    const rows = filterRows(fixture, { networks: ["unity"] });
    expect(rows).toHaveLength(8);
    expect(rows.every((r) => r.campaignId.startsWith("unity:"))).toBe(true);
  });

  test("returns every row, in a new array, when there are no filters", () => {
    const rows = filterRows(fixture);
    expect(rows).toEqual(fixture);
    expect(rows).not.toBe(fixture);
  });

  test("returns an empty array for empty input", () => {
    expect(filterRows([], { networks: ["unity"] })).toEqual([]);
  });

  test("empty filter arrays keep every row", () => {
    expect(filterRows(fixture, { networks: [], countries: [] })).toHaveLength(
      24,
    );
  });

  test("filters by country, alone and together with network", () => {
    expect(filterRows(fixture, { countries: ["DE"] })).toHaveLength(8);
    expect(
      filterRows(fixture, { networks: ["google"], countries: ["DE"] }),
    ).toHaveLength(4);
  });

  test("campaignIds: a list keeps those campaigns, an empty list keeps none", () => {
    expect(
      filterRows(fixture, { campaignIds: ["meta:23861450"] }),
    ).toHaveLength(3);
    expect(filterRows(fixture, { campaignIds: [] })).toEqual([]);
  });
});

describe("matchesName", () => {
  test.each([
    ["DE_Puzzle_Android", "puzzle", true],
    ["DE_Puzzle_Android", "PUZZLE", true],
    ["DE_Puzzle_Android", "  puzzle ", true],
    ["DE_Puzzle_Android", "", true],
    ["DE_Puzzle_Android", "puz zle", false],
    ["BR_broad_CPI", "puzzle", false],
  ])("%j, %j → %s", (name, query, expected) => {
    expect(matchesName(name, query)).toBe(expected);
  });
});

describe("cpi", () => {
  // Normal case
  test("CPI is spend divided by installs", () => {
    expect(cpi(1500, 75)).toBe(20);
  });
  // Zero denominator
  test("returns null when `installs` is 0", () => {
    expect(cpi(1500, 0)).toBe(null);
  });
  // Case from the fixture
  test("Mintegral: 1000 spend / 250 installs = 4", () => {
    const rows = rowsOf("mintegral:77d0e1");
    const spend = sumBy(rows, "spend");
    const installs = sumBy(rows, "installs");

    expect(cpi(spend, installs)).toBe(4);
  });
});

describe("cpm", () => {
  // Normal case
  test("CPM is cost per mille (1000 impressions)", () => {
    expect(cpm(100, 50000)).toBe(2);
  });
  // Zero denominator
  test("returns null when `impressions` is 0", () => {
    expect(cpm(100, 0)).toBe(null);
  });
  // Case from the fixture
  test("Mintegral: 1000 spend / null impressions = null", () => {
    const rows = rowsOf("mintegral:77d0e1");
    const spend = sumBy(rows, "spend");
    const impressions = sumBy(rows, "impressions");

    expect(cpm(spend, impressions)).toBe(null);
  });
});

describe("ipm", () => {
  // Normal case
  test("IPM is installs per mille (1000 impressions)", () => {
    expect(ipm(200, 50000)).toBe(4);
  });
  // Zero denominator
  test("returns null when `impressions` is 0", () => {
    expect(ipm(200, 0)).toBe(null);
  });
  // Case from the fixture
  test("Mintegral: 250 installs / null impressions = null", () => {
    const rows = rowsOf("mintegral:77d0e1");
    const installs = sumBy(rows, "installs");
    const impressions = sumBy(rows, "impressions");

    expect(ipm(installs, impressions)).toBe(null);
  });
});

describe("revenueD", () => {
  test("adds net IAP and ad revenue when the source has both", () => {
    // US: 240 × 0.75 + 410
    expect(revenueD(rowsOf("applovin:5f8a66qb")[0], 7)).toBe(590);
  });

  test("falls back to revDn when there is no IAP/ad split", () => {
    expect(revenueD(rowsOf("mintegral:77d0e1")[0], 7)).toBe(310);
  });

  test("returns null for an immature window", () => {
    const nov2 = rowsOf("applovin:5f8a66qb").find(
      (r) => r.date === "2026-11-02",
    );
    expect(revenueD(nov2, 7)).toBeNull();
  });

  test("uses ad revenue alone when there is no IAP", () => {
    expect(revenueD({ iapRevD7: null, adRevD7: 40 }, 7)).toBe(40);
  });

  test("a real IAP zero wins over the revDn fallback", () => {
    expect(revenueD({ iapRevD7: 0, adRevD7: null, revD7: 99 }, 7)).toBe(0);
  });

  test.each([
    ["US", "2026-10-10", 239.1, 179.325],
    ["GB", "2026-10-10", 100, 62.5],
    ["GB", "2026-06-29", 100, 58.3333],
    ["BR", "2026-10-10", 100, 70],
  ])("%s, %s: gross IAP %d → net %d", (country, date, iapRevD7, net) => {
    expect(revenueD({ country, date, iapRevD7 }, 7)).toBeCloseTo(net, 4);
  });

  test("the example in docs/domain.md has a net ROAS D7 of 19.66%", () => {
    const row = {
      date: "2026-10-10",
      country: "US",
      iapRevD7: 239.1,
      adRevD7: 410.3,
    };
    expect(roas(revenueD(row, 7), 2998.4)).toBeCloseTo(0.1966, 4);
  });

  test("a reported total wins over ad revenue when there is no IAP", () => {
    expect(revenueD({ adRevD7: 40, revD7: 100 }, 7)).toBe(100);
  });

  describe("proposed", () => {
    test("one part alone isn't the revenue while the other is unfinished", () => {
      const ad = { adRevD7: 40, iapRevD7: null, unfinished: ["iapRevD7"] };
      expect(revenueD(ad, 7)).toBeNull();
      const iap = { adRevD7: null, iapRevD7: 40, unfinished: ["adRevD7"] };
      expect(revenueD(iap, 7)).toBeNull();
      expect(revenueD({ ...ad, revD7: 100 }, 7)).toBe(100);
      const total = { adRevD7: 40, revD7: null, unfinished: ["revD7"] };
      expect(revenueD(total, 7)).toBeNull();
    });

    test("no country: 30% fee and no VAT", () => {
      const row = { country: null, date: "2026-10-10", iapRevD7: 100 };
      expect(revenueD(row, 7)).toBe(70);
    });
  });
});

describe("retentionRate", () => {
  test("RR is retained users divided by installs", () => {
    expect(retentionRate(180, 600)).toBe(0.3);
  });

  test("returns null when `installs` is 0", () => {
    expect(retentionRate(0, 0)).toBeNull();
  });

  test("Unity BR: 126 retained D1 / 630 installs = 20%, zero-install day included", () => {
    const rows = rowsOf("unity:b81c4d07");
    const value = retentionRate(
      sumBy(rows, "retainedD1"),
      sumBy(rows, "installs"),
    );
    expect(value).toBeCloseTo(0.2, 4);
  });
});

describe("payerRate", () => {
  test("payer rate is payers divided by installs", () => {
    expect(payerRate(12, 600)).toBe(0.02);
  });

  test("AppLovin US: 51 payers D7 / 1,800 mature installs", () => {
    const { payers } = aggregate(rowsOf("applovin:5f8a66qb"), 7, asOf);
    expect(payerRate(payers.sum, payers.installs)).toBeCloseTo(51 / 1800, 4);
  });
});

describe("cppu", () => {
  test("CPPU is spend divided by payers", () => {
    expect(cppu(3000, 12)).toBe(250);
  });

  test("returns null when `payers` is 0", () => {
    expect(cppu(100, 0)).toBeNull();
  });

  test("Unity BR has no payers by D1: null, not Infinity", () => {
    const { payers } = aggregate(rowsOf("unity:b81c4d07"), 1, asOf);
    expect(payers.spend).toBe(670);
    expect(cppu(payers.spend, payers.sum)).toBeNull();
  });
});

describe("revenue", () => {
  test("returns the summed revenue unchanged", () => {
    expect(revenue(650)).toBe(650);
  });

  test("AppLovin US revenue D7, net, mature cohorts = 1,770", () => {
    const slice = aggregate(rowsOf("applovin:5f8a66qb"), 7, asOf).revenue;
    // 720 × 0.75 + 1,230
    expect(revenue(slice.sum)).toBe(1770);
  });
});

describe("roas", () => {
  test("ROAS is revenue divided by spend", () => {
    expect(roas(650, 3000)).toBeCloseTo(0.2167, 4);
  });

  test("returns null when `spend` is 0", () => {
    expect(roas(100, 0)).toBeNull();
  });

  test("Meta ROAS D7, net: 686.25 / 4,100 mature spend, not / 6,300", () => {
    const slice = aggregate(rowsOf("meta:23861450"), 7, asOf).revenue;
    const value = roas(slice.sum, slice.spend);
    expect(value).toBeCloseTo(686.25 / 4100, 4);
    expect(value).not.toBeCloseTo(686.25 / 6300, 4);
  });
});

describe("arpu", () => {
  test("ARPU is revenue divided by installs", () => {
    expect(arpu(650, 600)).toBeCloseTo(1.0833, 4);
  });

  test("returns null when `installs` is 0", () => {
    expect(arpu(100, 0)).toBeNull();
  });

  test("Mintegral ARPU D7 from revD7: 310 / 250 = 1.24", () => {
    const slice = aggregate(rowsOf("mintegral:77d0e1"), 7, asOf).revenue;
    expect(arpu(slice.sum, slice.installs)).toBeCloseTo(1.24, 4);
  });
});

describe("per-network export dates", () => {
  const row = (campaignId, date) => ({
    date,
    campaignId,
    country: "US",
    spend: 10,
    installs: 100,
    retainedD7: 10,
    payersD7: 1,
    iapRevD7: 5,
  });
  const rows = [row("applovin:1", "2026-11-01"), row("meta:1", "2026-11-01")];

  test("each row uses its network's export date for maturity", () => {
    const asOfByNetwork = { applovin: "2026-11-08", meta: "2026-11-05" };
    const { retained, revenue } = aggregate(rows, 7, asOfByNetwork);

    expect(retained.sum).toBe(10);
    expect(retained.coverage).toBe(0.5);
    expect(revenue.sum).toBe(3.75); // US: 5 × 0.75
  });
});
