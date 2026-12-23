import { describe, expect, test, vi } from "vitest";
import { createStore } from "./store.js";

/** A small state shaped like the dashboard's. */
function dashboardState() {
  return {
    currency: "USD",
    rate: null,
    screen: { name: "list" },
    view: {
      filters: { from: "2026-01-01", to: "2026-03-31", networks: [] },
      search: "puzzle",
    },
  };
}

describe("createStore", () => {
  test("starts with the state it was given", () => {
    const store = createStore(dashboardState());

    expect(store.getState()).toEqual(dashboardState());
  });

  test("switching the currency keeps the other fields", () => {
    const store = createStore(dashboardState());

    store.setState({ currency: "EUR" });

    expect(store.getState()).toEqual({ ...dashboardState(), currency: "EUR" });
  });

  test("choosing a network keeps everything else, and the old state is unchanged", () => {
    const store = createStore(dashboardState());
    const before = store.getState();

    store.setState(({ view }) => ({
      view: { ...view, filters: { ...view.filters, networks: ["unity"] } },
    }));

    expect(store.getState()).toEqual({
      ...dashboardState(),
      view: {
        filters: { from: "2026-01-01", to: "2026-03-31", networks: ["unity"] },
        search: "puzzle",
      },
    });
    expect(before).toEqual(dashboardState());
  });

  test("a late rates answer keeps the screen opened while it was loading", async () => {
    const store = createStore(dashboardState());
    const answer = Promise.resolve(0.9).then((rate) =>
      store.setState((previous) => ({ ...previous, rate })),
    );

    store.setState({ screen: { name: "campaign", id: "unity:1" } });
    await answer;

    expect(store.getState().screen).toEqual({
      name: "campaign",
      id: "unity:1",
    });
    expect(store.getState().rate).toBe(0.9);
  });

  test("a listener gets the current and the previous state once per change", () => {
    const store = createStore(dashboardState());
    const before = store.getState();
    let currencyInListener;
    const listener = vi.fn(() => {
      currencyInListener = store.getState().currency;
    });
    store.subscribe(listener);

    store.setState({ currency: "EUR" });

    expect(currencyInListener).toBe("EUR");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(store.getState(), before);
  });

  test("choosing the same currency again still calls the listener", () => {
    const store = createStore(dashboardState());
    const listener = vi.fn();
    store.subscribe(listener);

    store.setState({ currency: "USD" });

    expect(listener).toHaveBeenCalledTimes(1);
  });

  test("a removed listener is not called", () => {
    const store = createStore(dashboardState());
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    unsubscribe();
    store.setState({ currency: "EUR" });

    expect(listener).not.toHaveBeenCalled();
  });
});
