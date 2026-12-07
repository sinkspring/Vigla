import { describe, expect, test } from "vitest";
import {
  deleteAnnotation,
  listAnnotations,
  saveAnnotation,
} from "./storage.js";

const STORAGE_KEY = "vigla:annotations";
const CORRUPT_KEY = "vigla:annotations:corrupt";

/** `localStorage` stand-in: an in-memory map with the three methods. */
function memoryStore(entries = {}) {
  const data = new Map(Object.entries(entries));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}

/** A complete annotation; each test overrides only the fields it checks. */
const annotationWith = (fields = {}) => ({
  id: "a1",
  date: "2026-10-21",
  text: "Creative refresh",
  createdAt: "2026-10-21T09:00:00.000Z",
  campaignId: "applovin:5f8a66qb",
  kind: "creative",
  countries: ["US"],
  endDate: null,
  author: null,
  ...fields,
});

/** A store holding these items, written directly in the current shape. */
const storeWith = (items) =>
  memoryStore({ [STORAGE_KEY]: JSON.stringify({ version: 1, items }) });

describe("listAnnotations", () => {
  test("empty storage lists nothing", () => {
    expect(listAnnotations(memoryStore())).toEqual({
      annotations: [],
      corrupted: false,
    });
  });

  test("lists a saved annotation, equal by value", () => {
    const store = memoryStore();
    const annotation = annotationWith();
    saveAnnotation(store, annotation);

    expect(listAnnotations(store)).toEqual({
      annotations: [annotation],
      corrupted: false,
    });
  });

  test("lists annotations in save order", () => {
    const store = memoryStore();
    const first = annotationWith({ id: "a1" });
    const second = annotationWith({ id: "a2", text: "Pause the bid" });
    saveAnnotation(store, first);
    saveAnnotation(store, second);

    expect(listAnnotations(store).annotations).toEqual([first, second]);
  });

  test("lists a replaced annotation once", () => {
    const store = memoryStore();
    saveAnnotation(store, annotationWith({ text: "Old text" }));
    saveAnnotation(store, annotationWith({ text: "New text" }));

    const { annotations } = listAnnotations(store);
    expect(annotations).toHaveLength(1);
    expect(annotations[0].text).toBe("New text");
  });

  test("reads a plain array as version 0 and fills in defaults", () => {
    const legacy = {
      id: "a1",
      date: "2026-10-21",
      text: "Creative refresh",
      createdAt: "2026-10-21T09:00:00.000Z",
    };
    const store = memoryStore({ [STORAGE_KEY]: JSON.stringify([legacy]) });

    expect(listAnnotations(store)).toEqual({
      annotations: [
        {
          ...legacy,
          endDate: null,
          kind: "other",
          countries: [],
          author: null,
          campaignId: null,
        },
      ],
      corrupted: false,
    });
  });

  test("resets an invalid optional field without reporting corruption", () => {
    const store = storeWith([annotationWith({ kind: "promo" })]);

    const { annotations, corrupted } = listAnnotations(store);
    expect(annotations[0].kind).toBe("other");
    expect(corrupted).toBe(false);
  });

  test("leaves out an item whose required field is invalid", () => {
    const store = storeWith([
      annotationWith({ id: "a1" }),
      annotationWith({ id: "a2", date: undefined }),
      annotationWith({ id: "a3" }),
    ]);

    const { annotations, corrupted } = listAnnotations(store);
    expect(annotations.map((annotation) => annotation.id)).toEqual([
      "a1",
      "a3",
    ]);
    expect(corrupted).toBe(true);
  });

  test("a broken string is reported and backed up", () => {
    const store = memoryStore({ [STORAGE_KEY]: '{"broken' });

    expect(listAnnotations(store)).toEqual({
      annotations: [],
      corrupted: true,
    });
    expect(store.getItem(CORRUPT_KEY)).toBe('{"broken');
  });

  test("the backup holds the latest corrupted string", () => {
    const store = memoryStore({ [STORAGE_KEY]: '{"broken' });
    listAnnotations(store);
    store.setItem(STORAGE_KEY, "[oops");
    listAnnotations(store);

    expect(store.getItem(CORRUPT_KEY)).toBe("[oops");
  });

  test("saving after a corrupted read works and keeps the backup", () => {
    const store = memoryStore({ [STORAGE_KEY]: '{"broken' });
    listAnnotations(store);
    const annotation = annotationWith();
    saveAnnotation(store, annotation);

    expect(listAnnotations(store)).toEqual({
      annotations: [annotation],
      corrupted: false,
    });
    expect(store.getItem(CORRUPT_KEY)).toBe('{"broken');
  });

  test("changing a listed annotation does not change what is stored", () => {
    const store = memoryStore();
    saveAnnotation(store, annotationWith({ countries: ["US"] }));
    const [annotation] = listAnnotations(store).annotations;
    annotation.text = "Changed";
    annotation.countries.push("DE");

    const [stored] = listAnnotations(store).annotations;
    expect(stored.text).toBe("Creative refresh");
    expect(stored.countries).toEqual(["US"]);
  });
});

describe("deleteAnnotation", () => {
  test("deletes by id and keeps the others", () => {
    const store = memoryStore();
    saveAnnotation(store, annotationWith({ id: "a1" }));
    saveAnnotation(store, annotationWith({ id: "a2" }));
    deleteAnnotation(store, "a1");

    expect(
      listAnnotations(store).annotations.map((annotation) => annotation.id),
    ).toEqual(["a2"]);
  });

  test("deleting an unknown id changes nothing", () => {
    const store = storeWith([annotationWith()]);
    const before = store.getItem(STORAGE_KEY);
    deleteAnnotation(store, "missing");

    expect(store.getItem(STORAGE_KEY)).toBe(before);
    expect(listAnnotations(store).annotations).toHaveLength(1);
  });
});

describe("proposed", () => {
  test("saving resets an invalid optional field to its default", () => {
    const store = memoryStore();
    saveAnnotation(store, annotationWith({ kind: "promo" }));

    expect(listAnnotations(store).annotations[0].kind).toBe("other");
  });

  test("saving with an invalid required field writes nothing", () => {
    const store = memoryStore();
    saveAnnotation(store, annotationWith({ date: "2026-02-30" }));

    expect(store.getItem(STORAGE_KEY)).toBe(null);
    expect(listAnnotations(store)).toEqual({
      annotations: [],
      corrupted: false,
    });
  });

  test("JSON that is not a list is reported as corrupted", () => {
    const store = memoryStore({
      [STORAGE_KEY]: JSON.stringify({ version: 1, items: {} }),
    });

    expect(listAnnotations(store)).toEqual({
      annotations: [],
      corrupted: true,
    });
  });
});
