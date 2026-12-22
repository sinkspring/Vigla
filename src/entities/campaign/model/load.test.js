import { describe, expect, test } from "vitest";
import {
  failed,
  initialLoad,
  initialRates,
  loaded,
  ratesFailed,
  ratesLoaded,
  startLoading,
  startRatesLoading,
} from "./load.js";
import { HttpError } from "../../../shared/api/http.js";

const notLoaded = { load: initialLoad };

const data = {
  asOf: "2026-02-01",
  campaigns: [{ id: "applovin:1", name: "One", network: "applovin" }],
  rows: [
    {
      date: "2026-02-01",
      campaignId: "applovin:1",
      country: "US",
      spend: 10,
    },
  ],
};

const httpError = (kind, status) =>
  new HttpError(kind, "load failed", { url: "/data/sample.json", status });

describe("load status", () => {
  test("the first status is not loaded", () => {
    expect(initialLoad).toEqual({ status: "notLoaded", error: null });
  });

  test("start loading from not loaded gives loading", () => {
    expect(startLoading(notLoaded).load).toEqual({
      status: "loading",
      error: null,
    });
  });

  test("data with rows gives loaded, with the rows, campaigns and asOf", () => {
    const state = loaded(notLoaded, data);
    expect(state.load).toEqual({ status: "loaded", error: null });
    expect(state.rows).toBe(data.rows);
    expect(state.campaigns).toBe(data.campaigns);
    expect(state.asOf).toBe(data.asOf);
  });

  test("data with no rows gives loaded but empty", () => {
    const state = loaded(notLoaded, { ...data, rows: [] });
    expect(state.load.status).toBe("empty");
  });

  test("loaded puts upload fields into the state", () => {
    const fields = ["date", "campaignId", "spend", "installs"];
    const state = loaded(notLoaded, { ...data, fields });
    expect(state.fields).toBe(fields);
  });

  test("loading the sample clears fields from an earlier upload", () => {
    const uploaded = loaded(notLoaded, { ...data, fields: ["date"] });
    const state = loaded(uploaded, data);
    expect(state.fields).toBeNull();
  });

  test("a transition leaves the old state as it was", () => {
    const old = { load: initialLoad, rows: [] };
    const next = loaded(old, data);
    expect(next).not.toBe(old);
    expect(old.load).toEqual({ status: "notLoaded", error: null });
    expect(old.rows).toEqual([]);
  });

  test("an HttpError gives failed with a message for its kind", () => {
    const loads = ["network", "status", "format"].map(
      (kind) => failed(notLoaded, httpError(kind, 404)).load,
    );
    expect(loads.map((load) => load.status)).toEqual([
      "failed",
      "failed",
      "failed",
    ]);

    const messages = loads.map((load) => load.error);
    expect(new Set(messages).size).toBe(3);
    for (const message of messages) expect(message).toMatch(/Retry/);
  });

  test("an error without a kind still gets a message with Retry", () => {
    const state = failed(notLoaded, new Error("boom"));
    expect(state.load.status).toBe("failed");
    expect(state.load.error).toMatch(/Retry/);
  });

  test("the status message names the status code", () => {
    const state = failed(notLoaded, httpError("status", 503));
    expect(state.load.error).toContain("503");
  });

  test("start loading from failed gives loading and drops the error", () => {
    const failedState = failed(notLoaded, httpError("network"));
    const state = startLoading(failedState);
    expect(state.load).toEqual({ status: "loading", error: null });
  });
});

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
