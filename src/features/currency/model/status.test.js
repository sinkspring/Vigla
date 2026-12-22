import { describe, expect, test } from "vitest";
import {
  initialRates,
  ratesFailed,
  ratesLoaded,
  startRatesLoading,
} from "./status.js";
import { HttpError } from "../../../shared/api/http.js";

const notLoaded = { rates: initialRates };

const httpError = (kind, status) =>
  new HttpError(kind, "load failed", { url: "/data/sample.json", status });

describe("proposed", () => {
  describe("rates status", () => {
    test("the first rates status is not loaded", () => {
      expect(initialRates).toEqual({ status: "notLoaded", error: null });
    });

    test("start loading from failed gives loading and drops the error", () => {
      const failedState = ratesFailed(notLoaded, httpError("network"));
      const state = startRatesLoading(failedState);
      expect(state.rates).toEqual({ status: "loading", error: null });
    });

    test("start loading clears the cached rate and leaves load alone", () => {
      const load = { status: "loaded", error: null };
      const rate = { date: "2026-12-18", rates: { EUR: 0.93 } };
      const old = { load, rates: initialRates, rate };
      const state = startRatesLoading(old);

      expect(state.rates).toEqual({ status: "loading", error: null });
      expect(state.rate).toBeNull();
      expect(state.load).toBe(load);
      expect(old.rates).toEqual({ status: "notLoaded", error: null });
      expect(old.rate).toBe(rate);
    });

    test("loaded gives loaded with no error and leaves the old state alone", () => {
      const old = { rates: initialRates, rows: [] };
      const state = ratesLoaded(old);
      expect(state.rates).toEqual({ status: "loaded", error: null });
      expect(state.rows).toBe(old.rows);
      expect(old.rates).toEqual({ status: "notLoaded", error: null });
    });

    test("loaded and failed leave load as it was", () => {
      const load = { status: "loaded", error: null };
      const old = { load, rates: initialRates };

      expect(ratesLoaded(old).load).toBe(load);
      expect(ratesFailed(old, httpError("network")).load).toBe(load);
    });

    test("failed gives a message for the error kind", () => {
      const states = ["network", "status", "format"].map((kind) =>
        ratesFailed(notLoaded, httpError(kind, 503)),
      );
      const messages = states.map((state) => state.rates.error);

      expect(states.map((state) => state.rates.status)).toEqual([
        "failed",
        "failed",
        "failed",
      ]);
      expect(new Set(messages).size).toBe(3);
      expect(messages[1]).toContain("503");
    });

    test("an error without a kind still gets a rates message", () => {
      const state = ratesFailed(notLoaded, new Error("boom"));
      expect(state.rates.status).toBe("failed");
      expect(state.rates.error).toBe("The ER could not be loaded.");
    });
  });
});
