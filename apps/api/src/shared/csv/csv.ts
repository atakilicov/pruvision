/** UTF-8 byte order mark: Excel opens Turkish characters correctly only with it. */
const BOM = '﻿';

/**
 * RFC 4180 CSV with CRLF line ends. Cells starting with = + - @ are prefixed
 * with an apostrophe so spreadsheets do not run them as formulas (CSV injection).
 */
export function toCsv(rows: (string | number | null)[][]): string {
  return BOM + rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

function cell(value: string | number | null): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
