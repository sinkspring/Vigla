import { describe, expect, test } from "vitest";
import {
  closeForm,
  noteFromForm,
  openForm,
  putNote,
  removeNote,
} from "./notes.js";

const first = { id: "a", text: "First", campaignId: null, author: "Kate" };
const second = { id: "b", text: "Second", campaignId: "unity:1" };
const state = {
  screen: { name: "campaign", id: "unity:1" },
  annotations: [first, second],
  editingId: null,
  formOpen: false,
};
const created = { id: "c", createdAt: "2026-12-22T10:00:00Z" };

describe("note changes", () => {
  test("the form opens empty or for a note, and closes", () => {
    expect(openForm(state)).toMatchObject({ editingId: null, formOpen: true });
    const editing = openForm(state, "a");
    expect(editing).toMatchObject({ editingId: "a", formOpen: true });
    expect(closeForm(editing)).toEqual(state);
  });

  test("a new note belongs to the open campaign", () => {
    expect(noteFromForm(state, { text: "New" }, created)).toEqual({
      ...created,
      text: "New",
      campaignId: "unity:1",
      countries: [],
      author: null,
    });
  });

  test("an edited note keeps its id, campaign and author", () => {
    const editing = openForm(state, "a");
    expect(noteFromForm(editing, { text: "Changed" }, created)).toEqual({
      ...first,
      text: "Changed",
    });
    expect(first.text).toBe("First");
  });

  test("putNote replaces in place or adds at the end; the old state stays", () => {
    const changed = { ...first, text: "Changed" };
    expect(putNote(state, changed).annotations).toEqual([changed, second]);
    expect(putNote(state, created).annotations).toEqual([
      first,
      second,
      created,
    ]);
    expect(state.annotations).toEqual([first, second]);
  });

  test("removeNote removes only that note", () => {
    expect(removeNote(state, "a").annotations).toEqual([second]);
  });
});
