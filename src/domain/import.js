import { Temporal } from "@js-temporal/polyfill";
import { parseCsvInfo } from "../data/csv.js";
import { parseRow } from "./row.js";
import { networkOf } from "./metrics.js";

/** Columns a file must have to produce a dataset (docs/domain.md, section 2). */
const REQUIRED_FIELDS = ["date", "campaignId", "spend", "installs"];

/** Lowercase header names that map to a fixed field of DailyRow or to campaignName. */
const FIXED_HEADERS = new Map([
  ["date", "date"],
  ["campaignid", "campaignId"],
  ["country", "country"],
  ["spend", "spend"],
  ["installs", "installs"],
  ["impressions", "impressions"],
  ["clicks", "clicks"],
  ["campaignname", "campaignName"],
]);

const COHORT_HEADER = /^(retainedd|payersd|iaprevd|adrevd|revd)(\d+)$/;

const COHORT_PREFIXES = {
  retainedd: "retainedD",
  payersd: "payersD",
  iaprevd: "iapRevD",
  adrevd: "adRevD",
  revd: "revD",
};

const DECIMAL_COMMA = /^-?\d+,\d{1,2}$/;

/** Maps a header cell to its canonical field name, or null when unknown. */
function canonicalFieldOf(header) {
  const key = header.trim().toLowerCase();
  if (FIXED_HEADERS.has(key)) return FIXED_HEADERS.get(key);
  const match = COHORT_HEADER.exec(key);
  if (match) {
    const days = match[2].replace(/^0+(?=\d)/, "");
    return `${COHORT_PREFIXES[match[1]]}${days}`;
  }
  return null;
}

/** Reads canonical columns, file-level header problems and notes for unknown columns. */
function readHeader(headers) {
  const columns = new Map();
  const problems = [];
  const notes = [];
  for (const header of headers) {
    const field = canonicalFieldOf(header);
    if (!field) {
      if (header.trim() !== "") {
        notes.push(`Ignored unknown column "${header}"`);
      }
      continue;
    }
    if (columns.has(field)) {
      problems.push({ line: 1, field, reason: "duplicate column" });
      continue;
    }
    columns.set(field, header);
  }
  for (const field of REQUIRED_FIELDS) {
    if (!columns.has(field)) {
      problems.push({ line: 1, field, reason: "missing required column" });
    }
  }
  return { columns, problems, notes };
}

/** Builds the canonical record for parseRow; converts decimal commas in `;` files. */
function canonicalRecord(record, columns, delimiter) {
  const result = {};
  for (const [field, header] of columns) {
    if (field === "campaignName") continue;
    let value = record.fields[header];
    if (delimiter === ";") {
      const trimmed = value.trim();
      if (DECIMAL_COMMA.test(trimmed)) value = trimmed.replace(",", ".");
    }
    result[field] = value;
  }
  return result;
}

/** The key of DailyRow: date + campaignId + country (docs/domain.md). */
function rowKey(row) {
  return JSON.stringify([row.date, row.campaignId, row.country]);
}

/**
 * Runs the CSV parser and parseRow over one file (ADR-026, open questions 1–5).
 * A file-level problem returns `{ ok: false, problems, notes }` and no dataset;
 * otherwise the dataset has the latest accepted date as `asOf`, the DailyRow
 * fields present in the header, campaigns from campaignName when present, and
 * accepted rows. Rows with problems and duplicate keys are rejected in the
 * report; blank lines are skipped and counted in notes.
 *
 * @param {string} text - the whole CSV file
 * @returns {{ ok: true, dataset: { asOf: string | null, fields: string[], campaigns: Array<Object>, rows: Array<Object> }, report: { accepted: number, rejected: Array<Object>, notes: string[] } } | { ok: false, problems: Array<Object>, notes: string[] }}
 */
export function importCsv(text) {
  if (text.trim() === "") {
    return {
      ok: false,
      problems: [{ line: 1, field: null, reason: "the file is empty" }],
      notes: [],
    };
  }
  const { headers, records, delimiter, quoteLine } = parseCsvInfo(text);
  const { columns, problems, notes } = readHeader(headers);
  if (quoteLine !== null) {
    notes.unshift(`Unterminated quote starting on line ${quoteLine}`);
  }
  if (problems.length > 0) return { ok: false, problems, notes };

  const rows = [];
  const rejected = [];
  const campaigns = [];
  const firstLineByKey = new Map();
  const namesById = new Map();
  const nameHeader = columns.get("campaignName");
  let blankLines = 0;
  let dataRecords = 0;
  let asOf = null;
  let asOfDate = null;

  for (const record of records) {
    if (Object.values(record.fields).every((value) => value.trim() === "")) {
      blankLines++;
      continue;
    }
    dataRecords++;
    const parsed = parseRow(
      canonicalRecord(record, columns, delimiter),
      record.line,
    );
    if (!parsed.ok) {
      rejected.push({ line: record.line, problems: parsed.problems });
      continue;
    }
    const row = parsed.row;
    const key = rowKey(row);
    if (firstLineByKey.has(key)) {
      const reason = `duplicate of line ${firstLineByKey.get(key)}`;
      rejected.push({
        line: record.line,
        problems: [{ line: record.line, field: null, reason }],
      });
      continue;
    }
    firstLineByKey.set(key, record.line);
    rows.push(row);
    const date = Temporal.PlainDate.from(row.date);
    if (asOfDate === null || Temporal.PlainDate.compare(date, asOfDate) > 0) {
      asOf = row.date;
      asOfDate = date;
    }
    if (nameHeader !== undefined) {
      const name = record.fields[nameHeader].trim();
      if (name !== "") {
        const existing = namesById.get(row.campaignId);
        if (!existing) {
          namesById.set(row.campaignId, { name });
          campaigns.push({
            id: row.campaignId,
            name,
            network: networkOf(row.campaignId),
          });
        } else if (existing.name !== name) {
          notes.push(
            `Campaign ${row.campaignId} has another name "${name}" on line ${record.line}; keeping "${existing.name}"`,
          );
        }
      }
    }
  }
  if (blankLines > 0) {
    notes.push(
      `${blankLines} blank ${blankLines === 1 ? "line" : "lines"} skipped`,
    );
  }
  if (dataRecords === 0) notes.push("no data rows");
  const fields = [...columns.keys()].filter(
    (field) => field !== "campaignName",
  );
  return {
    ok: true,
    dataset: { asOf, fields, campaigns, rows },
    report: { accepted: rows.length, rejected, notes },
  };
}

/**
 * Merges incoming rows into the current rows by row key (`date + campaignId +
 * country`). An incoming row replaces the current row with the same key; a new
 * key is appended. The inputs are not changed.
 *
 * @param {Array<Object>} current - Rows already in the dataset
 * @param {Array<Object>} incoming - Rows of a new upload
 * @returns {{ rows: Array<Object>, replaced: number }} Merged rows in order and count of replaced rows
 */
export function mergeRows(current, incoming) {
  const byKey = new Map(current.map((row) => [rowKey(row), row]));
  let replaced = 0;
  for (const row of incoming) {
    const key = rowKey(row);
    if (byKey.has(key)) replaced++;
    byKey.set(key, row);
  }
  return { rows: [...byKey.values()], replaced };
}
