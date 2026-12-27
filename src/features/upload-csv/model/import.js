import { parseCsvInfo, splitCsv } from "../../../shared/lib/csv.js";
import { HEADER_MAPPINGS, networkFromTracker } from "./mappings.js";
import { networkOf, parseRow } from "../../../entities/campaign/index.js";

/** Source value whose file uses Vigla's canonical headers with no prefixing. */
const CANONICAL_SOURCE = "vigla";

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

const NUMERIC_FIELD =
  /^(?:spend|installs|impressions|clicks|(?:retainedD|payersD|iapRevD|adRevD|revD)\d+)$/;

/** Columns the import uses itself; they are not DailyRow fields. */
const IMPORT_ONLY = new Set(["campaignName", "network", "currency", "endDate"]);

/** Whether a source is Vigla names or one of the mapped sources. */
function isKnownSource(source) {
  return source === CANONICAL_SOURCE || Object.hasOwn(HEADER_MAPPINGS, source);
}

/** Whether a source's files cover several networks, named in each row. */
function isTracker(source) {
  return Object.values(HEADER_MAPPINGS[source] ?? {}).includes("network");
}

/** A header's entry in the source's mapping as `{ field, read, refuse, rank }`; `#` in a
 * mapping stands for the cohort day, and `rank` is the entry's place in the mapping.
 */
function mappedColumn(key, source) {
  const mapping = HEADER_MAPPINGS[source] ?? {};
  const rankOf = (name) => Object.keys(mapping).indexOf(name);
  if (Object.hasOwn(mapping, key)) {
    const entry = mapping[key];
    const column = typeof entry === "string" ? { field: entry } : entry;
    return { ...column, rank: rankOf(key) };
  }
  const day = /\d+/.exec(key)?.[0];
  const pattern = key.replace(day, "#");
  if (day === undefined || !Object.hasOwn(mapping, pattern)) return null;
  return {
    field: mapping[pattern].replace("#", Number(day)),
    rank: rankOf(pattern),
  };
}

/** Maps a header cell to its canonical field name, or null when unknown. */
function canonicalFieldOf(key) {
  if (FIXED_HEADERS.has(key)) return FIXED_HEADERS.get(key);
  const match = COHORT_HEADER.exec(key);
  if (match) {
    const days = match[2].replace(/^0+(?=\d)/, "");
    return `${COHORT_PREFIXES[match[1]]}${days}`;
  }
  return null;
}

/** Reads canonical columns, file-level header problems and notes for ignored columns.
 * Of several mapped columns for one field, the first in the mapping is used; a
 * Vigla name comes after them.
 */
function readHeader(headers, source) {
  const columns = new Map();
  const problems = [];
  const notes = [];
  for (const header of headers) {
    const key = header.trim().toLowerCase();
    const { field, read, refuse, rank } = mappedColumn(key, source) ?? {
      field: canonicalFieldOf(key),
      rank: Infinity,
    };
    if (refuse) {
      problems.push({ line: 1, field: key, reason: refuse });
      continue;
    }
    if (!field) {
      if (header.trim() !== "") {
        notes.push(`Ignored unknown column "${header}"`);
      }
      continue;
    }
    const column = { header, read, rank };
    const other = columns.get(field);
    if (other?.rank === rank) {
      problems.push({ line: 1, field, reason: "duplicate column" });
      continue;
    }
    if (other) {
      const [used, ignored] =
        rank < other.rank ? [column, other] : [other, column];
      columns.set(field, used);
      notes.push(
        `Ignored column "${ignored.header}": "${used.header}" is used instead`,
      );
      continue;
    }
    columns.set(field, column);
  }
  const required = isTracker(source)
    ? [...REQUIRED_FIELDS, "network"]
    : REQUIRED_FIELDS;
  for (const field of required) {
    const refused = problems.some((problem) => problem.field === field);
    if (!columns.has(field) && !refused) {
      problems.push({ line: 1, field, reason: "missing required column" });
    }
  }
  return { columns, problems, notes };
}

/** Builds the canonical record for parseRow; converts decimal commas in `;` files
 * in numeric fields only and prefixes a bare campaign id with the selected network,
 * or with the row's own network in a tracker's file.
 */
function canonicalRecord(record, columns, delimiter, network) {
  const result = {};
  const rowNetwork = columns.has("network")
    ? networkFromTracker(record.fields[columns.get("network").header])
    : network;
  for (const [field, { header, read }] of columns) {
    if (IMPORT_ONLY.has(field)) continue;
    let value = record.fields[header];
    if (delimiter === ";" && NUMERIC_FIELD.test(field)) {
      const trimmed = value.trim();
      if (DECIMAL_COMMA.test(trimmed)) value = trimmed.replace(",", ".");
    }
    if (read) value = read(value);
    if (
      field === "campaignId" &&
      rowNetwork !== null &&
      value.trim() !== "" &&
      !value.includes(":")
    ) {
      value = `${rowNetwork}:${value.trim()}`;
    }
    result[field] = value;
  }
  return result;
}

/** Why a row can't be imported whatever its values are, or null: it isn't in USD
 * or it covers more than one day.
 */
function unsupportedRow(record, columns, line) {
  const cell = (field) =>
    record.fields[columns.get(field)?.header]?.trim() ?? "";

  const currency = cell("currency").toUpperCase();
  if (currency !== "" && currency !== "USD") {
    const reason = "only USD amounts can be imported";
    return { line, field: "currency", reason };
  }
  const endDate = cell("endDate");
  if (endDate !== "" && endDate !== cell("date")) {
    return { line, field: "date", reason: "the row covers more than one day" };
  }
  return null;
}

/** The key of DailyRow: date + campaignId + country (docs/domain.md). */
function rowKey(row) {
  return JSON.stringify([row.date, row.campaignId, row.country]);
}

/** Character cap for one imported part of a large file. */
const PART_LENGTH = 1_000_000;

/**
 * Runs the import part by part. Yields `{ part }` before each part is read,
 * so the caller can let the page paint and answer input between parts; the
 * return value is the same result as importCsv over the whole file (open
 * questions 1–5). A file-level problem returns
 * `{ ok: false, problems, notes }` and no dataset; otherwise the dataset has
 * the latest accepted date as `asOf`, the DailyRow fields present in the
 * header, campaigns from campaignName when present, and accepted rows. Rows
 * with problems and duplicate keys are rejected in the report; blank lines are
 * skipped and counted in notes.
 *
 * @param {string} text - the whole CSV file
 * @param {{ source?: string, maxLength?: number }} [options] - source selector value and part cap
 * @returns {Generator<{ part: number }, Object, void>} Yields part numbers; returns the import result
 */
function* importCsvParts(
  text,
  { source = CANONICAL_SOURCE, maxLength = PART_LENGTH } = {},
) {
  if (!isKnownSource(source)) {
    return {
      ok: false,
      problems: [{ line: null, field: "source", reason: "unknown network" }],
      notes: [],
    };
  }
  if (text.trim() === "") {
    return {
      ok: false,
      problems: [{ line: 1, field: null, reason: "the file is empty" }],
      notes: [],
    };
  }

  const network = source === CANONICAL_SOURCE ? null : source;
  const rows = [];
  const rejected = [];
  const campaigns = [];
  const notes = [];
  const firstLineByKey = new Map();
  const namesById = new Map();
  let columns = null;
  let delimiter = null;
  let nameHeader;
  let fields = null;
  let blankLines = 0;
  let dataRecords = 0;
  let asOf = null;
  let asOfDate = null;
  let partNumber = 0;

  for (const part of splitCsv(text, maxLength)) {
    partNumber++;
    yield { part: partNumber };

    const parsed = parseCsvInfo(part.text);
    if (parsed.quoteLine !== null) {
      notes.unshift(
        `Unterminated quote starting on line ${parsed.quoteLine + part.lineOffset}`,
      );
    }
    if (columns === null) {
      const header = readHeader(parsed.headers, source);
      notes.push(...header.notes);
      if (header.problems.length > 0) {
        return { ok: false, problems: header.problems, notes };
      }
      columns = header.columns;
      delimiter = parsed.delimiter;
      nameHeader = columns.get("campaignName")?.header;
      fields = [...columns.keys()].filter((field) => !IMPORT_ONLY.has(field));
    }

    for (const record of parsed.records) {
      const line = record.line + part.lineOffset;
      if (Object.values(record.fields).every((value) => value.trim() === "")) {
        blankLines++;
        continue;
      }
      dataRecords++;
      const unsupported = unsupportedRow(record, columns, line);
      if (unsupported) {
        rejected.push({ line, problems: [unsupported] });
        continue;
      }
      const parsedRow = parseRow(
        canonicalRecord(record, columns, delimiter, network),
        line,
      );
      if (!parsedRow.ok) {
        rejected.push({ line, problems: parsedRow.problems });
        continue;
      }
      const row = parsedRow.row;
      const key = rowKey(row);
      if (firstLineByKey.has(key)) {
        const reason = `duplicate of line ${firstLineByKey.get(key)}`;
        rejected.push({
          line,
          problems: [{ line, field: null, reason }],
        });
        continue;
      }
      firstLineByKey.set(key, line);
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
              `Campaign ${row.campaignId} has another name "${name}" on line ${line}; keeping "${existing.name}"`,
            );
          }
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
  return {
    ok: true,
    dataset: { asOf, fields, campaigns, rows },
    report: { accepted: rows.length, rejected, notes },
  };
}

/**
 * Runs the CSV parser and parseRow over one file (open questions 1–5).
 * A file-level problem returns `{ ok: false, problems, notes }` and no dataset;
 * otherwise the dataset has the latest accepted date as `asOf`, the DailyRow
 * fields present in the header, campaigns from campaignName when present, and
 * accepted rows. Rows with problems and duplicate keys are rejected in the
 * report; blank lines are skipped and counted in notes.
 *
 * @param {string} text - the whole CSV file
 * @param {{ source?: string }} [options] - source selector value
 * @returns {{ ok: true, dataset: { asOf: string | null, fields: string[], campaigns: Array<Object>, rows: Array<Object> }, report: { accepted: number, rejected: Array<Object>, notes: string[] } } | { ok: false, problems: Array<Object>, notes: string[] }}
 */
function importCsv(text, options = {}) {
  const steps = importCsvParts(text, { ...options, maxLength: Infinity });
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/**
 * Merges incoming rows into the current rows by row key (`date + campaignId +
 * country`). An incoming row updates the current row with the same key, only in
 * the columns its file has, so purchases and ad revenue can come in separate files;
 * a new key is appended. The inputs are not changed.
 *
 * @param {Array<Object>} current - Rows already in the dataset
 * @param {Array<Object>} incoming - Rows of a new upload
 * @param {Array<string>} fields - DailyRow fields the upload's file has
 * @returns {{ rows: Array<Object>, replaced: number }} Merged rows in order and count of replaced rows
 */
function mergeRows(current, incoming, fields) {
  const byKey = new Map(current.map((row) => [rowKey(row), row]));
  let replaced = 0;
  for (const row of incoming) {
    const key = rowKey(row);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, row);
      continue;
    }
    replaced++;
    const updated = { ...existing };
    for (const field of fields) updated[field] = row[field];
    const unfinished = [
      ...(existing.unfinished ?? []).filter((field) => !fields.includes(field)),
      ...(row.unfinished ?? []),
    ];
    updated.unfinished = unfinished.length > 0 ? unfinished : undefined;
    byKey.set(key, updated);
  }
  return { rows: [...byKey.values()], replaced };
}

export { importCsvParts, importCsv, mergeRows };
