import { describe, expect, test } from "vitest";
import { HEADER_MAPPINGS, networkFromTracker, SOURCES } from "./mappings.js";

describe("upload sources", () => {
  test("has Vigla names, the two trackers and the nine networks", () => {
    expect(SOURCES.map((source) => source.value)).toEqual([
      "vigla",
      "appsflyer",
      "adjust",
      "applovin",
      "google",
      "unity",
      "meta",
      "mintegral",
      "ironsource",
      "tiktok",
      "moloco",
      "liftoff",
    ]);
  });

  test("every source except Vigla names has a mapping, keyed in lowercase", () => {
    expect(Object.keys(HEADER_MAPPINGS)).toEqual(
      SOURCES.slice(1).map((source) => source.value),
    );
    for (const mapping of Object.values(HEADER_MAPPINGS)) {
      const headers = Object.keys(mapping);
      expect(headers).toEqual(headers.map((header) => header.toLowerCase()));
    }
  });
});

describe("proposed", () => {
  test.each([
    ["googleadwords_int", "google"],
    ["Facebook Ads", "meta"],
    ["applovin_int", "applovin"],
    ["AppLovin", "applovin"],
    ["Apple Search Ads", "applesearchads"],
  ])("tracker network %s → %s", (text, network) => {
    expect(networkFromTracker(text)).toBe(network);
  });
});
