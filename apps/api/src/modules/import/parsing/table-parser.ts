import { parse } from 'csv-parse/sync';
import { readSheet } from 'read-excel-file/node';
import { DomainError } from '../../../shared/errors/domain-error.js';

export type FileSource = 'CSV_FILE' | 'XLSX_FILE' | 'API_JSON';

export interface ParsedTable {
  headers: string[];
  rows: string[][];
}

/** UC-13: one import holds at most this many data rows. */
export const MAX_ROWS = 20_000;

export function sourceOf(fileName: string): FileSource {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.csv')) return 'CSV_FILE';
  if (lower.endsWith('.xlsx')) return 'XLSX_FILE';
  throw DomainError.invalid(
    'FILE_TYPE_NOT_SUPPORTED',
    'Upload a .csv or .xlsx file',
    { fileName },
  );
}

/**
 * Reads the first sheet (XLSX) or the whole file (CSV, separated by commas,
 * semicolons or tabs; UTF-8 with or without BOM). The first row is the header.
 * JSON imports are stored as `{ headers, rows }` already.
 */
export async function parseTable(
  data: Buffer,
  source: FileSource,
): Promise<ParsedTable> {
  let cells: string[][];
  try {
    if (source === 'API_JSON')
      return JSON.parse(data.toString('utf8')) as ParsedTable;
    cells =
      source === 'CSV_FILE'
        ? (parse(data, {
            bom: true,
            delimiter: [',', ';', '\t'],
            relax_column_count: true,
            skip_empty_lines: true,
          }) as string[][])
        : (await readSheet(data)).map((row) =>
            row.map((cell) => (cell === null ? '' : cellText(cell))),
          );
  } catch {
    throw DomainError.invalid(
      'FILE_UNREADABLE',
      'The file could not be read as CSV or XLSX',
    );
  }
  const nonEmpty = cells.filter((row) => row.some((c) => c.trim() !== ''));
  if (nonEmpty.length < 2) {
    throw DomainError.invalid(
      'FILE_EMPTY',
      'The file needs a header row and at least one data row',
    );
  }
  if (nonEmpty.length - 1 > MAX_ROWS) {
    throw DomainError.invalid(
      'TOO_MANY_ROWS',
      `An import can hold at most ${MAX_ROWS} rows`,
      { rows: nonEmpty.length - 1 },
    );
  }
  const [header, ...rows] = nonEmpty;
  return { headers: uniqueHeaders(header), rows };
}

function cellText(cell: unknown): string {
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  return String(cell);
}

/** Empty headers become "Column N"; repeated ones get " (2)", " (3)"… */
function uniqueHeaders(header: string[]): string[] {
  const seen = new Map<string, number>();
  return header.map((raw, i) => {
    const name = raw.trim() || `Column ${i + 1}`;
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return count === 1 ? name : `${name} (${count})`;
  });
}
