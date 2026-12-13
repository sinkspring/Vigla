import { describe, expect, test } from "vitest";
import { fetchJson, HttpError } from "./http.js";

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

describe("fetchJson", () => {
  test('a 200 with body `{"a":1}` resolves with `{ a: 1 }`', async () => {
    const { fn } = fakeFetch(jsonResponse({ a: 1 }));

    await expect(fetchJson("/data/sample.json", fn)).resolves.toEqual({ a: 1 });
  });

  test("a 404 rejects with kind status, status 404 and the URL in the message", async () => {
    const { fn } = fakeFetch(new Response("", { status: 404 }));

    const error = await fetchJson("/data/missing.json", fn).catch((e) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect(error.kind).toBe("status");
    expect(error.status).toBe(404);
    expect(error.message).toContain("/data/missing.json");
  });

  test("a 500 rejects with kind status and status 500", async () => {
    const { fn } = fakeFetch(new Response("", { status: 500 }));

    const error = await fetchJson("/data/sample.json", fn).catch((e) => e);

    expect(error.kind).toBe("status");
    expect(error.status).toBe(500);
  });

  test("a TypeError from fetch rejects with kind network", async () => {
    const { fn } = fakeFetch(new TypeError("fetch failed"));

    const error = await fetchJson("/data/sample.json", fn).catch((e) => e);

    expect(error.kind).toBe("network");
    expect(error.status).toBeUndefined();
  });

  test("a 200 with the Vite HTML fallback rejects with kind format", async () => {
    const { fn } = fakeFetch(new Response("<!doctype html><html></html>"));

    const error = await fetchJson("/data/sample.json", fn).catch((e) => e);

    expect(error.kind).toBe("format");
  });

  test("the request carries Accept: application/json", async () => {
    const { fn, calls } = fakeFetch(jsonResponse({ a: 1 }));

    await fetchJson("/data/sample.json", fn);

    expect(calls[0].url).toBe("/data/sample.json");
    expect(new Headers(calls[0].init.headers).get("accept")).toBe(
      "application/json",
    );
  });
});

describe("proposed", () => {
  test("a format error carries the status of the answer", async () => {
    const { fn } = fakeFetch(new Response("<!doctype html><html></html>"));

    const error = await fetchJson("/data/sample.json", fn).catch((e) => e);

    expect(error.status).toBe(200);
  });

  test("every rejection keeps the URL", async () => {
    const answers = [
      fakeFetch(new Response("", { status: 404 })),
      fakeFetch(new Response("<!doctype html><html></html>")),
      fakeFetch(new TypeError("fetch failed")),
    ];

    for (const { fn } of answers) {
      const error = await fetchJson("/data/sample.json", fn).catch((e) => e);
      expect(error.url).toBe("/data/sample.json");
    }
  });
});
