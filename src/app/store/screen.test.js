import { describe, expect, test } from "vitest";
import { openScreen, shownControls, shownScreen } from "./screen.js";

const list = { name: "list" };
const campaign = { name: "campaign", id: "unity:1" };
const stateOf = (screen, status) => ({
  screen,
  load: { status, error: null },
  campaigns: [{ id: "unity:1", name: "One" }],
  rows: [],
});

describe("screen state", () => {
  test("openScreen changes the screen and closes the form", () => {
    const state = { screen: list, editingId: "a", formOpen: true };
    expect(openScreen(state, campaign)).toEqual({
      screen: campaign,
      editingId: null,
      formOpen: false,
    });
  });

  test.each([
    [list, "loaded", "list"],
    [list, "failed", "load"],
    [campaign, "loaded", "campaign"],
    [campaign, "loading", "load"],
    [{ name: "campaign", id: "unity:nope" }, "loaded", "notFound"],
    [{ name: "campaign", id: "unity:nope" }, "loading", "load"],
    [{ name: "notFound" }, "loading", "notFound"],
  ])("%j while %s draws %s", (screen, status, shown) => {
    expect(shownScreen(stateOf(screen, status))).toBe(shown);
  });

  test.each([
    [list, "loaded", { filters: true, upload: true, currency: true }],
    [list, "empty", { filters: false, upload: true, currency: false }],
    [list, "failed", { filters: false, upload: true, currency: false }],
    [list, "loading", { filters: false, upload: false, currency: false }],
    [campaign, "loaded", { filters: false, upload: false, currency: true }],
    [
      { name: "notFound" },
      "loaded",
      { filters: false, upload: false, currency: false },
    ],
    [
      { name: "campaign", id: "unity:nope" },
      "loaded",
      { filters: false, upload: false, currency: false },
    ],
  ])("controls for %j while %s", (screen, status, shown) => {
    expect(shownControls(stateOf(screen, status))).toEqual(shown);
  });
});
