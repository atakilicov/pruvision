import { toCsv } from '../../../shared/csv/csv.js';

interface RowLike {
  rowNumber: number;
  raw: unknown;
  errors: unknown;
}

/**
 * SCN-06: the source columns of rows that were not imported, plus the row
 * number and the error codes, so the file can be fixed and uploaded again.
 */
export function skippedRowsCsv(columns: string[], rows: RowLike[]): string {
  return toCsv([
    ['row', ...columns, 'errors'],
    ...rows.map((row) => {
      const raw = (row.raw ?? {}) as Record<string, string>;
      const errors = ((row.errors ?? []) as { field: string; code: string }[])
        .map((e) => `${e.field}: ${e.code}`)
        .join('; ');
      return [row.rowNumber, ...columns.map((c) => raw[c] ?? ''), errors];
    }),
  ]);
}
