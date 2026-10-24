import { Transactional } from '@nestjs-cls/transactional';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type {
  DataImportJob,
  ImportRow,
  Prisma,
} from '../../generated/prisma/client.js';
import { DomainError } from '../../shared/errors/domain-error.js';
import { Outbox } from '../../shared/outbox/outbox.js';
import { FileStorage } from '../../shared/storage/file-storage.js';
import { Clock } from '../../shared/time/clock.js';
import { type AuditActor, AuditLog } from '../audit/index.js';
import { MemberImport } from '../identity/index.js';
import { CatalogImport } from '../scheduling/index.js';
import { type ColumnMapping, mapRow } from './domain/import-fields.js';
import {
  duplicateKey,
  parseRow,
  type ParsedRow,
  type RowError,
} from './domain/row-rules.js';
import {
  IMPORT_COMMIT_REQUESTED,
  IMPORT_VALIDATION_REQUESTED,
  type ImportJobEvent,
} from './events.js';
import { ImportsRepository } from './imports.repository.js';
import { parseTable } from './parsing/table-parser.js';
import { type CommitPayload, RowResolver } from './validation/row-resolver.js';

type Outcome = 'CREATED' | 'UPDATED' | 'UNCHANGED';

/**
 * Background steps of an import (api-design §7.6): validation (UC-13 step 4)
 * and commit (step 5). Both are idempotent outbox handlers: a job is processed
 * only in the expected state, and committed rows are not written again.
 */
@Injectable()
export class ImportWorker implements OnModuleInit {
  private readonly logger = new Logger(ImportWorker.name);

  constructor(
    private readonly imports: ImportsRepository,
    private readonly resolver: RowResolver,
    private readonly members: MemberImport,
    private readonly catalog: CatalogImport,
    private readonly storage: FileStorage,
    private readonly audit: AuditLog,
    private readonly outbox: Outbox,
    private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.outbox.subscribe<ImportJobEvent>(
      IMPORT_VALIDATION_REQUESTED,
      ({ payload }) => this.validate(payload.jobId),
    );
    this.outbox.subscribe<ImportJobEvent>(
      IMPORT_COMMIT_REQUESTED,
      ({ payload }) => this.commit(payload.jobId),
    );
  }

  async validate(jobId: string): Promise<void> {
    const job = await this.imports.findAnyById(jobId);
    if (job?.status !== 'VALIDATING' || !job.storageKey) return;
    let rows: Omit<Prisma.ImportRowCreateManyInput, 'jobId'>[];
    try {
      rows = await this.check(job, job.storageKey);
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      await this.imports.transition(job.id, ['VALIDATING'], 'FAILED', {
        error: error.code,
      });
      return;
    }
    await this.saveValidation(job, rows);
  }

  async commit(jobId: string): Promise<void> {
    const job = await this.imports.findAnyById(jobId);
    if (job?.status !== 'COMMITTING') return;
    const actor: AuditActor = job.createdByUserId
      ? { type: 'USER', userId: job.createdByUserId }
      : { type: 'INTEGRATION', keyId: job.integrationKeyId! };
    const outcomes: Record<Outcome | 'SKIPPED', number> = {
      CREATED: 0,
      UPDATED: 0,
      UNCHANGED: 0,
      SKIPPED: 0,
    };
    let after = 0;
    for (;;) {
      const chunk = await this.imports.validRowsAfter(job.id, after);
      if (chunk.length === 0) break;
      for (const row of chunk) {
        try {
          outcomes[await this.write(job.institutionId, actor, row)]++;
          await this.imports.markRow(row.id, 'COMMITTED');
        } catch (error) {
          // A row that became invalid since validation is skipped; anything else retries the job.
          if (!(error instanceof DomainError)) throw error;
          outcomes.SKIPPED++;
          await this.imports.markRow(row.id, 'SKIPPED', [
            { field: '*', code: error.code },
          ]);
        }
        after = row.rowNumber;
      }
    }
    await this.finishCommit(job, actor, outcomes);
  }

  /** Parses the stored file and checks every row; returns the rows to store. */
  private async check(job: DataImportJob, storageKey: string) {
    const table = await parseTable(
      await this.storage.get(storageKey),
      job.source,
    );
    const mapping = job.mapping as ColumnMapping;
    const firstLine = job.source === 'API_JSON' ? 1 : 2; // files: line 1 is the header
    const seen = new Set<string>();
    const parsed = table.rows.map((cells, i) => {
      const { row, errors } = parseRow(
        job.entityType,
        mapRow(table.headers, cells, mapping),
      );
      const key = duplicateKey(job.entityType, row);
      if (errors.length === 0 && seen.has(key)) {
        errors.push({ field: '*', code: 'DUPLICATE_IN_FILE' });
      }
      seen.add(key);
      return {
        rowNumber: i + firstLine,
        raw: Object.fromEntries(
          table.headers.map((h, c) => [h, cells[c] ?? '']),
        ),
        row,
        errors,
      };
    });

    const clean = parsed.filter((p) => p.errors.length === 0);
    const resolved = await this.resolver.resolveAll(
      job.institutionId,
      job.entityType,
      clean.map((p) => p.row as ParsedRow),
    );
    const byRow = new Map(clean.map((p, i) => [p.rowNumber, resolved[i]]));

    return parsed.map((p) => {
      const result = byRow.get(p.rowNumber);
      const errors: RowError[] = result ? result.errors : p.errors;
      return {
        rowNumber: p.rowNumber,
        raw: p.raw,
        normalised: (result?.payload ??
          p.row) as unknown as Prisma.InputJsonObject,
        status: errors.length === 0 ? ('VALID' as const) : ('INVALID' as const),
        ...(errors.length > 0 && {
          errors: errors as unknown as Prisma.InputJsonArray,
        }),
      };
    });
  }

  @Transactional()
  private async saveValidation(
    job: DataImportJob,
    rows: Omit<Prisma.ImportRowCreateManyInput, 'jobId'>[],
  ): Promise<void> {
    const validRows = rows.filter((r) => r.status === 'VALID').length;
    const autoCommit = job.autoCommit && validRows > 0;
    const moved = await this.imports.transition(
      job.id,
      ['VALIDATING'],
      autoCommit ? 'COMMITTING' : 'VALIDATED',
      {
        totalRows: rows.length,
        validRows,
        invalidRows: rows.length - validRows,
      },
    );
    if (!moved) return; // cancelled meanwhile
    await this.imports.replaceRows(job.id, rows);
    if (autoCommit) {
      await this.outbox.publish<ImportJobEvent>(
        IMPORT_COMMIT_REQUESTED,
        { jobId: job.id },
        job.institutionId,
      );
    }
  }

  private async write(
    institutionId: string,
    actor: AuditActor,
    row: ImportRow,
  ): Promise<Outcome> {
    const payload = row.normalised as unknown as CommitPayload;
    switch (payload.entity) {
      case 'USERS':
        return this.members.upsert(institutionId, actor, payload.member);
      case 'ROOMS':
        return this.catalog.upsertRoom(institutionId, payload.room);
      case 'COURSES':
        return this.catalog.upsertCourse(institutionId, payload.course);
      case 'ENROLLMENTS':
        return this.catalog.enrol(
          institutionId,
          payload.courseId,
          payload.studentUserId,
        );
    }
  }

  @Transactional()
  private async finishCommit(
    job: DataImportJob,
    actor: AuditActor,
    outcomes: Record<Outcome | 'SKIPPED', number>,
  ): Promise<void> {
    const [committed, skipped, invalid] = await Promise.all([
      this.imports.countRows(job.id, 'COMMITTED'),
      this.imports.countRows(job.id, 'SKIPPED'),
      this.imports.countRows(job.id, 'INVALID'),
    ]);
    if (
      !(await this.imports.transition(job.id, ['COMMITTING'], 'COMMITTED', {
        committedRows: committed,
        skippedRows: skipped + invalid,
        committedAt: this.clock.now(),
      }))
    ) {
      return;
    }
    await this.audit.record({
      institutionId: job.institutionId,
      actor,
      action: 'IMPORT_COMMITTED',
      entityType: 'DataImportJob',
      entityId: job.id,
      data: { entityType: job.entityType, ...outcomes, invalid },
    });
    // The rows keep what SCN-06 needs; the uploaded file is no longer needed.
    if (job.storageKey) {
      await this.storage
        .remove(job.storageKey)
        .catch((error: unknown) =>
          this.logger.warn(
            `Could not delete ${job.storageKey}: ${String(error)}`,
          ),
        );
    }
  }
}
