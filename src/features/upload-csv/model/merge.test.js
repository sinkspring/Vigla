import { describe, expect, test } from "vitest";
import { buildTable } from "../../../entities/campaign/index.ts";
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

  test("an upload with no rows keeps the previous data", () => {
    const empty = { rows: [], campaigns: [], fields: [] };
    const { rows, campaigns, fields, asOf } = previous;
    expect(mergeUpload(previous, empty, "2026-10-05")).toEqual({
      rows,
      campaigns,
      fields,
      asOf,
    });
  });

  describe("revenue that wasn't final when exported", () => {
    // Each upload is [field, export date]. The row is from 1 October, so D7 is
    // final from 8 October; it has no country, so the store fee is 30%.
    const roasAfter = (...uploads) => {
      let state = previous;
      for (const [field, exportDate] of uploads) {
        const dataset = {
          rows: [{ ...row("applovin:1", 10), [field]: 4 }],
          campaigns: [],
          fields: ["date", "campaignId", "country", "spend", field],
        };
        state = {
          source: "upload",
          ...mergeUpload(state, dataset, exportDate),
        };
      }
      return buildTable(state.rows, {
        keyFunc: (r) => r.campaignId,
        columns: [{ metric: "roas", n: 7 }],
        asOf: state.asOf,
        filters: { networks: ["applovin"] },
      }).total.cells.roasD7.value;
    };
    const early = "2026-10-04";
    const final = "2026-10-08";

    test.each([
      ["purchases, then ads", ["iapRevD7", early], ["adRevD7", final]],
      ["a total, then ads", ["revD7", early], ["adRevD7", final]],
      [
        "ads and purchases, then ads",
        ["adRevD7", early],
        ["iapRevD7", early],
        ["adRevD7", final],
      ],
    ])("%s: unknown until its file comes again", (_, ...uploads) => {
      expect(roasAfter(...uploads)).toBeNull();
    });

    test("both files again: net IAP + ad", () => {
      expect(
        roasAfter(["iapRevD7", early], ["adRevD7", final], ["iapRevD7", final]),
      ).toBeCloseTo(0.68, 4);
    });

    test("a network with ad revenue only shows it after its next file", () => {
      expect(roasAfter(["adRevD7", early], ["adRevD7", final])).toBe(0.4);
    });
  });
});
