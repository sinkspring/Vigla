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
  test("empty storage lists nothing", async () => {
    expect(await listAnnotations(memoryStore())).toEqual({
      annotations: [],
      corrupted: false,
    });
  });

  test("lists a saved annotation, equal by value", async () => {
    const store = memoryStore();
    const annotation = annotationWith();
    await saveAnnotation(store, annotation);

    expect(await listAnnotations(store)).toEqual({
      annotations: [annotation],
      corrupted: false,
    });
  });

  test("keeps showAddedDate: false through save and list", async () => {
    const store = memoryStore();
    await saveAnnotation(store, annotationWith({ showAddedDate: false }));

    expect((await listAnnotations(store)).annotations[0].showAddedDate).toBe(
      false,
    );
  });

  test("lists annotations in save order", async () => {
    const store = memoryStore();
    const first = annotationWith({ id: "a1" });
    const second = annotationWith({ id: "a2", text: "Pause the bid" });
    await saveAnnotation(store, first);
    await saveAnnotation(store, second);

    expect((await listAnnotations(store)).annotations).toEqual([first, second]);
  });

  test("lists a replaced annotation once", async () => {
    const store = memoryStore();
    await saveAnnotation(store, annotationWith({ text: "Old text" }));
    await saveAnnotation(store, annotationWith({ text: "New text" }));

    const { annotations } = await listAnnotations(store);
    expect(annotations).toHaveLength(1);
    expect(annotations[0].text).toBe("New text");
  });

  test("leaves out an item whose required field is invalid", async () => {
    const store = storeWith([
      annotationWith({ id: "a1" }),
      annotationWith({ id: "a2", date: undefined }),
      annotationWith({ id: "a3" }),
    ]);

    const { annotations, corrupted } = await listAnnotations(store);
    expect(annotations.map((annotation) => annotation.id)).toEqual([
      "a1",
      "a3",
    ]);
    expect(corrupted).toBe(true);
  });

  test("a broken string is reported and appended to the backup", async () => {
    const store = memoryStore({ [STORAGE_KEY]: '{"broken' });

    expect(await listAnnotations(store)).toEqual({
      annotations: [],
      corrupted: true,
    });
    expect(JSON.parse(store.getItem(CORRUPT_KEY))).toEqual(['{"broken']);
  });

  test("changing a listed annotation does not change what is stored", async () => {
    const store = memoryStore();
    await saveAnnotation(store, annotationWith({ countries: ["US"] }));
    const [annotation] = (await listAnnotations(store)).annotations;
    annotation.text = "Changed";
    annotation.countries.push("DE");

    const [stored] = (await listAnnotations(store)).annotations;
    expect(stored.text).toBe("Creative refresh");
    expect(stored.countries).toEqual(["US"]);
  });

  test("leaves out an item without an id", async () => {
    const store = storeWith([
      annotationWith({ id: "a1" }),
      annotationWith({ id: undefined }),
    ]);

    const { annotations, corrupted } = await listAnnotations(store);
    expect(annotations.map((annotation) => annotation.id)).toEqual(["a1"]);
    expect(corrupted).toBe(true);
  });

  test("leaves out an item without a createdAt", async () => {
    const store = storeWith([annotationWith({ createdAt: undefined })]);

    expect(await listAnnotations(store)).toEqual({
      annotations: [],
      corrupted: true,
    });
  });
});

describe("deleteAnnotation", () => {
  test("deletes by id and keeps the others", async () => {
    const store = memoryStore();
    await saveAnnotation(store, annotationWith({ id: "a1" }));
    await saveAnnotation(store, annotationWith({ id: "a2" }));
    await deleteAnnotation(store, "a1");

    expect(
      (await listAnnotations(store)).annotations.map(
        (annotation) => annotation.id,
      ),
    ).toEqual(["a2"]);
  });

  test("deleting an unknown id changes nothing", async () => {
    const store = storeWith([annotationWith()]);
    const before = store.getItem(STORAGE_KEY);
    await deleteAnnotation(store, "missing");

    expect(store.getItem(STORAGE_KEY)).toBe(before);
    expect((await listAnnotations(store)).annotations).toHaveLength(1);
  });
});

describe("removeCorruptedAnnotations", () => {
  test("moves invalid items to the log and keeps the valid ones", async () => {
    const store = storeWith([
      annotationWith({ id: "a1" }),
      annotationWith({ id: "a2", date: "2026-02-30" }),
    ]);

    await removeCorruptedAnnotations(store);

    const stored = JSON.parse(store.getItem(STORAGE_KEY));
    expect(stored.items.map((item) => item.id)).toEqual(["a1"]);

    const log = JSON.parse(store.getItem(CORRUPT_KEY));
    expect(log).toHaveLength(1);
    expect(JSON.parse(log[0]).id).toBe("a2");
    expect((await listAnnotations(store)).corrupted).toBe(false);
  });

  test("appends to an existing log", async () => {
    const store = storeWith([
      annotationWith({ id: "a1" }),
      annotationWith({ id: "a2", date: "2026-02-30" }),
    ]);
    store.setItem(CORRUPT_KEY, JSON.stringify(["old"]));

    await removeCorruptedAnnotations(store);

    const log = JSON.parse(store.getItem(CORRUPT_KEY));
    expect(log).toHaveLength(2);
    expect(log[0]).toBe("old");
    expect(JSON.parse(log[1]).id).toBe("a2");
  });

  test("keeps the backup of an unreadable store", async () => {
    const store = memoryStore({ [STORAGE_KEY]: '{"broken' });

    await removeCorruptedAnnotations(store);

    expect(await listAnnotations(store)).toEqual({
      annotations: [],
      corrupted: false,
    });
    expect(JSON.parse(store.getItem(CORRUPT_KEY))).toEqual(['{"broken']);
  });

  test("logs a damaged item without a createdAt", async () => {
    const store = storeWith([
      annotationWith({ id: "a1" }),
      annotationWith({ id: "a2", createdAt: undefined }),
    ]);

    await removeCorruptedAnnotations(store);

    expect((await listAnnotations(store)).corrupted).toBe(false);
    const log = JSON.parse(store.getItem(CORRUPT_KEY));
    expect(log).toHaveLength(1);
    expect(JSON.parse(log[0]).id).toBe("a2");
  });
});

describe("async storage", () => {
  test("the storage functions return promises", async () => {
    const store = memoryStore();
    const annotation = annotationWith();

    const listed = listAnnotations(store);
    expect(listed).toBeInstanceOf(Promise);
    await listed;

    const saved = saveAnnotation(store, annotation);
    expect(saved).toBeInstanceOf(Promise);
    await saved;

    const deleted = deleteAnnotation(store, annotation.id);
    expect(deleted).toBeInstanceOf(Promise);
    await deleted;

    const removed = removeCorruptedAnnotations(store);
    expect(removed).toBeInstanceOf(Promise);
    await removed;
  });

  test("a failing write returns a rejected promise", async () => {
    const store = {
      ...memoryStore(),
      setItem: () => {
        throw new Error("Storage is full");
      },
    };
    let saving;
    expect(() => {
      saving = saveAnnotation(store, annotationWith());
    }).not.toThrow();
    expect(saving).toBeInstanceOf(Promise);
    await expect(saving).rejects.toThrow("Storage is full");
  });
});
