import { ApiProperty } from '@nestjs/swagger';
import type {
  DataImportJob,
  ImportRow,
} from '../../../generated/prisma/client.js';
import { IMPORT_FIELDS } from '../domain/import-fields.js';
import type { ImportView } from '../imports.service.js';

export class ImportFieldResponse {
  key: string;
  required: boolean;
}

export class ImportJobResponse {
  id: string;
  entityType: 'USERS' | 'COURSES' | 'ROOMS' | 'ENROLLMENTS';
  source: 'CSV_FILE' | 'XLSX_FILE' | 'API_JSON';
  status:
    | 'UPLOADED'
    | 'MAPPING_PROPOSED'
    | 'VALIDATING'
    | 'VALIDATED'
    | 'COMMITTING'
    | 'COMMITTED'
    | 'FAILED'
    | 'CANCELLED';
  fileName: string | null;
  detectedColumns: string[];
  /** Source column → PRUVISION field or null. */
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string', nullable: true },
    nullable: true,
  })
  mapping: Record<string, string | null> | null;
  /** Fields of this entity type, for the mapping screen (W05). */
  fields: ImportFieldResponse[];
  totalRows: number;
  validRows: number;
  invalidRows: number;
  committedRows: number;
  /** Invalid at validation or skipped at commit. */
  skippedRows: number;
  /** Error code when FAILED. */
  error: string | null;
  createdAt: Date;
  committedAt: Date | null;
  /** First rows while the mapping is being confirmed. */
  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: { type: 'string' } },
    required: false,
  })
  sample?: Record<string, string>[];

  static from(view: ImportView | DataImportJob): ImportJobResponse {
    const { job, sample } =
      'job' in view ? view : { job: view, sample: undefined };
    return {
      id: job.id,
      entityType: job.entityType,
      source: job.source,
      status: job.status,
      fileName: job.fileName,
      detectedColumns: job.detectedColumns,
      mapping: job.mapping as Record<string, string | null> | null,
      fields: IMPORT_FIELDS[job.entityType].map(({ key, required }) => ({
        key,
        required,
      })),
      totalRows: job.totalRows,
      validRows: job.validRows,
      invalidRows: job.invalidRows,
      committedRows: job.committedRows,
      skippedRows: job.skippedRows,
      error: job.error,
      createdAt: job.createdAt,
      committedAt: job.committedAt,
      ...(sample && { sample }),
    };
  }
}

export class ImportRowErrorResponse {
  /** PRUVISION field, or * for the whole row. */
  field: string;
  /** e.g. REQUIRED, INVALID_EMAIL, TERM_NOT_FOUND, DUPLICATE_IN_FILE */
  code: string;
}

export class ImportRowResponse {
  /** Line in the source file (the header is line 1). */
  rowNumber: number;
  status: 'VALID' | 'INVALID' | 'COMMITTED' | 'SKIPPED';
  /** The source cells by column. */
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  raw: Record<string, string>;
  errors: ImportRowErrorResponse[];

  static from(row: ImportRow): ImportRowResponse {
    return {
      rowNumber: row.rowNumber,
      status: row.status,
      raw: row.raw as Record<string, string>,
      errors: (row.errors ?? []) as unknown as ImportRowErrorResponse[],
    };
  }
}

export class ImportRowPageResponse {
  items: ImportRowResponse[];
  nextCursor: string | null;
}
