import type { ReportExport } from '../../../../generated/prisma/client.js';

export class ExportResponse {
  id: string;
  scope: 'COURSE' | 'INSTITUTION';
  format: 'CSV' | 'PDF';
  /** As requested, plus the language of the file. */
  filters: Record<string, string>;
  status: 'PENDING' | 'RUNNING' | 'READY' | 'FAILED' | 'EXPIRED';
  /** Error code when FAILED. */
  error: string | null;
  createdAt: Date;
  completedAt: Date | null;
  /** After this the file is deleted. */
  expiresAt: Date | null;

  static from(row: ReportExport): ExportResponse {
    return {
      id: row.id,
      scope: row.scope,
      format: row.format,
      filters: row.filters as Record<string, string>,
      status: row.status,
      error: row.error,
      createdAt: row.createdAt,
      completedAt: row.completedAt,
      expiresAt: row.expiresAt,
    };
  }
}
