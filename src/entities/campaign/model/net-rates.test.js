import { describe, expect, test } from "vitest";
import { storeFee, vatOf } from "./net-rates.js";

describe("proposed", () => {
  test.each([
    ["US", "2026-06-29", 0.3],
    ["US", "2026-06-30", 0.25],
    ["NO", "2026-06-30", 0.25], // EEA, not EU
    ["JP", "2026-09-29", 0.3],
    ["JP", "2026-09-30", 0.25],
    ["BR", "2026-10-10", 0.3],
    [null, "2026-10-10", 0.3],
  ])("store fee for %s installed on %s is %d", (country, date, fee) => {
    expect(storeFee(country, date)).toBe(fee);
  });

  test.each([
    ["LU", 0.17],
    ["HU", 0.27],
    ["GB", 0.2],
    ["NO", 0.25],
    ["CH", 0],
    ["US", 0],
    [null, 0],
  ])("VAT for %s is %d", (country, vat) => {
    expect(vatOf(country)).toBe(vat);
  });
});
