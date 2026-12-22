import { describe, expect, test } from "vitest";
import { HEADER_MAPPINGS, SOURCES } from "./mappings.js";

describe("upload sources", () => {
  test("has Vigla names and the nine fixture networks", () => {
    expect(SOURCES.map((source) => source.value)).toEqual([
      "vigla",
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

  test("every network has a mapping entry and none has aliases yet", () => {
    expect(Object.keys(HEADER_MAPPINGS)).toEqual(
      SOURCES.slice(1).map((source) => source.value),
    );
    for (const mapping of Object.values(HEADER_MAPPINGS)) {
      expect(mapping).toEqual({});
    }
  });
});
