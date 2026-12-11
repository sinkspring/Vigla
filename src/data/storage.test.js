import { describe, expect, test } from "vitest";
import {
  deleteAnnotation,
  listAnnotations,
  removeCorruptedAnnotations,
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

  test("keeps showAddedDate: false through save and list", () => {
    const store = memoryStore();
    saveAnnotation(store, annotationWith({ showAddedDate: false }));

    expect(listAnnotations(store).annotations[0].showAddedDate).toBe(false);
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

  test("a broken string is reported and appended to the backup", () => {
    const store = memoryStore({ [STORAGE_KEY]: '{"broken' });

    expect(listAnnotations(store)).toEqual({
      annotations: [],
      corrupted: true,
    });
    expect(JSON.parse(store.getItem(CORRUPT_KEY))).toEqual(['{"broken']);
  });

  test("the backup keeps every corrupted string", () => {
    const store = memoryStore({ [STORAGE_KEY]: '{"broken' });
    listAnnotations(store);
    store.setItem(STORAGE_KEY, "[oops");
    listAnnotations(store);

    expect(JSON.parse(store.getItem(CORRUPT_KEY))).toEqual([
      '{"broken',
      "[oops",
    ]);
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
    expect(JSON.parse(store.getItem(CORRUPT_KEY))).toEqual(['{"broken']);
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

  test("JSON that is not a list is reported as corrupted", () => {
    const raw = JSON.stringify({ version: 1, items: {} });
    const store = memoryStore({ [STORAGE_KEY]: raw });

    expect(listAnnotations(store)).toEqual({
      annotations: [],
      corrupted: true,
    });
    expect(JSON.parse(store.getItem(CORRUPT_KEY))).toEqual([raw]);
  });

  test("leaves out an item without an id", () => {
    const store = storeWith([
      annotationWith({ id: "a1" }),
      annotationWith({ id: undefined }),
    ]);

    const { annotations, corrupted } = listAnnotations(store);
    expect(annotations.map((annotation) => annotation.id)).toEqual(["a1"]);
    expect(corrupted).toBe(true);
  });

  test("leaves out an item without a createdAt", () => {
    const store = storeWith([annotationWith({ createdAt: undefined })]);

    expect(listAnnotations(store)).toEqual({
      annotations: [],
      corrupted: true,
    });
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

describe("saveAnnotation", () => {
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
});

describe("removeCorruptedAnnotations", () => {
  test("moves invalid items to the log and keeps the valid ones", () => {
    const store = storeWith([
      annotationWith({ id: "a1" }),
      annotationWith({ id: "a2", date: "2026-02-30" }),
    ]);

    removeCorruptedAnnotations(store);

    const stored = JSON.parse(store.getItem(STORAGE_KEY));
    expect(stored.items.map((item) => item.id)).toEqual(["a1"]);

    const log = JSON.parse(store.getItem(CORRUPT_KEY));
    expect(log).toHaveLength(1);
    expect(JSON.parse(log[0]).id).toBe("a2");
    expect(listAnnotations(store).corrupted).toBe(false);
  });

  test("appends to an existing log", () => {
    const store = storeWith([
      annotationWith({ id: "a1" }),
      annotationWith({ id: "a2", date: "2026-02-30" }),
    ]);
    store.setItem(CORRUPT_KEY, JSON.stringify(["old"]));

    removeCorruptedAnnotations(store);

    const log = JSON.parse(store.getItem(CORRUPT_KEY));
    expect(log).toHaveLength(2);
    expect(log[0]).toBe("old");
    expect(JSON.parse(log[1]).id).toBe("a2");
  });

  test("keeps the backup of an unreadable store", () => {
    const store = memoryStore({ [STORAGE_KEY]: '{"broken' });

    removeCorruptedAnnotations(store);

    expect(listAnnotations(store)).toEqual({
      annotations: [],
      corrupted: false,
    });
    expect(JSON.parse(store.getItem(CORRUPT_KEY))).toEqual(['{"broken']);
  });

  test("migrates a raw log value before appending", () => {
    const store = storeWith([
      annotationWith({ id: "a1" }),
      annotationWith({ id: "a2", date: "2026-02-30" }),
    ]);
    store.setItem(CORRUPT_KEY, '{"broken');

    removeCorruptedAnnotations(store);

    const log = JSON.parse(store.getItem(CORRUPT_KEY));
    expect(log).toHaveLength(2);
    expect(log[0]).toBe('{"broken');
    expect(JSON.parse(log[1]).id).toBe("a2");
  });

  test("migrates a non-array JSON log before appending", () => {
    const store = storeWith([
      annotationWith({ id: "a1" }),
      annotationWith({ id: "a2", date: "2026-02-30" }),
    ]);
    const oldValue = JSON.stringify({ version: 1, items: {} });
    store.setItem(CORRUPT_KEY, oldValue);

    removeCorruptedAnnotations(store);

    const log = JSON.parse(store.getItem(CORRUPT_KEY));
    expect(log).toHaveLength(2);
    expect(log[0]).toBe(oldValue);
    expect(JSON.parse(log[1]).id).toBe("a2");
  });

  test("logs a damaged item without a createdAt", () => {
    const store = storeWith([
      annotationWith({ id: "a1" }),
      annotationWith({ id: "a2", createdAt: undefined }),
    ]);

    removeCorruptedAnnotations(store);

    expect(listAnnotations(store).corrupted).toBe(false);
    const log = JSON.parse(store.getItem(CORRUPT_KEY));
    expect(log).toHaveLength(1);
    expect(JSON.parse(log[0]).id).toBe("a2");
  });

  test("logs two identical damaged items once", () => {
    const store = storeWith([
      annotationWith({ id: "a2", date: "2026-02-30" }),
      annotationWith({ id: "a2", date: "2026-02-30" }),
    ]);

    removeCorruptedAnnotations(store);

    expect(JSON.parse(store.getItem(CORRUPT_KEY))).toHaveLength(1);
  });
});
