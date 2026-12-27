import { describe, expect, test } from "vitest";
import { importCsv, importCsvParts, mergeRows } from "./import.js";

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

  test("a decimal comma in a non-numeric column is not converted", () => {
    const result = importCsv(
      csv(
        "date;campaignId;country;spend;installs",
        "2026-10-21;12,34;DE;1,50;3",
      ),
      { source: "google" },
    );
    expect(result.report.accepted).toBe(1);
    expect(result.dataset.rows[0].campaignId).toBe("google:12,34");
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

describe("importCsvParts", () => {
  const run = (text, maxLength) => {
    const steps = importCsvParts(text, { maxLength });
    const parts = [];
    let step = steps.next();
    while (!step.done) {
      parts.push(step.value.part);
      step = steps.next();
    }
    return { parts, result: step.value };
  };

  test("split parts give the same result as importing the whole file once", () => {
    const text = csv(
      "date,campaignId,country,spend,installs,campaignName",
      "2026-10-21,applovin:1,US,10,2,Puzzle",
      "2026-10-22,applovin:1,US,10,2,Puzzle",
      "2026-10-21,applovin:1,US,11,2,Puzzle",
      "",
      "2026-10-23,applovin:1,US,-1,2,Puzzle",
      "2026-10-24,applovin:1,US,12,2,Other",
      "2026-10-25,applovin:2,US,12,2,Puzzle",
    );
    const { parts, result } = run(text, 100);

    expect(parts.length).toBeGreaterThan(1);
    expect(parts).toEqual(parts.map((_, index) => index + 1));
    expect(result).toEqual(importCsv(text));
    expect(result.report.rejected.map((row) => row.line)).toEqual([4, 6]);
  });

  test("a file under the cap is one part", () => {
    const text = csv(HEADER, ROW);
    expect(run(text, 10_000)).toEqual({
      parts: [1],
      result: importCsv(text),
    });
  });

  test("a BOM CRLF semicolon file with decimal commas splits like one import", () => {
    const text =
      "\uFEFFdate;campaignId;country;spend;installs\r\n" +
      "2026-10-21;applovin:1;DE;1,50;3\r\n" +
      "2026-10-22;applovin:1;DE;2,25;4\r\n" +
      "2026-10-23;applovin:1;DE;3,00;5\r\n";
    const { parts, result } = run(text, 80);

    expect(parts.length).toBeGreaterThan(1);
    expect(result).toEqual(importCsv(text));
    expect(result.dataset.rows.map((row) => row.spend)).toEqual([1.5, 2.25, 3]);
  });

  test("an unterminated quote in a later part names its original line", () => {
    const text = csv(
      HEADER,
      ROW,
      row("2026-10-22", "10"),
      '"2026-10-23,applovin:5f8a66qb,US,12.5,3',
    );
    const { parts, result } = run(text, 90);

    expect(parts.length).toBeGreaterThan(1);
    expect(result).toEqual(importCsv(text));
    expect(result.report.notes).toContain(
      "Unterminated quote starting on line 4",
    );
  });
});

describe("upload sources", () => {
  test("a network source prefixes a bare campaign id and reads canonical headers", () => {
    const result = importCsv(
      csv(
        "date,campaignId,country,spend,installs,retainedD1",
        "2026-10-21,5f8a66qb,US,12.5,3,2",
      ),
      { source: "applovin" },
    );

    expect(result.ok).toBe(true);
    expect(result.report.accepted).toBe(1);
    expect(result.dataset.rows[0].campaignId).toBe("applovin:5f8a66qb");
    expect(result.dataset.rows[0].retainedD1).toBe(2);
    expect(result.dataset.fields).toContain("retainedD1");
  });

  test("a network source keeps an already prefixed campaign id", () => {
    const result = importCsv(csv(HEADER, ROW), { source: "applovin" });
    expect(result.dataset.rows[0].campaignId).toBe("applovin:5f8a66qb");
  });

  test("two headers that normalise to one field are a file-level problem", () => {
    const result = importCsv(
      csv(
        "date,campaignId,spend,installs,retainedD1, RetainedD1",
        "2026-10-21,5f8a66qb,12.5,3,2,3",
      ),
      { source: "applovin" },
    );

    expect(result).toEqual({
      ok: false,
      problems: [{ line: 1, field: "retainedD1", reason: "duplicate column" }],
      notes: [],
    });
  });

  test("an unknown network is a file-level problem", () => {
    expect(importCsv(csv(HEADER, ROW), { source: "yandex" })).toEqual({
      ok: false,
      problems: [{ line: null, field: "source", reason: "unknown network" }],
      notes: [],
    });
  });
});

describe("API column names", () => {
  test("AppLovin's names give the same dataset as Vigla names", () => {
    const values = "2026-10-21,5f8a66qb,US_Puzzle,US,12.5,3,900,40,1,2.5,4,6.5";
    const applovin = importCsv(
      csv(
        "day,campaign_id_external,campaign,country,cost,conversions,impressions,clicks,unique_purchasers_7d,iap_rev_7d,ad_rev_7d,total_rev_7d",
        values,
      ),
      { source: "applovin" },
    );
    const vigla = importCsv(
      csv(
        "date,campaignId,campaignName,country,spend,installs,impressions,clicks,payersD7,iapRevD7,adRevD7,revD7",
        values.replace("5f8a66qb", "applovin:5f8a66qb"),
      ),
    );

    expect(applovin.report).toEqual({ accepted: 1, rejected: [], notes: [] });
    expect(applovin.dataset).toEqual(vigla.dataset);
  });

  describe("proposed", () => {
    test.each([
      [
        "google",
        "segments.date,campaign.id,campaign.name,segments.geo_target_country,metrics.cost_micros,metrics.biddable_app_install_conversions",
        "2026-10-21,7,A,geoTargetConstants/2840,12500000,3",
        {},
      ],
      [
        "unity",
        "timestamp,campaign id,campaign name,country,spend,installs,starts,d7Retained,d7Payer,d7IapRevenue,d7AdRevenue",
        "2026-10-21T00:00:00.000Z,7,A,US,12.5,3,900,2,1,4,5",
        {
          impressions: 900,
          retainedD7: 2,
          payersD7: 1,
          iapRevD7: 4,
          adRevD7: 5,
        },
      ],
      [
        "meta",
        "date_start,campaign_id,campaign_name,country,spend,mobile_app_install",
        "2026-10-21,7,A,US,12.5,3",
        {},
      ],
      [
        "mintegral",
        "Date\tCampaign Id\tLocation\tCurrency\tSpend\tConversion\tImpression\tClick",
        "20261021\t7\tUS\tUSD\t12.5\t3\t900\t40",
        { impressions: 900, clicks: 40 },
      ],
      [
        "ironsource",
        "date,campaign_id,campaign_name,country,spend,installs",
        "2026-10-21T00:00:00.000Z,7,A,US,12.5,3",
        {},
      ],
      [
        "tiktok",
        "stat_time_day,campaign_id,campaign_name,country_code,spend,app_install,day7_retention",
        "2026-10-21 00:00:00,7,A,US,12.5,3,2",
        { retainedD7: 2 },
      ],
      [
        "moloco",
        "date,campaign.id,campaign.title,campaign.country,metric.spend,metric.installs,metric.cohort_purchaser.d7,metric.cohort_revenue.d7",
        "2026-10-21,7,A,USA,12.5,3,1,9",
        { payersD7: 1, revD7: 9 },
      ],
      [
        "liftoff",
        "date,campaign_id,country_code,spend,installs",
        "2026-10-21,7,US,12.5,3",
        {},
      ],
    ])("%s", (source, header, values, extra) => {
      const { dataset, report } = importCsv(csv(header, values), { source });
      expect(report).toEqual({ accepted: 1, rejected: [], notes: [] });
      expect(dataset.rows[0]).toMatchObject({
        date: "2026-10-21",
        campaignId: `${source}:7`,
        country: "US",
        spend: 12.5,
        installs: 3,
        ...extra,
      });
    });

    test.each([
      [
        "appsflyer",
        "date,pid,af_c_id,c,geo,users,cost,af_purchase_unique_users_day_7,af_purchase_sum_day_7,af_ad_revenue_sum_day_7",
        "2026-10-21,googleadwords_int,7,A,US,3,12.5,1,4,5",
        "2026-10-21,Organic,None,None,US,3,0,1,4,5",
        { payersD7: 1 },
      ],
      [
        "adjust",
        "day,partner,campaign_id_network,campaign_network,country_code,installs,network_cost,retained_users_d7,revenue_total_d7,ad_revenue_total_d7",
        "2026-10-21,google_ads,7,A,US,3,12.5,2,4,5",
        "2026-10-21,Organic,unknown,unknown,US,3,0,2,4,5",
        { retainedD7: 2 },
      ],
    ])(
      "%s: the network comes from the row, organic installs are rejected",
      (source, header, paid, organic, extra) => {
        const { dataset, report } = importCsv(csv(header, paid, organic), {
          source,
        });
        expect(dataset.rows).toHaveLength(1);
        expect(dataset.rows[0]).toMatchObject({
          campaignId: "google:7",
          country: "US",
          iapRevD7: 4,
          adRevD7: 5,
          ...extra,
        });
        expect(dataset.fields).not.toContain("network");
        expect(report.rejected[0].problems[0].field).toBe("campaignId");
      },
    );

    test("a tracker's file without a network column is a file-level problem", () => {
      const result = importCsv(
        csv("day,campaign_id_network,installs,cost", "2026-10-21,7,3,12.5"),
        { source: "adjust" },
      );
      expect(result.problems).toEqual([
        { line: 1, field: "network", reason: "missing required column" },
      ]);
    });

    const META_HEADER =
      "Reporting starts,Reporting ends,Campaign ID,Campaign name,Country,Amount spent (USD),Mobile app installs,Clicks (all)";

    test("Meta's Ads Manager names", () => {
      const { dataset } = importCsv(
        csv(META_HEADER, "2026-10-21,2026-10-21,7,A,US,12.5,3,40"),
        { source: "meta" },
      );
      expect(dataset.rows[0]).toMatchObject({
        date: "2026-10-21",
        campaignId: "meta:7",
        country: "US",
        spend: 12.5,
        installs: 3,
        clicks: 40,
      });
    });

    test("a row that covers more than one day is rejected", () => {
      const { report } = importCsv(
        csv(META_HEADER, "2026-10-01,2026-10-31,7,A,US,3000,3,40"),
        { source: "meta" },
      );
      expect(report.accepted).toBe(0);
      expect(report.rejected[0].problems[0].field).toBe("date");
    });

    test.each([
      ["clicks,network_clicks", "1,2"],
      ["network_clicks,clicks", "2,1"],
    ])("of the columns %s, the network's is used", (columns, values) => {
      const { dataset, report } = importCsv(
        csv(
          `day,partner,campaign_id_network,installs,cost,${columns}`,
          `2026-10-21,facebook,7,3,12.5,${values}`,
        ),
        { source: "adjust" },
      );
      expect(dataset.rows[0]).toMatchObject({
        campaignId: "meta:7",
        clicks: 2,
      });
      expect(report.notes).toEqual([
        'Ignored column "clicks": "network_clicks" is used instead',
      ]);
    });

    test("Adjust's network_cost is used before cost", () => {
      const { dataset } = importCsv(
        csv(
          "day,partner,campaign_id_network,installs,cost,network_cost",
          "2026-10-21,facebook,7,3,1,12.5",
        ),
        { source: "adjust" },
      );
      expect(dataset.rows[0].spend).toBe(12.5);
    });

    test("an Adjust file split by network is a file-level problem", () => {
      const result = importCsv(
        csv(
          "day,network,campaign_id_network,installs,network_cost",
          "2026-10-21,Facebook Installs,7,3,12.5",
        ),
        { source: "adjust" },
      );
      expect(result.ok).toBe(false);
      expect(result.problems).toHaveLength(1);
      expect(result.problems[0].field).toBe("network");
    });

    test.each([
      ["tiktok", "stat_time_day,campaign_id,spend,app_install,currency", "EUR"],
      ["meta", "date_start,campaign_id,spend,installs,date_stop", "2026-10-31"],
    ])("%s: a row with %s ending in %s is rejected", (source, header, last) => {
      const { report } = importCsv(csv(header, `2026-10-21,7,12.5,3,${last}`), {
        source,
      });
      expect(report.accepted).toBe(0);
      expect(report.rejected).toHaveLength(1);
    });

    test("Google micros written as decimals are still divided", () => {
      const { dataset } = importCsv(
        csv(
          "segments.date,campaign.id,metrics.cost_micros,installs",
          "2026-10-21,7,12500000.0,3",
        ),
        { source: "google" },
      );
      expect(dataset.rows[0].spend).toBe(12.5);
    });

    test.each(["2026-10-01 - 2026-10-31", "2026-10-21T05:00:00.000Z"])(
      "a date that isn't one whole day is rejected: %s",
      (date) => {
        const { report } = importCsv(
          csv("timestamp,campaign id,spend,installs", `${date},7,12.5,3`),
          { source: "unity" },
        );
        expect(report.rejected[0].problems[0].reason).toBe("not a valid date");
      },
    );

    test("a row in another currency is rejected", () => {
      const { report } = importCsv(
        csv(
          "Date,Campaign Id,Currency,Spend,Conversion",
          "20261021,7,CNY,12.5,3",
        ),
        { source: "mintegral" },
      );
      expect(report.accepted).toBe(0);
      expect(report.rejected[0].problems[0].field).toBe("currency");
    });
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
    const result = mergeRows(
      [first, second],
      [replacement, added],
      Object.keys(first),
    );
    expect(result.replaced).toBe(1);
    expect(result.rows).toEqual([replacement, second, added]);
    expect(first.spend).toBe(1);
  });

  test("a second file for the same days fills in its own columns only", () => {
    const upload = (column) =>
      importCsv(
        csv(
          `date,pid,af_c_id,geo,users,cost,${column}`,
          "2026-10-21,applovin_int,7,US,3,12.5,4",
        ),
        { source: "appsflyer" },
      ).dataset;
    const purchases = upload("af_purchase_sum_day_7");
    const ads = upload("af_ad_revenue_sum_day_7");

    const { rows } = mergeRows(purchases.rows, ads.rows, ads.fields);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ spend: 12.5, iapRevD7: 4, adRevD7: 4 });
  });
});
