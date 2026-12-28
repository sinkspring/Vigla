import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { debounce } from "./debounce.js";

describe("debounce", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("one call runs fn once, after ms", () => {
    const fn = vi.fn();
    const debounced = debounce(fn, 300);

    debounced("qwe");

    vi.advanceTimersByTime(299);
    expect(fn).toHaveBeenCalledTimes(0);

    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  test("three calls within ms run fn once, with the last arguments", () => {
    const fn = vi.fn();
    const debounced = debounce(fn, 300);

    debounced("q");
    vi.advanceTimersByTime(100);
    debounced("qw");
    vi.advanceTimersByTime(100);
    debounced("qwe");
    vi.advanceTimersByTime(300);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith("qwe");
  });

  test("two calls further apart than ms run fn twice", () => {
    const fn = vi.fn();
    const debounced = debounce(fn, 300);

    debounced("q");
    vi.advanceTimersByTime(300);
    debounced("qw");
    vi.advanceTimersByTime(300);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenNthCalledWith(1, "q");
    expect(fn).toHaveBeenNthCalledWith(2, "qw");
  });
});
