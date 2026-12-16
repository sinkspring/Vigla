import { describe, expect, test } from "vitest";
import { parseRoute, routeHref } from "./route.js";

describe("parseRoute", () => {
  test.each(["", "#", "#/"])("%j is the list", (hash) => {
    expect(parseRoute(hash)).toEqual({ name: "list" });
  });

  test("a campaign hash gives the decoded id", () => {
    expect(parseRoute("#/campaign/applovin%3A5f8a66qb")).toEqual({
      name: "campaign",
      id: "applovin:5f8a66qb",
    });
  });

  test.each(["#/campaign/", "#/campaign", "#/campaign/a/b", "#/foo", "#foo"])(
    "%j is not found",
    (hash) => {
      expect(parseRoute(hash)).toEqual({ name: "notFound" });
    },
  );
});

describe("routeHref", () => {
  test("list", () => {
    expect(routeHref({ name: "list" })).toBe("#/");
  });

  test("campaign id is encoded", () => {
    expect(routeHref({ name: "campaign", id: "applovin:5f8a66qb" })).toBe(
      "#/campaign/applovin%3A5f8a66qb",
    );
  });

  test.each(["applovin:5f8a66qb", "50%"])("%j survives a round trip", (id) => {
    const route = { name: "campaign", id };
    expect(parseRoute(routeHref(route))).toEqual(route);
  });
});
