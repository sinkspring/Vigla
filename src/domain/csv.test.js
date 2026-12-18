import { describe, expect, test } from "vitest";
import { parseCsv, parseCsvInfo, splitCsv } from "./csv.js";

/** The fields of the record at `index`, parsed from `text`. */
function fieldsAt(text, index = 0) {
  return parseCsv(text).records[index].fields;
}

describe("parseCsv", () => {
  test("the first line is the headers and each record starts on its own line", () => {
    const text = "Date,Campaign\n2022-01-01,adquantum_lumber_VZ_iOS_WW_adroas";

    expect(parseCsv(text)).toEqual({
      headers: ["Date", "Campaign"],
      records: [
        {
          line: 2,
          fields: {
            Date: "2022-01-01",
            Campaign: "adquantum_lumber_VZ_iOS_WW_adroas",
          },
        },
      ],
    });
  });

  test("records carry the line they start on; the header is line 1", () => {
    const records = parseCsv("a\n1\n2").records;

    expect(records.map((record) => record.line)).toEqual([2, 3]);
  });

  test("CRLF endings give the same line numbers as LF", () => {
    const lf = parseCsv('a,b\n"x\ny",2\n3,4').records;
    const crlf = parseCsv('a,b\r\n"x\r\ny",2\r\n3,4').records;

    expect(crlf.map((record) => record.line)).toEqual(
      lf.map((record) => record.line),
    );
    expect(crlf.map((record) => record.line)).toEqual([2, 4]);
  });
});

describe("the Google Sheets exports", () => {
  // RawData, line 22: the country is quoted because of its comma. The comma
  // stays in the country and does not split the row.
  test("a comma inside a quoted country name stays in one field", () => {
    const text =
      'Date,Campaign,Country\n2022-01-01,adquantum_lumber_VZ_iOS_WW_adroas,"Korea, Republic of"';

    expect(fieldsAt(text).Country).toBe("Korea, Republic of");
    expect(fieldsAt(text).Date).toBe("2022-01-01");
  });

  // GAG_IOS_Blended, line 2: `"1,180.07"` is one cell with a thousands
  // separator, so the whole amount stays in one field.
  test("a thousands separator inside quotes stays in the amount", () => {
    const text = 'Date,Spend\n2023-05-01 - 2023-05-31 Total,"1,180.07"';

    expect(fieldsAt(text).Spend).toBe("1,180.07");
  });

  // CountryPhase tabs, line 2: the list of countries is one quoted cell.
  test("a quoted list of countries is one cell", () => {
    const text =
      'Date,Countries\n2022-01-01,"United States, Korea, Republic of, Moldova, Republic of"';

    expect(fieldsAt(text).Countries).toBe(
      "United States, Korea, Republic of, Moldova, Republic of",
    );
  });

  // Every tab above is CRLF. The carriage return is part of the line break,
  // not of the last cell.
  test("CRLF endings leave no carriage return in the last cell", () => {
    const text =
      "Date,Campaign\r\n2022-01-01,adquantum_lumber_VZ_iOS_WW_adroas\r\n2022-01-02,x";
    const { headers, records } = parseCsv(text);

    expect(headers).toEqual(["Date", "Campaign"]);
    expect(records[0].fields.Campaign).toBe(
      "adquantum_lumber_VZ_iOS_WW_adroas",
    );
  });

  // GAG_IOS_Blended, line 1: the header is ` Clicks`, with the space. Keeping
  // it as written is the parser's job; matching it to `clicks` is the import's.
  test("a header keeps the space the export wrote", () => {
    const text = "Date, Clicks,Installs\n2022-01-01,36522,895";
    const { headers } = parseCsv(text);

    expect(headers[1]).toBe(" Clicks");
    expect(fieldsAt(text)[" Clicks"]).toBe("36522");
  });

  // RawData, line 1: Cyrillic headers, and a campaign type that ends in a space.
  test("Cyrillic headers and values come through unchanged", () => {
    const text = "Date,Проект,Платформа,Тип\n2022-01-01,LIM,IOS,ADROAS ";
    const { headers } = parseCsv(text);

    expect(headers[1]).toBe("Проект");
    expect(fieldsAt(text)["Тип"]).toBe("ADROAS ");
  });

  // GAG_IOS_Blended, line 7: the spacer rows between the charts are commas.
  test("a spacer row is a record of empty strings", () => {
    const text = "Date,Spend\n,\n2022-01-01,10";
    const records = parseCsv(text).records;

    expect(records[0].fields).toEqual({ Date: "", Spend: "" });
    expect(records[1].line).toBe(3);
  });
});

describe("byte-order marks and Excel locales", () => {
  // Excel's "CSV UTF-8" and Meta's Ads Manager export start the file with a
  // byte-order mark. It is not part of the first header name.
  test("a byte-order mark is not part of the first header", () => {
    const text = "\uFEFFDate,Campaign\n2022-01-01,x";

    expect(parseCsv(text).headers[0]).toBe("Date");
  });

  // In a European locale Excel saves "CSV (Comma delimited)" with `;`, a
  // decimal comma and a dot for thousands. The campaign name is quoted because
  // it holds a comma, so the file needs both a delimiter choice and quotes.
  test("a semicolon file is split on semicolons", () => {
    const text =
      'Kampagne;Kosten;Klicks;CTR;Datum\n"DACH – Play, jetzt";1.234,56;987;4,5%;01.06.2026';
    const { headers, records } = parseCsv(text);

    expect(headers).toEqual(["Kampagne", "Kosten", "Klicks", "CTR", "Datum"]);
    expect(records[0].fields.Kosten).toBe("1.234,56");
    expect(records[0].fields.Kampagne).toBe("DACH – Play, jetzt");
  });
});

describe("delimiter", () => {
  // A quote in the middle of an unquoted header cell is an inch mark, not the
  // start of a quoted segment. The header has two semicolons, so the file is
  // split on `;`.
  test("an inch mark in a header does not hide a semicolon delimiter", () => {
    const text = 'Ad 6" banner;Spend;Clicks\nx;1;2';
    const { headers, records } = parseCsv(text);

    expect(headers).toEqual(['Ad 6" banner', "Spend", "Clicks"]);
    expect(records[0].fields).toEqual({
      'Ad 6" banner': "x",
      Spend: "1",
      Clicks: "2",
    });
  });

  // The comma inside the quoted second header is ignored, so the header has
  // one semicolon and no comma outside quotes: a semicolon file. The spaces
  // before the opening quotes are dropped by the same rule.
  test("a quoted comma in a semicolon header keeps the semicolon delimiter", () => {
    const text = 'Date; "Cost, EUR"\n2022-01-01; "1,50"';
    const { headers, records } = parseCsv(text);

    expect(headers).toEqual(["Date", "Cost, EUR"]);
    expect(records[0].fields).toEqual({
      Date: "2022-01-01",
      "Cost, EUR": "1,50",
    });
  });
});

describe("quoted fields", () => {
  // Meta, TikTok and Unity allow commas, quotes and a trailing space in an ad
  // name. The name is one quoted field, `""` is one quote, and the space is
  // kept.
  test("a doubled quote is one quote", () => {
    const text =
      'Campaign name,Ad name\n"US_iOS_Playable, 30s (A/B)","He said ""play now"" "';

    expect(fieldsAt(text)["Ad name"]).toBe('He said "play now" ');
  });

  // An exporter that quotes every field writes an empty cell as `""`. The
  // cell is empty, not two quote characters.
  test("an empty quoted cell is an empty string", () => {
    const text = 'Date,Country\n2022-01-01,""';

    expect(fieldsAt(text).Country).toBe("");
  });

  // A Google Sheets dashboard with a note in a cell writes that note as one
  // quoted field with a line break in it. The note stays in one field and the
  // record stays one record.
  test("a line break inside quotes stays in the field", () => {
    const text = 'Campaign,Note\n"Q3 Launch\n(siehe Notiz)",ok';
    const { records } = parseCsv(text);

    expect(records).toHaveLength(1);
    expect(records[0].fields.Note).toBe("ok");
    expect(records[0].fields.Campaign).toBe("Q3 Launch\n(siehe Notiz)");
  });

  // The line after a quoted line break still belongs to the same record, so
  // the next record starts two lines later.
  test("a quoted line break moves the next record's line number", () => {
    const text = 'Campaign,Note\n"Q3 Launch\n(siehe Notiz)",ok\nthird,fine';
    const records = parseCsv(text).records;

    expect(records.map((record) => record.line)).toEqual([2, 4]);
  });

  // A space or other text after a closing quote is data, and the line break
  // still ends the record instead of the rest of the file landing in one cell.
  test("a character after a closing quote stays in the field", () => {
    const text = 'a,b\n"x" ,y\n1,2\n3,4';
    const { records } = parseCsv(text);

    expect(records.map((record) => record.line)).toEqual([2, 3, 4]);
    expect(records[0].fields).toEqual({ a: "x ", b: "y" });
    expect(parseCsv('a,b\n"x"y,2').records[0].fields).toEqual({
      a: "xy",
      b: "2",
    });
  });

  // A marketer who put a space after a comma still gets the quoted cell. The
  // spaces before the opening quote are dropped; spaces inside it stay.
  test("spaces before an opening quote are dropped", () => {
    const text = 'a,b\n1, "x,y"';
    const { headers, records } = parseCsv(text);

    expect(headers).toEqual(["a", "b"]);
    expect(records[0].fields).toEqual({ a: "1", b: "x,y" });
  });

  // A quote that never closes takes the rest of the file into one field. The
  // file-level note that names the opening line belongs to the import report
  // in a later step.
  test("an unterminated quote takes the rest of the file as one field", () => {
    const text = 'a,b\n"x,1\n2,3\n4,5';
    const { records } = parseCsv(text);

    expect(records).toHaveLength(1);
    expect(records[0].line).toBe(2);
    expect(records[0].fields).toEqual({ a: "x,1\n2,3\n4,5", b: "" });
  });
});

describe("rows that don't match the header", () => {
  test("a short row fills the missing cell with an empty string", () => {
    const text =
      "Date,Campaign,Country\n2022-01-01,adquantum_lumber_VZ_iOS_WW_adroas";

    expect(fieldsAt(text).Country).toBe("");
  });

  test("a long row drops the cells with no header", () => {
    const text = "Date,Campaign\n2022-01-01,x,extra";

    expect(fieldsAt(text)).toEqual({ Date: "2022-01-01", Campaign: "x" });
  });

  // The exports have no final line break; a hand-edited file often does. The
  // final newline adds no record.
  test("a trailing newline adds no record", () => {
    const text = "Date,Campaign\n2022-01-01,x\n";

    expect(parseCsv(text).records).toHaveLength(1);
  });
});

describe("header names", () => {
  // Meta Ads Manager quotes the CPM header because of its comma. The comma
  // stays in the header name.
  test("a comma inside a quoted header stays in the name", () => {
    const text =
      'Reporting starts,Campaign name,"CPM (cost per 1,000 impressions)",Link clicks\n2026-04-01,Lookalike 1% - Purchasers,7.62,939';

    expect(parseCsv(text).headers).toEqual([
      "Reporting starts",
      "Campaign name",
      "CPM (cost per 1,000 impressions)",
      "Link clicks",
    ]);
  });

  // Step 7 decides what `" Spend "` and `"SPEND"` mean. The parser passes both
  // through as written.
  test("case and spaces around a header are kept for the import to match", () => {
    const text = "Date, Spend ,SPEND\n2022-01-01,10,20";

    expect(parseCsv(text).headers).toEqual(["Date", " Spend ", "SPEND"]);
  });

  // A sheet made by pasting two exports side by side can repeat a header. Both
  // names are kept so step 7 can reject the file.
  test("duplicate header names are both kept", () => {
    const text = "Date,Spend,Spend\n2022-01-01,10,20";

    expect(parseCsv(text).headers).toEqual(["Date", "Spend", "Spend"]);
  });

  // A pasted sheet can leave a trailing empty column, which shows as a comma
  // at the end of the header and of every row. The empty name is kept.
  test("a trailing comma leaves an empty last column", () => {
    const text = "Date,Spend,\n2022-01-01,10,";
    const { headers } = parseCsv(text);

    expect(headers).toEqual(["Date", "Spend", ""]);
    expect(fieldsAt(text)[""]).toBe("");
  });
});

describe("parseCsvInfo", () => {
  test("reports the delimiter found in the header", () => {
    expect(parseCsvInfo("a;b\n1;2").delimiter).toBe(";");
    expect(parseCsvInfo("a,b\n1,2").delimiter).toBe(",");
  });

  test("reports the opening line of an unterminated quote, or null", () => {
    expect(parseCsvInfo('a,b\n"x,1\n2,3').quoteLine).toBe(2);
    expect(parseCsvInfo('a,b\n"x\ny",2').quoteLine).toBeNull();
  });
});

describe("splitCsv", () => {
  test("splits at record boundaries and repeats the header in each part", () => {
    const text = "a,b\n1,x\n2,y\n3,z\n";
    const parts = [...splitCsv(text, 8)];

    expect(parts.map((part) => part.text)).toEqual([
      "a,b\n1,x\n",
      "a,b\n2,y\n",
      "a,b\n3,z\n",
    ]);
    expect(parts.map((part) => part.lineOffset)).toEqual([0, 1, 2]);
  });

  test("a line break inside quotes stays in its record", () => {
    const text = 'a,b\n"x\ny",2\n3,4\n';
    const parts = [...splitCsv(text, 10)];
    const records = parts.flatMap((part) =>
      parseCsv(part.text).records.map((record) => ({
        line: record.line + part.lineOffset,
        fields: record.fields,
      })),
    );

    expect(parts).toHaveLength(2);
    expect(records).toEqual([
      { line: 2, fields: { a: "x\ny", b: "2" } },
      { line: 4, fields: { a: "3", b: "4" } },
    ]);
  });

  test("Infinity yields the whole text unchanged", () => {
    const text = "a,b\n1,2\n";
    expect([...splitCsv(text, Infinity)]).toEqual([{ text, lineOffset: 0 }]);
  });

  test("a quoted line break in the header keeps original record line numbers", () => {
    const text =
      'date,campaignId,spend,installs,"my\nnote"\n2026-10-21,applovin:1,10,2,a\n2026-10-22,applovin:1,10,2,b\n';
    const parts = [...splitCsv(text, 90)];
    const records = parts.flatMap((part) =>
      parseCsv(part.text).records.map((record) => ({
        line: record.line + part.lineOffset,
        fields: record.fields,
      })),
    );

    expect(parts.length).toBeGreaterThan(1);
    expect(records.map((record) => record.line)).toEqual([3, 4]);
    expect(records.map((record) => record.fields.date)).toEqual([
      "2026-10-21",
      "2026-10-22",
    ]);
  });
});
