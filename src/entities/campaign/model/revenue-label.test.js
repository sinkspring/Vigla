import { describe, expect, test } from "vitest";
import { asOf, fixture } from "./fixture.js";
import { revenueLabel } from "./revenue-label.js";

const rowsOf = (network) =>
  fixture.filter((row) => row.campaignId.startsWith(`${network}:`));

describe("proposed", () => {
  test("one kind of revenue names no networks", () => {
    expect(revenueLabel(rowsOf("applovin"), [7], asOf)).toBe(
      "Revenue: IAP net + ad",
    );
    expect(revenueLabel(rowsOf("mintegral"), [7], asOf)).toBe(
      "Revenue: total as reported",
    );
  });

  test("different kinds name their networks", () => {
    expect(revenueLabel(fixture, [7], asOf)).toBe(
      "Revenue: IAP net + ad (applovin, google, meta, unity); total as reported (mintegral)",
    );
  });

  test("IAP alone and ad revenue alone have their own words", () => {
    const rows = [
      { campaignId: "meta:1", date: "2026-10-20", iapRevD7: 5 },
      { campaignId: "unity:1", date: "2026-10-20", adRevD7: 5 },
    ];
    expect(revenueLabel(rows, [7], asOf)).toBe(
      "Revenue: IAP net only (meta); ad only (unity)",
    );
  });

  test("a row too young for the window is left out", () => {
    const young = { campaignId: "meta:1", date: "2026-11-02", iapRevD7: 5 };
    expect(revenueLabel([...rowsOf("applovin"), young], [7], asOf)).toBe(
      "Revenue: IAP net + ad",
    );
  });

  test("no revenue in the shown windows, no windows or no rows → null", () => {
    expect(revenueLabel(fixture, [30], asOf)).toBeNull();
    expect(revenueLabel(fixture, [], asOf)).toBeNull();
    expect(revenueLabel([], [7], asOf)).toBeNull();
  });
});
