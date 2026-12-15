import { describe, expect, test } from "vitest";
import { importCsv, mergeRows } from "./import.js";

const HEADER = "date,campaignId,country,spend,installs";
const row = (date = "2026-10-21", spend = "12.5") =>
  `${date},applovin:5f8a66qb,US,${spend},3`;
const ROW = row();
const csv = (...lines) => lines.join("\n");

describe("importCsv", () => {
  test("an empty file is a file-level problem", () => {
    expect(importCsv("")).toEqual({
      ok: false,
      problems: [{ line: 1, field: null, reason: "the file is empty" }],
      notes: [],
    });
  });

  test("a header with no data rows has no rows and a note", () => {
    const result = importCsv(`${HEADER}\n`);
    expect(result.ok).toBe(true);
    expect(result.dataset.rows).toEqual([]);
    expect(result.report).toEqual({
      accepted: 0,
      rejected: [],
      notes: ["no data rows"],
    });
  });

  test.each([" Spend ", "SPEND"])(
    "header %s is matched to spend",
    (spendHeader) => {
      const result = importCsv(
        csv(
          `date,campaignId,${spendHeader},installs`,
          "2026-10-21,applovin:5f8a66qb,12.5,3",
        ),
      );
      expect(result.dataset.rows[0].spend).toBe(12.5);
      expect(result.report.notes).toEqual([]);
    },
  );

  test("a required column missing from the header is one file-level problem", () => {
    const result = importCsv(
      csv(
        "date,campaignId,installs",
        "2026-10-21,applovin:5f8a66qb,3",
        "2026-10-22,applovin:5f8a66qb,4",
      ),
    );
    expect(result).toEqual({
      ok: false,
      problems: [
        { line: 1, field: "spend", reason: "missing required column" },
      ],
      notes: [],
    });
  });

  test("a trailing newline adds no rejected row", () => {
    const result = importCsv(`${HEADER}\n${ROW}\n`);
    expect(result.report.accepted).toBe(1);
    expect(result.report.rejected).toEqual([]);
    expect(result.report.notes).toEqual([]);
  });

  test("an empty line in the middle is skipped and counted in the notes", () => {
    const result = importCsv(csv(HEADER, ROW, "", row("2026-10-22", "10")));
    expect(result.report.accepted).toBe(2);
    expect(result.report.rejected).toEqual([]);
    expect(result.report.notes).toEqual(["1 blank line skipped"]);
  });

  test("the same date, campaign and country twice rejects the second as duplicate", () => {
    const result = importCsv(csv(HEADER, ROW, ROW));
    expect(result.report.accepted).toBe(1);
    expect(result.report.rejected).toEqual([
      {
        line: 3,
        problems: [{ line: 3, field: null, reason: "duplicate of line 2" }],
      },
    ]);
    expect(result.report.notes).toEqual([]);
  });

  test("asOf is the latest accepted date", () => {
    const result = importCsv(
      csv(
        HEADER,
        row("2026-10-19"),
        row("2026-10-21"),
        row("2026-12-01", "-3"),
      ),
    );
    expect(result.dataset.asOf).toBe("2026-10-21");
    expect(result.report.notes).toEqual([]);
  });

  test("campaigns are built from campaignName when present and empty when absent", () => {
    const withName = importCsv(
      csv(
        "date,campaignId,country,spend,installs,campaignName",
        "2026-10-21,applovin:5f8a66qb,US,12.5,3,Puzzle",
        "2026-10-22,applovin:5f8a66qb,US,10,2,Puzzle",
      ),
    );
    const withoutName = importCsv(csv(HEADER, ROW));
    expect(withName.dataset.campaigns).toEqual([
      { id: "applovin:5f8a66qb", name: "Puzzle", network: "applovin" },
    ]);
    expect(withoutName.dataset.campaigns).toEqual([]);
    expect(withName.report.notes).toEqual([]);
    expect(withoutName.report.notes).toEqual([]);
  });

  test("one valid row, one invalid row and one empty line", () => {
    const result = importCsv(csv(HEADER, ROW, "", row("2026-10-22", "-3")));
    expect(result.report.accepted).toBe(1);
    expect(result.report.rejected).toEqual([
      {
        line: 4,
        problems: [{ line: 4, field: "spend", reason: "negative" }],
      },
    ]);
    expect(result.report.notes).toEqual(["1 blank line skipped"]);
  });

  test("dataset.fields lists the header's DailyRow fields without campaignName or unknown columns", () => {
    const result = importCsv(
      csv(
        "date,campaignId,country,spend,installs,impressions,retainedD7,campaignName,notes",
        "2026-10-21,applovin:5f8a66qb,US,12.5,3,1000,5,Puzzle,ignore",
      ),
    );
    expect(result.dataset.fields).toEqual([
      "date",
      "campaignId",
      "country",
      "spend",
      "installs",
      "impressions",
      "retainedD7",
    ]);
  });

  test("dataset.fields comes from the header even when there are no data rows", () => {
    const result = importCsv(`${HEADER}\n`);
    expect(result.dataset.fields).toEqual([
      "date",
      "campaignId",
      "country",
      "spend",
      "installs",
    ]);
  });
});

describe("proposed", () => {
  test("two headers that normalise to one field are a file-level problem", () => {
    const result = importCsv(
      csv(
        "date,campaignId, Spend ,SPEND,installs",
        "2026-10-21,applovin:5f8a66qb,12.5,12.5,3",
      ),
    );
    expect(result).toEqual({
      ok: false,
      problems: [{ line: 1, field: "spend", reason: "duplicate column" }],
      notes: [],
    });
  });

  test("cohort headers differing only by leading zeros are duplicates", () => {
    const result = importCsv(
      csv(
        "date,campaignId,country,spend,installs,retainedD7,RetainedD07",
        "2026-10-21,applovin:5f8a66qb,US,12.5,3,5,6",
      ),
    );
    expect(result).toEqual({
      ok: false,
      problems: [{ line: 1, field: "retainedD7", reason: "duplicate column" }],
      notes: [],
    });
  });

  test("an unterminated quote in the header keeps its note when the header is rejected", () => {
    const result = importCsv(
      '"date,campaignId,country,spend,installs\n2026-10-21,applovin:5f8a66qb,US,12.5,3',
    );
    expect(result.ok).toBe(false);
    expect(result.notes).toContain("Unterminated quote starting on line 1");
  });

  test("a decimal comma is accepted in a semicolon file", () => {
    const result = importCsv(
      csv(
        "date;campaignId;country;spend;installs",
        "2026-10-21;applovin:5f8a66qb;DE;1,50;3",
      ),
    );
    expect(result.report.accepted).toBe(1);
    expect(result.dataset.rows[0].spend).toBe(1.5);
    expect(result.report.notes).toEqual([]);
  });

  test("a decimal comma in an integer column is accepted as a whole number", () => {
    const result = importCsv(
      csv(
        "date;campaignId;country;spend;installs",
        "2026-10-21;applovin:5f8a66qb;DE;1,50;3,00",
      ),
    );
    expect(result.report.accepted).toBe(1);
    expect(result.dataset.rows[0].installs).toBe(3);
    expect(result.report.notes).toEqual([]);
  });

  test("a BOM and CRLF endings do not break a semicolon file", () => {
    const result = importCsv(
      "\uFEFFdate;campaignId;country;spend;installs\r\n2026-10-21;applovin:5f8a66qb;DE;1,50;3\r\n",
    );
    expect(result.report.accepted).toBe(1);
    expect(result.dataset.rows[0].spend).toBe(1.5);
    expect(result.report.notes).toEqual([]);
  });

  test.each([
    [";", "1,204"],
    [";", "1.234,56"],
    [",", '"1,5"'],
  ])("a decimal comma in a %s file: %s is not a number", (delimiter, spend) => {
    const result = importCsv(
      csv(
        `date${delimiter}campaignId${delimiter}country${delimiter}spend${delimiter}installs`,
        `2026-10-21${delimiter}applovin:5f8a66qb${delimiter}DE${delimiter}${spend}${delimiter}3`,
      ),
    );
    expect(result.report.accepted).toBe(0);
    expect(result.report.rejected[0].problems[0]).toEqual({
      line: 2,
      field: "spend",
      reason: "not a number",
    });
    expect(result.report.notes).toEqual([]);
  });

  test("an unterminated quote is a note naming the opening line", () => {
    const result = importCsv(
      csv(HEADER, '"2026-10-21,applovin:5f8a66qb,US,12.5,3'),
    );
    expect(result.ok).toBe(true);
    expect(result.report.notes).toEqual([
      "Unterminated quote starting on line 2",
    ]);
  });

  test("a quoted line break in a campaignName is not an unterminated quote", () => {
    const result = importCsv(
      csv(
        "date,campaignId,country,spend,installs,campaignName",
        '2026-10-21,applovin:5f8a66qb,US,12.5,3,"Puzzle\nPro"',
      ),
    );
    expect(result.report.accepted).toBe(1);
    expect(result.report.notes).toEqual([]);
    expect(result.dataset.campaigns[0].name).toBe("Puzzle\nPro");
  });

  test("a comma spacer row is skipped as a blank line", () => {
    const result = importCsv(csv(HEADER, ROW, ",,,,", row("2026-10-22", "10")));
    expect(result.report.accepted).toBe(2);
    expect(result.report.notes).toEqual(["1 blank line skipped"]);
  });

  test("asOf is null when no row is accepted", () => {
    const result = importCsv(csv(HEADER, row("2026-10-21", "-3")));
    expect(result.dataset.rows).toEqual([]);
    expect(result.dataset.asOf).toBeNull();
    expect(result.report.accepted).toBe(0);
    expect(result.report.notes).toEqual([]);
  });

  test("the first non-empty campaign name wins and a later different name is a note", () => {
    const result = importCsv(
      csv(
        "date,campaignId,country,spend,installs,campaignName",
        "2026-10-20,applovin:5f8a66qb,US,12.5,3,",
        "2026-10-21,applovin:5f8a66qb,US,12.5,3,Alpha",
        "2026-10-22,applovin:5f8a66qb,US,12.5,3,Beta",
      ),
    );
    expect(result.dataset.campaigns).toEqual([
      { id: "applovin:5f8a66qb", name: "Alpha", network: "applovin" },
    ]);
    expect(result.report.notes).toEqual([
      'Campaign applovin:5f8a66qb has another name "Beta" on line 4; keeping "Alpha"',
    ]);
  });

  test("an unknown column is ignored with a note", () => {
    const result = importCsv(
      csv(
        "date,campaignId,country,spend,installs,notes",
        "2026-10-21,applovin:5f8a66qb,US,12.5,3,ignore me",
      ),
    );
    expect(result.report.accepted).toBe(1);
    expect(result.report.notes).toEqual(['Ignored unknown column "notes"']);
  });

  test("header case and spaces are ignored for cohort columns too", () => {
    const result = importCsv(
      csv(
        "date,campaignId,country,spend,installs, RetainedD7 ",
        "2026-10-21,applovin:5f8a66qb,US,12.5,3,5",
      ),
    );
    expect(result.dataset.rows[0].retainedD7).toBe(5);
    expect(result.report.notes).toEqual([]);
  });

  test("a blank first line becomes the header and misses the required columns", () => {
    const result = importCsv(csv("", HEADER, ROW));
    expect(result.ok).toBe(false);
    expect(result.problems.map((problem) => problem.field)).toEqual([
      "date",
      "campaignId",
      "spend",
      "installs",
    ]);
    expect(result.notes).toEqual([]);
  });
});

describe("mergeRows", () => {
  test("replaces rows with the same key, appends new keys and counts replacements", () => {
    const first = {
      date: "2026-10-21",
      campaignId: "applovin:1",
      country: "US",
      spend: 1,
    };
    const second = { ...first, date: "2026-10-22" };
    const replacement = { ...first, spend: 2 };
    const added = { ...first, country: null };
    const result = mergeRows([first, second], [replacement, added]);
    expect(result.replaced).toBe(1);
    expect(result.rows).toEqual([replacement, second, added]);
    expect(first.spend).toBe(1);
  });
});
