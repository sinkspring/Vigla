/**
 * Reads the delimiter from the header line: `;` when it has more semicolons
 * than commas, `,` otherwise. Delimiters inside quoted segments are ignored.
 * A quote opens a segment only at the start of a field, after any spaces, the
 * same rule parseCsv uses.
 *
 * @param {string} text
 * @returns {string} `,` or `;`
 */
function delimiterOf(text) {
  let semicolons = 0;
  let commas = 0;
  let state = "start";

  for (const char of text) {
    if (char === "\n" && state !== "quoted") break;

    switch (state) {
      case "start":
        if (char === '"') state = "quoted";
        else if (char === ";") semicolons++;
        else if (char === ",") commas++;
        else if (char !== " ") state = "unquoted";
        break;
      case "unquoted":
        if (char === ";") {
          semicolons++;
          state = "start";
        } else if (char === ",") {
          commas++;
          state = "start";
        }
        break;
      case "quoted":
        if (char === '"') state = "afterQuote";
        break;
      case "afterQuote":
        if (char === '"') state = "quoted";
        else if (char === ";") {
          semicolons++;
          state = "start";
        } else if (char === ",") {
          commas++;
          state = "start";
        } else {
          state = "unquoted";
        }
        break;
    }
  }

  return semicolons > commas ? ";" : ",";
}

/**
 * Turns one parsed record into an object keyed by the header names. A missing
 * trailing cell is an empty string; a cell with no header is dropped.
 *
 * @param {string[]} headers
 * @param {string[]} cells
 * @returns {Object<string, string>}
 */
function fieldsOf(headers, cells) {
  return Object.fromEntries(
    headers.map((header, index) => [header, cells[index] ?? ""]),
  );
}

/**
 * Splits CSV text into a header, records, the delimiter found in the header and
 * the opening line of an unterminated quote (ADR-025).
 *
 * A four-state machine reads the file one character at a time: at the start of
 * a field, inside an unquoted field, inside a quoted field, and just after a
 * quote inside a quoted field. It strips a byte-order mark, reads `\r\n` as
 * one line break, collapses `""` to one quote, keeps line breaks inside quotes
 * and reports the line each record starts on. Spaces before an opening quote
 * are dropped; a quote inside an unquoted field is text. An unterminated quote
 * takes the rest of the file. The delimiter is read from the header: `;` when
 * the header has more semicolons than commas, `,` otherwise.
 *
 * @param {string} text - the whole file
 * @returns {{ headers: string[], records: { line: number, fields: Object<string, string> }[], delimiter: string, quoteLine: number | null }}
 */
export function parseCsvInfo(text) {
  const source = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const delimiter = delimiterOf(source);

  const rows = [];
  let fields = [];
  let field = "";
  let state = "start";
  let line = 1;
  let recordLine = 1;
  let openedLine = null;

  const endField = () => {
    fields.push(field);
    field = "";
    state = "start";
  };

  const endRecord = () => {
    fields.push(field);
    rows.push({ line: recordLine, fields });
    fields = [];
    field = "";
    state = "start";
  };

  for (const char of source) {
    if (char === "\n") {
      if (state === "quoted") {
        field += "\n";
        line++;
      } else {
        endRecord();
        line++;
        recordLine = line;
      }
      continue;
    }

    switch (state) {
      case "start":
        if (char === '"') {
          field = "";
          state = "quoted";
          openedLine = line;
        } else if (char === delimiter) {
          endField();
        } else if (char === " ") {
          field += char;
        } else {
          field += char;
          state = "unquoted";
        }
        break;
      case "unquoted":
        if (char === delimiter) endField();
        else field += char;
        break;
      case "quoted":
        if (char === '"') state = "afterQuote";
        else field += char;
        break;
      case "afterQuote":
        if (char === '"') {
          field += '"';
          state = "quoted";
        } else if (char === delimiter) {
          endField();
        } else {
          field += char;
          state = "unquoted";
        }
        break;
    }
  }

  if (
    state === "quoted" ||
    state === "afterQuote" ||
    field !== "" ||
    fields.length > 0
  ) {
    fields.push(field);
    rows.push({ line: recordLine, fields });
  }

  const header = rows[0]?.fields ?? [];
  const records = rows.slice(1);

  return {
    headers: header,
    records: records.map((record) => ({
      line: record.line,
      fields: fieldsOf(header, record.fields),
    })),
    delimiter,
    quoteLine: state === "quoted" ? openedLine : null,
  };
}

/**
 * Splits CSV text into a header and records, per ADR-025.
 *
 * @param {string} text - the whole file
 * @returns {{ headers: string[], records: { line: number, fields: Object<string, string> }[] }}
 */
export function parseCsv(text) {
  const { headers, records } = parseCsvInfo(text);
  return { headers, records };
}
