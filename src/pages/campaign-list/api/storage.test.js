import { describe, expect, test } from "vitest";
import { defaultView } from "../../../entities/campaign/index.js";
import { isEqual } from "../model/equal.js";
import {
  deleteView,
  listViews,
  removeCorruptedViews,
  saveView,
} from "./storage.js";

const STORAGE_KEY = "vigla:views";
const CORRUPT_KEY = "vigla:views:corrupt";

/** `localStorage` stand-in: an in-memory map. */
function memoryStore(entries = {}) {
  const data = new Map(Object.entries(entries));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, value),
  };
}

/** A complete saved view; each test overrides only the fields it checks. */
const savedViewWith = ({ view, ...fields } = {}) => ({
  id: "v1",
  name: "Weekly ROAS",
  view: {
    columns: [{ metric: "spend" }, { metric: "roas", n: 7 }],
    sort: { column: "roasD7", direction: "asc" },
    filters: {
      range: { kind: "last", days: 30 },
      networks: ["unity"],
      countries: ["US"],
    },
    search: "puzzle",
    ...view,
  },
  ...fields,
});

/** A store holding these items, written directly in the current shape. */
const storeWith = (...items) =>
  memoryStore({ [STORAGE_KEY]: JSON.stringify({ version: 1, items }) });

const listedIds = async (store) =>
  (await listViews(store)).views.map((view) => view.id);

describe("listViews", () => {
  test("empty storage lists nothing", async () => {
    expect(await listViews(memoryStore())).toEqual({
      views: [],
      corrupted: false,
      columnsDropped: false,
    });
  });

  test("lists a saved view, equal by value, stored as { version, items }", async () => {
    const store = memoryStore();
    await saveView(store, savedViewWith());

    expect(await listViews(store)).toEqual({
      views: [savedViewWith()],
      corrupted: false,
      columnsDropped: false,
    });
    expect(JSON.parse(store.getItem(STORAGE_KEY))).toEqual({
      version: 1,
      items: [savedViewWith()],
    });
  });

  test("lists views in save order", async () => {
    const store = memoryStore();
    await saveView(store, savedViewWith({ id: "v2" }));
    await saveView(store, savedViewWith({ id: "v1" }));
    expect(await listedIds(store)).toEqual(["v2", "v1"]);
  });

  test("lists a replaced view once", async () => {
    const store = memoryStore();
    await saveView(store, savedViewWith({ name: "Old name" }));
    await saveView(store, savedViewWith({ name: "New name" }));

    const { views } = await listViews(store);
    expect(views.map((view) => view.name)).toEqual(["New name"]);
  });

  test.each([
    ["no id", { id: undefined }],
    ["no name", { name: undefined }],
    ["a blank name", { name: "  " }],
  ])("leaves out a view with %s", async (_, fields) => {
    const store = storeWith(
      savedViewWith({ id: "v2" }),
      savedViewWith(fields),
      savedViewWith({ id: "v3" }),
    );
    expect(await listedIds(store)).toEqual(["v2", "v3"]);
    expect((await listViews(store)).corrupted).toBe(true);
  });

  test("leaves out items that are not saved views", async () => {
    const store = storeWith(null, "text", { id: "v1", name: "No view" });
    expect(await listViews(store)).toEqual({
      views: [],
      corrupted: true,
      columnsDropped: false,
    });
  });

  test("a broken string is reported and appended to the backup", async () => {
    const store = memoryStore({ [STORAGE_KEY]: '{"broken' });
    expect(await listViews(store)).toEqual({
      views: [],
      corrupted: true,
      columnsDropped: false,
    });
    expect(JSON.parse(store.getItem(CORRUPT_KEY))).toEqual(['{"broken']);
  });

  test("changing a listed view does not change what is stored", async () => {
    const store = memoryStore();
    await saveView(store, savedViewWith());
    const [listed] = (await listViews(store)).views;
    listed.view.filters.networks.push("meta");

    expect((await listViews(store)).views).toEqual([savedViewWith()]);
  });

  test("changing a copy of an applied view leaves the saved view unchanged", async () => {
    const store = memoryStore();
    await saveView(store, savedViewWith());
    const [saved] = (await listViews(store)).views;
    const applied = structuredClone(saved.view);
    applied.filters.networks.push("meta");
    applied.filters.range = { kind: "all" };
    applied.search = "other";
    applied.sort = { column: "spend", direction: "asc" };

    expect(saved.view).toEqual(savedViewWith().view);
    expect((await listViews(store)).views).toEqual([savedViewWith()]);
  });
});

describe("the view inside a saved view", () => {
  test("a column with an unknown metric is dropped, and the result says so", async () => {
    const columns = [{ metric: "spend" }, { metric: "ltv", n: 7 }];
    const store = storeWith(savedViewWith({ view: { columns } }));

    const { views, corrupted, columnsDropped } = await listViews(store);
    expect(views[0].view.columns).toEqual([{ metric: "spend" }]);
    expect(corrupted).toBe(false);
    expect(columnsDropped).toBe(true);
  });

  test.each([[7.5], ["week"], [null]])(
    "a column with the window %j is dropped",
    async (n) => {
      const columns = [{ metric: "spend" }, { metric: "roas", n }];
      const store = storeWith(savedViewWith({ view: { columns } }));

      const { views, columnsDropped } = await listViews(store);
      expect(views[0].view.columns).toEqual([{ metric: "spend" }]);
      expect(columnsDropped).toBe(true);
    },
  );

  test("a view where every metric is unknown is left out as corrupted", async () => {
    const columns = [{ metric: "ltv", n: 7 }, { metric: "toString" }];
    const store = storeWith(savedViewWith({ view: { columns } }));
    expect(await listViews(store)).toEqual({
      views: [],
      corrupted: true,
      columnsDropped: false,
    });
  });

  test('a view without search (an older shape) gets ""', async () => {
    const store = storeWith(savedViewWith({ view: { search: undefined } }));
    const { views, corrupted } = await listViews(store);
    expect(views).toEqual([savedViewWith({ view: { search: "" } })]);
    expect(corrupted).toBe(false);
  });

  test("a view with no fields gets the default view", async () => {
    const store = storeWith({ id: "v1", name: "Empty", view: {} });
    expect((await listViews(store)).views[0].view).toEqual(defaultView);
  });

  test.each(["columns", "sort", "filters"])(
    "an older view missing %s gets its default and keeps its other fields",
    async (field) => {
      const { view } = savedViewWith();
      const older = {
        ...savedViewWith(),
        view: { ...view, [field]: undefined },
      };
      const { views, corrupted } = await listViews(storeWith(older));

      expect(views[0].view).toEqual({ ...view, [field]: defaultView[field] });
      expect(corrupted).toBe(false);
    },
  );

  test.each(["range", "networks", "countries"])(
    "an older view missing filters.%s gets its default and keeps the rest",
    async (field) => {
      const { view } = savedViewWith();
      const older = {
        ...savedViewWith(),
        view: {
          ...view,
          filters: { ...view.filters, [field]: undefined },
        },
      };
      const { views, corrupted } = await listViews(storeWith(older));

      expect(views[0].view).toEqual({
        ...view,
        filters: { ...view.filters, [field]: defaultView.filters[field] },
      });
      expect(corrupted).toBe(false);
    },
  );

  test("a listed older view equals itself after saving and listing it again", async () => {
    const older = {
      id: "v1",
      name: "Older view",
      view: { columns: [{ metric: "spend" }], search: "puzzle" },
    };
    const store = storeWith(older);
    const [listed] = (await listViews(store)).views;
    await saveView(store, listed);
    const [again] = (await listViews(store)).views;
    expect(isEqual(listed, again)).toBe(true);
  });

  test("an invalid sort gets the default sort", async () => {
    const sort = { column: "spend", direction: "up" };
    const store = storeWith(savedViewWith({ view: { sort } }));
    expect((await listViews(store)).views[0].view.sort).toEqual(
      defaultView.sort,
    );
  });

  test.each([
    [{ kind: "all" }],
    [{ kind: "last", days: 90 }],
    [{ kind: "fixed", from: "2026-09-01", to: "2026-09-30" }],
    [{ kind: "fixed", from: "2026-09-01", to: null }],
  ])("the range %j is kept", async (range) => {
    const store = memoryStore();
    const filters = { range, networks: [], countries: [] };
    await saveView(store, savedViewWith({ view: { filters } }));
    expect((await listViews(store)).views[0].view.filters).toEqual(filters);
  });

  test.each([
    [undefined],
    [{ kind: "month" }],
    [{ kind: "last", days: -7 }],
    [{ kind: "fixed", from: "2026-02-30", to: null }],
    [{ kind: "fixed", from: "2026-09-01" }],
  ])("the range %j becomes all dates", async (range) => {
    const filters = { range, networks: [], countries: [] };
    const store = storeWith(savedViewWith({ view: { filters } }));
    expect((await listViews(store)).views[0].view.filters.range).toEqual({
      kind: "all",
    });
  });
});

describe("saveView", () => {
  test("updating a view keeps its place and the other views", async () => {
    const other = savedViewWith({ id: "v2", name: "Other" });
    const store = storeWith(savedViewWith(), other);
    const updated = savedViewWith({ view: { search: "match" } });
    await saveView(store, updated);
    expect((await listViews(store)).views).toEqual([updated, other]);
  });

  test("an invalid view writes nothing", async () => {
    const store = memoryStore();
    await saveView(store, savedViewWith({ name: "" }));
    expect(store.getItem(STORAGE_KEY)).toBeNull();
  });

  test("a failing write returns a rejected promise", async () => {
    const store = {
      ...memoryStore(),
      setItem: () => {
        throw new Error("Storage is full");
      },
    };
    await expect(saveView(store, savedViewWith())).rejects.toThrow(
      "Storage is full",
    );
  });
});

describe("deleteView", () => {
  test("deletes by id and keeps the others", async () => {
    const store = storeWith(savedViewWith(), savedViewWith({ id: "v2" }));
    await deleteView(store, "v1");
    expect(await listedIds(store)).toEqual(["v2"]);
  });

  test("deleting an unknown id changes nothing", async () => {
    const store = storeWith(savedViewWith());
    const before = store.getItem(STORAGE_KEY);
    await deleteView(store, "missing");
    expect(store.getItem(STORAGE_KEY)).toBe(before);
  });
});

describe("removeCorruptedViews", () => {
  test("moves invalid items to the log and keeps the valid ones", async () => {
    const broken = savedViewWith({ id: "v2", name: "" });
    const store = storeWith(savedViewWith(), broken);
    store.setItem(CORRUPT_KEY, JSON.stringify(["old"]));

    await removeCorruptedViews(store);

    expect(await listViews(store)).toEqual({
      views: [savedViewWith()],
      corrupted: false,
      columnsDropped: false,
    });
    const log = JSON.parse(store.getItem(CORRUPT_KEY));
    expect(log).toEqual(["old", JSON.stringify(broken)]);
  });

  test("keeps the backup of an unreadable store", async () => {
    const store = memoryStore({ [STORAGE_KEY]: '{"broken' });

    await removeCorruptedViews(store);

    expect(await listViews(store)).toEqual({
      views: [],
      corrupted: false,
      columnsDropped: false,
    });
    expect(JSON.parse(store.getItem(CORRUPT_KEY))).toEqual(['{"broken']);
  });

  test("a view with one unknown column stays as it is stored", async () => {
    const columns = [{ metric: "spend" }, { metric: "ltv", n: 7 }];
    const store = storeWith(savedViewWith({ view: { columns } }));
    const before = store.getItem(STORAGE_KEY);

    await removeCorruptedViews(store);

    expect(store.getItem(STORAGE_KEY)).toBe(before);
  });
});

describe("async storage", () => {
  test("the storage functions return promises", async () => {
    const store = memoryStore();
    const calls = [
      listViews(store),
      saveView(store, savedViewWith()),
      deleteView(store, "v1"),
      removeCorruptedViews(store),
    ];
    for (const call of calls) expect(call).toBeInstanceOf(Promise);
    await Promise.all(calls);
  });
});
