import { describe, expect, test } from "vitest";
import { fixture } from "./fixture.js";
import { parseRow } from "./row.ts";

/** Turns a typed row into a record of CSV strings, null becoming "". */
function asRecord(row) {
  return Object.fromEntries(
    Object.entries(row).map(([field, value]) => [
      field,
      value === null ? "" : String(value),
    ]),
  );
}

/** A valid record; each test overrides only the fields it checks. */
const recordWith = (fields = {}) => ({
  date: "2026-10-21",
  campaignId: "applovin:5f8a66qb",
  country: "US",
  spend: "12.5",
  installs: "3",
  impressions: "",
  clicks: "",
  ...fields,
});

describe("parseRow", () => {
  test("a complete sample record becomes the same typed row", () => {
    const row = fixture[0];

    expect(parseRow(asRecord(row), 2)).toEqual({ ok: true, row });
  });

  test("country is null when empty and must be an ISO alpha-2 code otherwise", () => {
    expect(parseRow(recordWith({ country: "" }), 2).row.country).toBeNull();
    expect(parseRow(recordWith({ country: "usa" }), 5)).toEqual({
      ok: false,
      problems: [
        {
          line: 5,
          field: "country",
          reason: "not an ISO alpha-2 code",
        },
      ],
    });
  });

  test("a lowercase country code is accepted and uppercased", () => {
    expect(parseRow(recordWith({ country: "us" }), 2).row.country).toBe("US");
  });

  test.each([
    ["UK", "GB"],
    ["el", "GR"],
  ])("country %s becomes the ISO code %s", (country, iso) => {
    expect(parseRow(recordWith({ country }), 2).row.country).toBe(iso);
  });

  test('impressions is null when empty and "0" is zero', () => {
    expect(
      parseRow(recordWith({ impressions: "" }), 2).row.impressions,
    ).toBeNull();
    expect(parseRow(recordWith({ impressions: "0" }), 2).row.impressions).toBe(
      0,
    );
  });

  test('a cohort field is null when empty and "0" is zero', () => {
    expect(
      parseRow(recordWith({ retainedD7: "" }), 2).row.retainedD7,
    ).toBeNull();
    expect(parseRow(recordWith({ retainedD7: "0" }), 2).row.retainedD7).toBe(0);
  });

  test('spend " 12.5 " is trimmed to 12.5', () => {
    expect(parseRow(recordWith({ spend: " 12.5 " }), 2).row.spend).toBe(12.5);
  });

  test("an empty spend is a problem", () => {
    expect(parseRow(recordWith({ spend: "" }), 4)).toEqual({
      ok: false,
      problems: [{ line: 4, field: "spend", reason: "spend is required" }],
    });
  });

  test("a negative spend is a problem", () => {
    expect(parseRow(recordWith({ spend: "-3" }), 4)).toEqual({
      ok: false,
      problems: [{ line: 4, field: "spend", reason: "negative" }],
    });
  });

  test('spend "-0" is stored as zero', () => {
    expect(parseRow(recordWith({ spend: "-0" }), 4).row.spend).toBe(0);
  });

  test.each(["12abc", "1 204", "1,204.50"])(
    "spend %s is not a number",
    (spend) => {
      expect(parseRow(recordWith({ spend }), 6)).toEqual({
        ok: false,
        problems: [{ line: 6, field: "spend", reason: "not a number" }],
      });
    },
  );

  test('installs "3.5" is not a whole number', () => {
    expect(parseRow(recordWith({ installs: "3.5" }), 7)).toEqual({
      ok: false,
      problems: [{ line: 7, field: "installs", reason: "not a whole number" }],
    });
  });

  test.each(["2026-02-30", "21.10.2026", "2026-10-21T00:00"])(
    "date %s is not a valid date",
    (date) => {
      expect(parseRow(recordWith({ date }), 3)).toEqual({
        ok: false,
        problems: [{ line: 3, field: "date", reason: "not a valid date" }],
      });
    },
  );

  test('campaignId "applovin" without a colon is a problem', () => {
    expect(parseRow(recordWith({ campaignId: "applovin" }), 8)).toEqual({
      ok: false,
      problems: [
        { line: 8, field: "campaignId", reason: "expected network:id" },
      ],
    });
  });

  test("a column not in the dictionary is ignored", () => {
    const result = parseRow(recordWith({ notes: "ignore me" }), 2);

    expect(result.ok).toBe(true);
    expect(result.row).not.toHaveProperty("notes");
  });

  test("three problems in one record are all reported with the line number", () => {
    const result = parseRow(
      recordWith({
        date: "2026-02-30",
        spend: "-3",
        installs: "3.5",
      }),
      9,
    );

    expect(result.ok).toBe(false);
    expect(result.problems).toHaveLength(3);
    expect(result.problems).toContainEqual({
      line: 9,
      field: "date",
      reason: "not a valid date",
    });
    expect(result.problems).toContainEqual({
      line: 9,
      field: "spend",
      reason: "negative",
    });
    expect(result.problems).toContainEqual({
      line: 9,
      field: "installs",
      reason: "not a whole number",
    });
  });

  test("missing optional fields become null", () => {
    const result = parseRow(
      {
        date: "2026-10-21",
        campaignId: "applovin:5f8a66qb",
        spend: "12.5",
        installs: "3",
      },
      2,
    );

    expect(result.ok).toBe(true);
    expect(result.row.country).toBeNull();
    expect(result.row.impressions).toBeNull();
    expect(result.row.clicks).toBeNull();
    expect(result.row.retainedD7).toBeNull();
    expect(result.row.revD7).toBeNull();
  });

  test("an extra cohort column in the record is read", () => {
    const result = parseRow(recordWith({ revD60: "42.5" }), 2);
    expect(result.row.revD60).toBe(42.5);
  });

  test("a malformed cohort value is a problem", () => {
    expect(parseRow(recordWith({ payersD7: "2.5" }), 4)).toEqual({
      ok: false,
      problems: [{ line: 4, field: "payersD7", reason: "not a whole number" }],
    });
  });

  test("a space inside campaignId is rejected", () => {
    expect(
      parseRow(recordWith({ campaignId: "applovin: 5f8a66qb" }), 8),
    ).toEqual({
      ok: false,
      problems: [
        { line: 8, field: "campaignId", reason: "expected network:id" },
      ],
    });
  });
});
