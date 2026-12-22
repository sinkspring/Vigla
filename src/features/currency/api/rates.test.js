import { describe, expect, test } from "vitest";
import { HttpError } from "../../../shared/api/http.js";
import { fetchRates } from "./rates.js";

/** A `fetch` stand-in: answers with the next prepared response, or throws. */
function fakeFetch(...answers) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return { fn, calls };
}

/** A 200 response whose body is this value as JSON. */
const jsonResponse = (body) => new Response(JSON.stringify(body));

const request = { base: "USD", quotes: ["EUR"], date: "2026-12-18" };

/** One Frankfurter v2 rate record. */
const rateRecord = (overrides = {}) => ({
  date: "2026-12-18",
  base: "USD",
  quote: "EUR",
  rate: 0.93369,
  ...overrides,
});

describe("fetchRates", () => {
  test("a valid answer becomes base, date and rates", async () => {
    const { fn } = fakeFetch(jsonResponse([rateRecord()]));

    await expect(fetchRates(request, fn)).resolves.toEqual({
      base: "USD",
      date: "2026-12-18",
      rates: { EUR: 0.93369 },
    });
  });

  test("a 422 invalid-currency answer rejects with kind status and status 422", async () => {
    const { fn } = fakeFetch(
      new Response(
        JSON.stringify({ status: 422, message: "invalid currency: EUR" }),
        { status: 422 },
      ),
    );

    const error = await fetchRates(request, fn).catch((e) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect(error.kind).toBe("status");
    expect(error.status).toBe(422);
  });

  test("a thrown fetch rejects with kind network", async () => {
    const { fn } = fakeFetch(new TypeError("fetch failed"));

    const error = await fetchRates(request, fn).catch((e) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect(error.kind).toBe("network");
  });

  test("an answer without a requested currency rejects with kind format", async () => {
    const { fn } = fakeFetch(jsonResponse([rateRecord()]));
    const twoQuotes = { ...request, quotes: ["EUR", "GBP"] };

    const error = await fetchRates(twoQuotes, fn).catch((e) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect(error.kind).toBe("format");
  });

  test.each([0, "0.92", null])(
    "a rate of %j rejects with kind format",
    async (rate) => {
      const { fn } = fakeFetch(jsonResponse([rateRecord({ rate })]));

      const error = await fetchRates(request, fn).catch((e) => e);

      expect(error).toBeInstanceOf(HttpError);
      expect(error.kind).toBe("format");
    },
  );

  test("an empty answer rejects with kind format", async () => {
    const { fn } = fakeFetch(jsonResponse([]));

    const error = await fetchRates(request, fn).catch((e) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect(error.kind).toBe("format");
  });

  test("a non-list answer rejects with kind format", async () => {
    const { fn } = fakeFetch(jsonResponse({ rates: { EUR: 0.93369 } }));

    const error = await fetchRates(request, fn).catch((e) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect(error.kind).toBe("format");
  });

  test.each([{ base: "EUR" }, { quote: "GBP" }])(
    "a record with %j rejects with kind format",
    async (override) => {
      const { fn } = fakeFetch(jsonResponse([rateRecord(override)]));

      const error = await fetchRates(request, fn).catch((e) => e);

      expect(error).toBeInstanceOf(HttpError);
      expect(error.kind).toBe("format");
    },
  );

  test.each(["20261218", "2026-02-30"])(
    "a date of %s rejects with kind format",
    async (date) => {
      const { fn } = fakeFetch(jsonResponse([rateRecord({ date })]));

      const error = await fetchRates(request, fn).catch((e) => e);

      expect(error).toBeInstanceOf(HttpError);
      expect(error.kind).toBe("format");
    },
  );

  test("two records for one quote reject with kind format", async () => {
    const { fn } = fakeFetch(
      jsonResponse([rateRecord({ rate: 0.93 }), rateRecord({ rate: 0.95 })]),
    );

    const error = await fetchRates(request, fn).catch((e) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect(error.kind).toBe("format");
  });

  test("records with different dates are accepted with the first date", async () => {
    const twoQuotes = { ...request, quotes: ["EUR", "GBP"] };
    const { fn } = fakeFetch(
      jsonResponse([
        rateRecord(),
        rateRecord({ date: "2026-12-17", quote: "GBP", rate: 0.78144 }),
      ]),
    );

    await expect(fetchRates(twoQuotes, fn)).resolves.toEqual({
      base: "USD",
      date: "2026-12-18",
      rates: { EUR: 0.93369, GBP: 0.78144 },
    });
  });

  test("the URL requests the base, quotes and date", async () => {
    const { fn, calls } = fakeFetch(jsonResponse([rateRecord()]));

    await fetchRates(request, fn);

    const url = new URL(calls[0].url);
    expect(url.origin).toBe("https://api.frankfurter.dev");
    expect(url.pathname).toBe("/v2/rates");
    expect(url.searchParams.get("base")).toBe("USD");
    expect(url.searchParams.get("quotes")).toBe("EUR");
    expect(url.searchParams.get("date")).toBe("2026-12-18");
  });
});
