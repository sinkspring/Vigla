/** Name of a cohort field, for any window in days, e.g. `iapRevD7` (ADR-041). */
type CohortField =
  `${"retainedD" | "payersD" | "iapRevD" | "adRevD" | "revD"}${number}`;

/**
 * One daily row: date × campaign × country (ADR-001). See docs/domain.md, "Data dictionary".
 * Missing data is null (ADR-006).
 */
type DailyRow = {
  /** Install day, `"YYYY-MM-DD"` (ADR-014) */
  date: string;
  /** `network:networkCampaignId` (ADR-004) */
  campaignId: string;
  /** ISO alpha-2, or null when the source has no country split */
  country: string | null;
  /** USD */
  spend: number;
  installs: number;
  impressions: number | null;
  clicks: number | null;
  [field: CohortField]: number | null;
  /** Cohort fields that weren't final when their file was exported, e.g. `["iapRevD7"]` */
  unfinished?: CohortField[];
};

/** Canonical date strings only; other Temporal input forms are rejected (ADR-014). */
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Numbers are read strictly: optional minus, digits, and an optional decimal part. */
const NUMBER_PATTERN = /^-?\d+(?:\.\d+)?$/;

const COUNTRY_PATTERN = /^[A-Za-z]{2}$/;

/** Common codes that differ from ISO 3166-1; VAT and store fees are looked up by the ISO code. */
const COUNTRY_ALIASES: ReadonlyMap<string, string> = new Map([
  ["UK", "GB"],
  ["EL", "GR"],
]);

const COHORT_FIELD = /^(retainedD|payersD|iapRevD|adRevD|revD)\d+$/;

/** The fixed fields of DailyRow, in output order (docs/domain.md, section 2). */
const FIXED_FIELDS: { field: string; kind: Kind; required: boolean }[] = [
  { field: "date", kind: "date", required: true },
  { field: "campaignId", kind: "campaignId", required: true },
  { field: "country", kind: "country", required: false },
  { field: "spend", kind: "number", required: true },
  { field: "installs", kind: "integer", required: true },
  { field: "impressions", kind: "integer", required: false },
  { field: "clicks", kind: "integer", required: false },
];

/** Cohort fields every row carries, set to null when the record lacks them. */
const COHORT_FIELDS = [
  "retainedD1",
  "retainedD7",
  "payersD1",
  "payersD7",
  "payersD14",
  "payersD30",
  "iapRevD0",
  "iapRevD1",
  "iapRevD3",
  "iapRevD7",
  "iapRevD14",
  "iapRevD30",
  "adRevD0",
  "adRevD1",
  "adRevD3",
  "adRevD7",
  "adRevD14",
  "adRevD30",
  "revD0",
  "revD1",
  "revD3",
  "revD7",
  "revD14",
  "revD30",
];

/** Whether `text` is a canonical `"YYYY-MM-DD"` string naming a real date. */
function isValidDate(text: string) {
  if (!DATE_PATTERN.test(text)) return false;
  try {
    Temporal.PlainDate.from(text);
    return true;
  } catch {
    return false;
  }
}

/** Reads one trimmed non-empty number cell, returning a value or a rejection reason. */
function parseNumber(text: string, whole: boolean): Parsed {
  if (!NUMBER_PATTERN.test(text)) return { reason: "not a number" };
  let value = Number(text);
  if (!Number.isFinite(value)) return { reason: "not a number" };
  if (value < 0) return { reason: "negative" };
  if (whole && !Number.isInteger(value)) {
    return { reason: "not a whole number" };
  }
  if (Object.is(value, -0)) value = 0;
  return { value };
}

/** How a cell is read and checked. */
type Kind = "date" | "campaignId" | "country" | "integer" | "number";
/** The value of one cell, or the reason it was rejected. */
type Parsed = { value: string | number | null } | { reason: string };

/** Reads one trimmed cell according to its field kind (docs/domain.md, section 2). */
function parseField(
  field: string,
  text: string,
  kind: Kind,
  required: boolean,
): Parsed {
  if (text === "") {
    if (required) return { reason: `${field} is required` };
    return { value: null };
  }

  switch (kind) {
    case "date":
      return isValidDate(text)
        ? { value: text }
        : { reason: "not a valid date" };
    case "campaignId":
      return /^[^\s:]+:\S+$/.test(text)
        ? { value: text }
        : { reason: "expected network:id" };
    case "country": {
      if (!COUNTRY_PATTERN.test(text)) {
        return { reason: "not an ISO alpha-2 code" };
      }
      const code = text.toUpperCase();
      return { value: COUNTRY_ALIASES.get(code) ?? code };
    }
    case "integer":
      return parseNumber(text, true);
    case "number":
      return parseNumber(text, false);
  }
}

/** One rejected cell: the line of the file, the field and the reason. */
type Problem = { line: number; field: string; reason: string };
/** Result of {@link parseRow}: a complete row, or every problem found in it. */
type RowResult =
  { ok: true; row: DailyRow } | { ok: false; problems: Problem[] };

/**
 * Turns one record of strings into a typed DailyRow, or into a list of every
 * problem found. Cells are trimmed; an empty or absent optional field
 * becomes null (ADR-006). Unknown columns are ignored. Cohort fields are read
 * by their `retainedD{n}`, `payersD{n}`, `iapRevD{n}`, `adRevD{n}` and `revD{n}`
 * names (docs/domain.md, section 2).
 *
 * @param record - One CSV record keyed by field name
 * @param lineNumber - Line the record starts on
 * @returns The row if `ok` is true, otherwise the problems
 */
function parseRow(
  record: Record<string, string>,
  lineNumber: number,
): RowResult {
  const problems: Problem[] = [];
  const row: Record<string, unknown> = {};

  const read = (
    field: string,
    value: string | undefined,
    kind: Kind,
    required: boolean,
  ) => {
    const parsed = parseField(
      field,
      String(value ?? "").trim(),
      kind,
      required,
    );
    if ("reason" in parsed) {
      problems.push({ line: lineNumber, field, reason: parsed.reason });
    } else {
      row[field] = parsed.value;
    }
  };

  for (const { field, kind, required } of FIXED_FIELDS) {
    read(field, record[field], kind, required);
  }

  const cohortFields = new Set(COHORT_FIELDS);
  for (const field of Object.keys(record)) {
    if (COHORT_FIELD.test(field)) cohortFields.add(field);
  }
  for (const field of cohortFields) {
    const whole = field.startsWith("retainedD") || field.startsWith("payersD");
    read(field, record[field], whole ? "integer" : "number", false);
  }

  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, row: row as DailyRow };
}

export { type DailyRow, type RowResult, parseRow };
