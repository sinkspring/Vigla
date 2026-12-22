import { describe, expect, test } from "vitest";
import { annotatedDates, annotationsFor } from "./queries.js";

describe("annotation queries", () => {
  test("annotationsFor keeps the campaign's and global notes, newest first", () => {
    const annotations = [
      { id: "old", campaignId: "unity:1", date: "2026-10-01" },
      { id: "other", campaignId: "unity:2", date: "2026-10-02" },
      { id: "global", campaignId: null, date: "2026-10-03" },
    ];
    const ids = annotationsFor(annotations, "unity:1").map((a) => a.id);
    expect(ids).toEqual(["global", "old"]);
    expect(annotations[0].id).toBe("old");
  });

  test("annotatedDates covers a range across a month end, both ends included", () => {
    const dates = annotatedDates([
      { date: "2026-10-30", endDate: "2026-11-01" },
      { date: "2026-10-05", endDate: null },
    ]);
    expect([...dates]).toEqual([
      "2026-10-30",
      "2026-10-31",
      "2026-11-01",
      "2026-10-05",
    ]);
  });
});
