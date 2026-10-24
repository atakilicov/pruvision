import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import type {
  DataImportJob,
  ImportRow,
  ImportRowStatus,
} from '../../generated/prisma/client.js';
import { DomainError } from '../../shared/errors/domain-error.js';
import { Outbox } from '../../shared/outbox/outbox.js';
import {
  type CursorPage,
  toCursorPage,
} from '../../shared/pagination/cursor-page.js';
import { FileStorage } from '../../shared/storage/file-storage.js';
import type { AuditActor } from '../audit/index.js';
import {
  checkMapping,
  type ColumnMapping,
  IMPORT_FIELDS,
  type ImportEntityType,
  proposeMapping,
} from './domain/import-fields.js';
import { skippedRowsCsv } from './domain/skipped-rows.js';
import {
  IMPORT_COMMIT_REQUESTED,
  IMPORT_VALIDATION_REQUESTED,
  type ImportJobEvent,
} from './events.js';
import { ImportsRepository } from './imports.repository.js';
import {
  type FileSource,
  type ParsedTable,
  parseTable,
  sourceOf,
} from './parsing/table-parser.js';

/** Who runs the import: an admin in the panel or an integration key (UC-13, NFR-E1). */
export interface ImportAuthor {
  institutionId: string;
  actor: Extract<AuditActor, { type: 'USER' } | { type: 'INTEGRATION' }>;
}

export interface ImportView {
  job: DataImportJob;
  /** First rows as column → value, while the mapping is being confirmed (W05). */
  sample?: Record<string, string>[];
}

/** JSON imports accept this many rows per request. */
export const MAX_JSON_ROWS = 5000;
const SAMPLE_ROWS = 5;

/** UC-13 / SCN-06: upload, map, validate, review and commit institutional data. */
@Injectable()
export class ImportsService {
  constructor(
    private readonly imports: ImportsRepository,
    private readonly storage: FileStorage,
    private readonly outbox: Outbox,
  ) {}

  /** Steps 1–3: reads the file, stores it and proposes a column mapping. */
  async upload(
    by: ImportAuthor,
    entityType: ImportEntityType,
    file: { originalname: string; buffer: Buffer },
  ): Promise<ImportView> {
    const source = sourceOf(file.originalname);
    const table = await parseTable(file.buffer, source);
    const job = await this.imports.create({
      ...author(by),
      entityType,
      source,
      status: 'MAPPING_PROPOSED',
      fileName: file.originalname.slice(0, 255),
      detectedColumns: table.headers,
      mapping: proposeMapping(entityType, table.headers),
      totalRows: table.rows.length,
      autoCommit: false,
    });
    const stored = await this.store(job, file.buffer, source);
    return { job: stored, sample: sample(table) };
  }

  /** Integration path: rows already use PRUVISION field names, so the mapping is implicit. */
  @Transactional()
  async submitRows(
    by: ImportAuthor,
    entityType: ImportEntityType,
    records: Record<string, unknown>[],
    autoCommit: boolean,
  ): Promise<DataImportJob> {
    if (records.length === 0 || records.length > MAX_JSON_ROWS) {
      throw DomainError.invalid(
        'ROW_COUNT_INVALID',
        `Send between 1 and ${MAX_JSON_ROWS} rows`,
        { rows: records.length },
      );
    }
    const fields = IMPORT_FIELDS[entityType].map((f) => f.key);
    const unknown = [...new Set(records.flatMap((r) => Object.keys(r)))].filter(
      (k) => !fields.includes(k),
    );
    if (unknown.length > 0) {
      throw DomainError.invalid('UNKNOWN_FIELD', 'Unknown fields in rows', {
        fields: unknown,
        allowed: fields,
      });
    }
    const table: ParsedTable = {
      headers: fields,
      rows: records.map((r) =>
        fields.map((f) =>
          r[f] === undefined || r[f] === null
            ? ''
            : Array.isArray(r[f])
              ? (r[f] as unknown[]).join(';')
              : String(r[f]),
        ),
      ),
    };
    const mapping = Object.fromEntries(fields.map((f) => [f, f]));
    const violations = checkMapping(entityType, fields, mapping);
    if (violations.length > 0) throw mappingInvalid(violations);
    const job = await this.imports.create({
      ...author(by),
      entityType,
      source: 'API_JSON',
      status: 'VALIDATING',
      fileName: null,
      detectedColumns: fields,
      mapping,
      totalRows: table.rows.length,
      autoCommit,
    });
    const stored = await this.store(
      job,
      Buffer.from(JSON.stringify(table)),
      'API_JSON',
    );
    await this.publish(IMPORT_VALIDATION_REQUESTED, stored);
    return stored;
  }

  async get(by: ImportAuthor, id: string): Promise<ImportView> {
    const job = await this.require(by, id);
    if (job.status !== 'MAPPING_PROPOSED' || !job.storageKey) return { job };
    const table = await parseTable(
      await this.storage.get(job.storageKey),
      job.source,
    );
    return { job, sample: sample(table) };
  }

  list(by: ImportAuthor): Promise<DataImportJob[]> {
    return this.imports.list(by.institutionId);
  }

  /** Step 4: confirms or corrects the mapping and starts validation (again). */
  @Transactional()
  async setMapping(
    by: ImportAuthor,
    id: string,
    mapping: ColumnMapping,
  ): Promise<DataImportJob> {
    const job = await this.require(by, id);
    if (job.source === 'API_JSON') throw wrongState(job);
    const violations = checkMapping(
      job.entityType,
      job.detectedColumns,
      mapping,
    );
    if (violations.length > 0) throw mappingInvalid(violations);
    const complete = Object.fromEntries(
      job.detectedColumns.map((c) => [c, mapping[c] ?? null]),
    );
    if (
      !(await this.imports.transition(
        job.id,
        ['MAPPING_PROPOSED', 'VALIDATED'],
        'VALIDATING',
        { mapping: complete, validRows: 0, invalidRows: 0 },
      ))
    ) {
      throw wrongState(job);
    }
    await this.imports.deleteRows(job.id);
    const updated = (await this.imports.findById(by.institutionId, id))!;
    await this.publish(IMPORT_VALIDATION_REQUESTED, updated);
    return updated;
  }

  async rows(
    by: ImportAuthor,
    id: string,
    filter: { status?: ImportRowStatus; limit: number; cursor?: string },
  ): Promise<CursorPage<ImportRow>> {
    const job = await this.require(by, id);
    const rows = await this.imports.rowsPage(job.id, {
      statuses: filter.status && [filter.status],
      limit: filter.limit,
      cursor: filter.cursor ? Number(filter.cursor) : undefined,
    });
    const page = toCursorPage(rows, filter.limit);
    return {
      items: page.items,
      nextCursor:
        page.nextCursor && String(page.items[page.items.length - 1].rowNumber),
    };
  }

  /** Step 5. 4a: nothing valid to commit. */
  @Transactional()
  async commit(by: ImportAuthor, id: string): Promise<DataImportJob> {
    const job = await this.require(by, id);
    if (job.status === 'VALIDATED' && job.validRows === 0) {
      throw DomainError.conflict(
        'NOTHING_TO_COMMIT',
        'The import has no valid rows; correct the file and upload it again',
      );
    }
    if (!(await this.imports.transition(job.id, ['VALIDATED'], 'COMMITTING'))) {
      throw wrongState(job);
    }
    const updated = (await this.imports.findById(by.institutionId, id))!;
    await this.publish(IMPORT_COMMIT_REQUESTED, updated);
    return updated;
  }

  async cancel(by: ImportAuthor, id: string): Promise<DataImportJob> {
    const job = await this.require(by, id);
    if (
      !(await this.imports.transition(
        job.id,
        ['UPLOADED', 'MAPPING_PROPOSED', 'VALIDATING', 'VALIDATED'],
        'CANCELLED',
      ))
    ) {
      throw wrongState(job);
    }
    if (job.storageKey) await this.storage.remove(job.storageKey);
    return (await this.imports.findById(by.institutionId, id))!;
  }

  /** SCN-06: invalid and skipped rows with their errors, for correction in the SIS. */
  async skippedRowsCsv(by: ImportAuthor, id: string): Promise<string> {
    const job = await this.require(by, id);
    const rows: ImportRow[] = [];
    let cursor: number | undefined;
    for (;;) {
      const page = await this.imports.rowsPage(job.id, {
        statuses: ['INVALID', 'SKIPPED'],
        limit: 1000,
        cursor,
      });
      rows.push(...page.slice(0, 1000));
      if (page.length <= 1000) break;
      cursor = page[999].rowNumber;
    }
    return skippedRowsCsv(job.detectedColumns, rows);
  }

  private async store(
    job: DataImportJob,
    data: Buffer,
    source: FileSource,
  ): Promise<DataImportJob> {
    const extension = { CSV_FILE: 'csv', XLSX_FILE: 'xlsx', API_JSON: 'json' }[
      source
    ];
    const storageKey = `imports/${job.institutionId}/${job.id}.${extension}`;
    await this.storage.put(storageKey, data);
    return this.imports.update(job.id, { storageKey });
  }

  private publish(type: string, job: DataImportJob): Promise<void> {
    return this.outbox.publish<ImportJobEvent>(
      type,
      { jobId: job.id },
      job.institutionId,
    );
  }

  private async require(by: ImportAuthor, id: string): Promise<DataImportJob> {
    const job = await this.imports.findById(by.institutionId, id);
    if (!job) {
      throw DomainError.notFound('IMPORT_NOT_FOUND', 'Import not found', {
        id,
      });
    }
    return job;
  }
}

function author(by: ImportAuthor) {
  return {
    institutionId: by.institutionId,
    createdByUserId: by.actor.type === 'USER' ? by.actor.userId : null,
    integrationKeyId: by.actor.type === 'INTEGRATION' ? by.actor.keyId : null,
  };
}

function sample(table: ParsedTable): Record<string, string>[] {
  return table.rows
    .slice(0, SAMPLE_ROWS)
    .map((cells) =>
      Object.fromEntries(table.headers.map((h, i) => [h, cells[i] ?? ''])),
    );
}

function mappingInvalid(violations: unknown[]): DomainError {
  return DomainError.invalid(
    'MAPPING_INVALID',
    'The column mapping is not complete',
    {
      violations,
    },
  );
}

function wrongState(job: DataImportJob): DomainError {
  return DomainError.conflict(
    'IMPORT_STATE_CONFLICT',
    `The import is ${job.status} and cannot do this now`,
    { status: job.status },
  );
}
