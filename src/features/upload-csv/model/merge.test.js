import { describe, expect, test } from "vitest";
import { mergeUpload } from "./merge.js";

const row = (campaignId, spend) => ({
  date: "2026-10-01",
  campaignId,
  country: null,
  spend,
});

const upload = {
  rows: [row("unity:1", 20)],
  campaigns: [{ id: "unity:1", name: "New name", network: "unity" }],
  fields: ["date", "campaignId", "spend", "country"],
};

const previous = {
  source: "upload",
  rows: [row("unity:1", 10), row("meta:1", 5)],
  campaigns: [{ id: "unity:1", name: "Old name", network: "unity" }],
  fields: ["date", "campaignId", "spend", "impressions"],
  asOf: { unity: "2026-10-02", meta: "2026-10-03" },
};

describe("mergeUpload", () => {
  test("the first upload replaces the sample", () => {
    const data = mergeUpload(
      { ...previous, source: "sample", fields: null },
      upload,
      "2026-10-05",
    );
    expect(data).toEqual({ ...upload, asOf: { unity: "2026-10-05" } });
  });

  test("a later upload merges rows, names, fields and export dates", () => {
    expect(mergeUpload(previous, upload, "2026-10-05")).toEqual({
      rows: [row("unity:1", 20), row("meta:1", 5)],
      campaigns: upload.campaigns,
      fields: ["date", "campaignId", "spend", "impressions", "country"],
      asOf: { unity: "2026-10-05", meta: "2026-10-03" },
    });
  });
});
