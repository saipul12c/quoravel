/**
 * @quoravel/csv
 *
 * CSV parsing and serialization with quote handling, custom delimiters
 * and CRLF/LF normalization.
 */

export interface CsvOptions {
  /** Field separator. Default `,`. */
  delimiter?: string;
}

export type CsvRow = string[];
export type CsvRecord = Record<string, string>;

function getDelimiter(options: CsvOptions): string {
  const delimiter = getDelimiter(options);
  if (delimiter.length !== 1 || delimiter === '\\r' || delimiter === '\\n' || delimiter === '"') {
    throw new Error('Delimiter CSV harus tepat satu karakter selain quote atau newline.');
  }
  return delimiter;
}

/** Parses raw CSV text into rows, honoring quoted fields and escaped quotes. */
export function parseCsv(input: string, options: CsvOptions = {}): CsvRow[] {
  const delimiter = options.delimiter ?? ',';
  const rows: CsvRow[] = [];
  let row: CsvRow = [];
  let field = '';
  let quoted = false;
  // Skip a UTF-8 BOM when present so the first header key stays clean.
  let index = input.charCodeAt(0) === 0xfeff ? 1 : 0;

  const pushField = (): void => {
    row.push(field);
    field = '';
  };
  const pushRow = (): void => {
    pushField();
    rows.push(row);
    row = [];
  };

  while (index < input.length) {
    const char = input[index] ?? '';
    if (quoted) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      pushField();
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[index + 1] === '\n') index += 1;
      pushRow();
    } else {
      field += char;
    }
    index += 1;
  }
  if (field !== '' || row.length > 0) pushRow();
  return rows;
}

/** Parses CSV with a header row into keyed records. */
export function parseCsvRecords(input: string, options: CsvOptions = {}): CsvRecord[] {
  const rows = parseCsv(input, options);
  const header = rows[0];
  if (!header) return [];
  const records: CsvRecord[] = [];
  for (const row of rows.slice(1)) {
    const record: CsvRecord = {};
    header.forEach((key, index) => {
      record[key] = row[index] ?? '';
    });
    records.push(record);
  }
  return records;
}

/** Serializes rows to CSV, quoting fields that contain separators or newlines. */
export function stringifyCsv(rows: ReadonlyArray<ReadonlyArray<unknown>>, options: CsvOptions = {}): string {
  const delimiter = options.delimiter ?? ',';
  return rows.map((row) => row.map((value) => escapeField(value, delimiter)).join(delimiter)).join('\n');
}

/** Serializes keyed records using the given columns (defaults to first record keys). */
export function stringifyCsvRecords(records: ReadonlyArray<CsvRecord>, columns?: string[], options: CsvOptions = {}): string {
  const first = records[0];
  const header = columns ?? (first ? Object.keys(first) : []);
  const rows = records.map((record) => header.map((column) => record[column] ?? ''));
  return stringifyCsv([header, ...rows], options);
}

function escapeField(value: unknown, delimiter: string): string {
  const text = value === null || value === undefined ? '' : String(value);
  const needsQuotes =
    text.includes('"') || text.includes('\n') || text.includes('\r') || text.includes(delimiter);
  return needsQuotes ? `"${text.replace(/"/g, '""')}"` : text;
}
