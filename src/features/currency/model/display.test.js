import { describe, expect, test } from "vitest";
import { currencyControls, currencyOptions } from "./display.js";

const loaded = {
  currency: "EUR",
  rates: { status: "loaded", error: null },
  rate: { date: "2026-12-18", rates: { EUR: 0.93 } },
};
const loading = {
  currency: "EUR",
  rates: { status: "loading", error: null },
  rate: null,
};

describe("currency display", () => {
  test("a loaded rate shows EUR with the rate's date", () => {
    expect(currencyOptions(loaded)).toEqual({ currency: "EUR", rate: 0.93 });
    expect(currencyControls(loaded)).toEqual({
      value: "EUR",
      disabled: false,
      note: "EUR at 2026-12-18 rate. ER: Frankfurter (frankfurter.dev)",
    });
  });

  test("the table stays in USD while rates load; the selector is disabled", () => {
    expect(currencyOptions(loading)).toEqual({ currency: "USD", rate: null });
    expect(currencyControls(loading)).toEqual({
      value: "EUR",
      disabled: true,
      note: "Loading ER. Showing USD.",
    });
  });

  test("a failure shows its message and how to retry", () => {
    const rates = { status: "failed", error: "Could not reach the ER server." };
    expect(currencyControls({ currency: "USD", rates, rate: null }).note).toBe(
      "Could not reach the ER server. Showing USD. Choose EUR to try again.",
    );
  });

  test("USD needs no rate and no note", () => {
    const state = { ...loaded, currency: "USD" };
    expect(currencyOptions(state)).toEqual({ currency: "USD", rate: null });
    expect(currencyControls(state).note).toBe("");
  });
});
