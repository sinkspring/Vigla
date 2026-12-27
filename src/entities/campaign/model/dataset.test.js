import { describe, expect, test } from "vitest";
import {
  asOfForRows,
  earliestDate,
  lastDate,
  latestAsOf,
  networksIn,
} from "./dataset.js";

const rows = [
  { campaignId: "unity:1", date: "2026-10-03" },
  { campaignId: "applovin:1", date: "2026-10-01" },
  { campaignId: "unity:2", date: "2026-10-02" },
];

describe("dataset helpers", () => {
  test("networksIn lists each network once, sorted", () => {
    expect(networksIn(rows)).toEqual(["applovin", "unity"]);
  });

  test("asOfForRows gives every network the export date", () => {
    expect(asOfForRows(rows, "2026-10-05")).toEqual({
      applovin: "2026-10-05",
      unity: "2026-10-05",
    });
  });

  test("asOfForRows gives an empty result for no rows", () => {
    expect(asOfForRows([], "2026-10-05")).toEqual({});
  });

  test("latestAsOf takes the latest date of any network", () => {
    const asOf = { applovin: "2026-10-05", unity: "2026-11-01" };
    expect(latestAsOf(asOf)).toBe("2026-11-01");
  });

  test.each([[null], [{}]])("latestAsOf(%j) is null", (asOf) => {
    expect(latestAsOf(asOf)).toBeNull();
  });

  test("earliestDate finds the first day; no rows give null", () => {
    expect(earliestDate(rows)).toBe("2026-10-01");
    expect(earliestDate([])).toBeNull();
  });

  test("lastDate finds the last day; no rows give null", () => {
    expect(lastDate(rows)).toBe("2026-10-03");
    expect(lastDate([])).toBeNull();
  });
});
