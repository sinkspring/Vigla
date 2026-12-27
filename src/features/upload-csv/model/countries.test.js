import { describe, expect, test } from "vitest";
import { countryFromAlpha3, countryFromGoogle } from "./countries.js";

describe("proposed", () => {
  test.each([
    ["USA", "US"],
    ["gbr", "GB"],
    ["XYZ", "XYZ"],
    ["", ""],
  ])("alpha-3 %j → %j", (text, country) => {
    expect(countryFromAlpha3(text)).toBe(country);
  });

  test.each([
    ["geoTargetConstants/2840", "US"],
    ["2826", "GB"],
    ["2736", "SD"], // Sudan's old number
    ["geoTargetConstants/1023191", "geoTargetConstants/1023191"], // a city
    ["", ""],
  ])("Google %j → %j", (text, country) => {
    expect(countryFromGoogle(text)).toBe(country);
  });
});
