import { describe, expect, test } from "vitest";
import { initialState } from "./state.js";
import { applyUpload, restoreData } from "./upload.js";

const data = {
  rows: [
    { date: "2026-10-02", campaignId: "unity:1" },
    { date: "2026-10-01", campaignId: "unity:1" },
  ],
  campaigns: [{ id: "unity:1", name: "One", network: "unity" }],
  fields: ["date", "campaignId"],
  asOf: { unity: "2026-10-05" },
};
const report = {
  ok: true,
  accepted: 2,
  rejected: [],
  notes: [],
  campaigns: [],
};

const stateOn = (screen) => ({
  ...initialState({ annotations: [], corrupted: false }),
  screen,
  parsing: true,
});

describe("upload state", () => {
  test("an upload brings its data, report and first day; the old state stays", () => {
    const old = stateOn({ name: "list" });
    const state = applyUpload(old, data, report);
    expect(state).toMatchObject({
      ...data,
      load: { status: "loaded", error: null },
      source: "upload",
      parsing: false,
      uploadReport: report,
    });
    expect(state.view.filters.from).toBe("2026-10-01");
    expect(old.view.filters.from).toBe("2026-01-01");
  });

  test("an open campaign that is in the upload stays open", () => {
    const screen = { name: "campaign", id: "unity:1" };
    expect(applyUpload(stateOn(screen), data, report).screen).toBe(screen);
  });

  test("an open campaign missing from the upload gives the list and a note", () => {
    const old = {
      ...stateOn({ name: "campaign", id: "meta:1" }),
      formOpen: true,
    };
    const state = applyUpload(old, data, report);
    expect(state.screen).toEqual({ name: "list" });
    expect(state.formOpen).toBe(false);
    expect(state.uploadReport.notes).toEqual([
      "The campaign you had open is not in this upload.",
    ]);
    expect(report.notes).toEqual([]);
  });

  test("restoreData brings back data and status but not the screen or notes", () => {
    const previous = applyUpload(stateOn({ name: "list" }), data, report);
    const now = {
      ...stateOn({ name: "campaign", id: "unity:1" }),
      annotations: [{ id: "a" }],
    };
    const failure = { ok: false, problems: [], notes: [] };
    expect(restoreData(now, previous, failure)).toEqual({
      ...now,
      ...data,
      load: previous.load,
      source: "upload",
      parsing: false,
      uploadReport: failure,
    });
  });
});
