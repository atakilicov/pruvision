import { Transactional } from '@nestjs-cls/transactional';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { ReportExport } from '../../../generated/prisma/client.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { Outbox } from '../../../shared/outbox/outbox.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { FileStorage } from '../../../shared/storage/file-storage.js';
import { Clock } from '../../../shared/time/clock.js';
import { AuditLog } from '../../audit/index.js';
import { MemberDirectory } from '../../identity/index.js';
import { InstitutionDirectory } from '../../institution/index.js';
import { SchedulingFacade } from '../../scheduling/index.js';
import { toCsv } from '../../../shared/csv/csv.js';
import { EXPORT_REQUESTED, type ExportRequestedEvent } from '../events.js';
import { ReportBuilder } from '../reports/report-builder.js';
import { ExportsRepository } from './exports.repository.js';
import { writePdf } from './pdf-writer.js';
import {
  courseDocument,
  institutionDocument,
  type Locale,
  type ReportDocument,
} from './report-document.js';

/** Download links work for a week; the retention job then deletes the file. */
const EXPORT_TTL_DAYS = 7;

export type ExportScope = 'COURSE' | 'INSTITUTION';
export type ExportFormat = 'CSV' | 'PDF';

export interface ExportFilters {
  courseId?: string;
  termId?: string;
  department?: string;
  from?: Date;
  to?: Date;
}

/** As stored in `ReportExport.filters`. */
interface StoredFilters {
  courseId?: string;
  termId?: string;
  department?: string;
  from?: string;
  to?: string;
  locale: Locale;
}

export interface ExportFile {
  fileName: string;
  contentType: string;
  data: Buffer;
}

/** UC-10 step 4 / UC-17: CSV and PDF exports, produced in the background (NFR-E4). */
@Injectable()
export class ExportsService implements OnModuleInit {
  private readonly logger = new Logger(ExportsService.name);

  constructor(
    private readonly exports: ExportsRepository,
    private readonly builder: ReportBuilder,
    private readonly storage: FileStorage,
    private readonly scheduling: SchedulingFacade,
    private readonly members: MemberDirectory,
    private readonly institutions: InstitutionDirectory,
    private readonly audit: AuditLog,
    private readonly outbox: Outbox,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.outbox.subscribe<ExportRequestedEvent>(
      EXPORT_REQUESTED,
      ({ payload }) => this.produce(payload.exportId),
    );
  }

  @Transactional()
  async request(input: {
    scope: ExportScope;
    format: ExportFormat;
    filters: ExportFilters;
  }): Promise<ReportExport> {
    const institutionId = this.tenant.institutionId;
    const { userId, roles } = this.tenant.user;
    const { filters } = input;
    if (input.scope === 'COURSE') {
      if (!filters.courseId) {
        throw DomainError.invalid(
          'COURSE_REQUIRED',
          'A course export needs filters.courseId',
        );
      }
      await this.scheduling.assertCanManageCourse(filters.courseId);
    } else if (!roles.includes(InstitutionRole.INSTITUTION_ADMIN)) {
      throw DomainError.forbidden(
        'ADMIN_REQUIRED',
        'Only Institution Admins can export institution reports',
      );
    }

    const [member, institution] = await Promise.all([
      this.members.findMembers(institutionId, [userId]),
      this.institutions.findById(institutionId),
    ]);
    const stored: StoredFilters = {
      ...(filters.courseId && { courseId: filters.courseId }),
      ...(filters.termId && { termId: filters.termId }),
      ...(filters.department && { department: filters.department }),
      ...(filters.from && { from: filters.from.toISOString() }),
      ...(filters.to && { to: filters.to.toISOString() }),
      locale: member.get(userId)?.locale ?? institution?.defaultLocale ?? 'TR',
    };
    const created = await this.exports.create({
      institutionId,
      requestedByUserId: userId,
      scope: input.scope,
      format: input.format,
      filters: { ...stored },
    });
    await this.outbox.publish<ExportRequestedEvent>(
      EXPORT_REQUESTED,
      { exportId: created.id },
      institutionId,
    );
    await this.audit.record({
      institutionId,
      actor: { type: 'USER', userId },
      action: 'EXPORT_CREATED',
      entityType: 'ReportExport',
      entityId: created.id,
      data: { scope: input.scope, format: input.format, filters: stored },
    });
    return created;
  }

  list(): Promise<ReportExport[]> {
    return this.exports.listOwn(
      this.tenant.institutionId,
      this.tenant.user.userId,
    );
  }

  /** Only the person who requested the export sees it. */
  async get(id: string): Promise<ReportExport> {
    const found = await this.exports.findOwn(
      this.tenant.institutionId,
      this.tenant.user.userId,
      id,
    );
    if (!found) {
      throw DomainError.notFound('EXPORT_NOT_FOUND', 'Export not found', {
        id,
      });
    }
    return found;
  }

  async file(id: string): Promise<ExportFile> {
    const found = await this.get(id);
    if (found.status !== 'READY' || !found.storageKey) {
      throw DomainError.conflict(
        found.status === 'EXPIRED' ? 'EXPORT_EXPIRED' : 'EXPORT_NOT_READY',
        found.status === 'EXPIRED'
          ? 'The export has expired; request a new one'
          : 'The export is not ready yet',
        { status: found.status },
      );
    }
    const extension = found.format === 'CSV' ? 'csv' : 'pdf';
    const day = found.createdAt.toISOString().slice(0, 10);
    return {
      fileName: `pruvision-${found.scope.toLowerCase()}-report-${day}.${extension}`,
      contentType:
        found.format === 'CSV' ? 'text/csv; charset=utf-8' : 'application/pdf',
      data: await this.storage.get(found.storageKey),
    };
  }

  /** Outbox handler. Idempotent: only a PENDING export is produced. */
  async produce(exportId: string): Promise<void> {
    if (!(await this.exports.claim(exportId))) return;
    const job = await this.exports.findById(exportId);
    if (!job) return;
    try {
      const filters = job.filters as unknown as StoredFilters;
      const document = await this.document(job, filters);
      const data =
        job.format === 'CSV'
          ? Buffer.from(
              toCsv([document.tables[0].headers, ...document.tables[0].rows]),
            )
          : await writePdf(document, (page, pages) =>
              filters.locale === 'TR'
                ? `Sayfa ${page} / ${pages}`
                : `Page ${page} of ${pages}`,
            );
      const storageKey = `exports/${job.institutionId}/${job.id}.${job.format === 'CSV' ? 'csv' : 'pdf'}`;
      await this.storage.put(storageKey, data);
      const completedAt = this.clock.now();
      await this.exports.complete(job.id, {
        storageKey,
        completedAt,
        expiresAt: new Date(
          completedAt.getTime() + EXPORT_TTL_DAYS * 86_400_000,
        ),
      });
    } catch (error) {
      this.logger.error(`Export ${job.id} failed`, error);
      await this.exports.fail(
        job.id,
        error instanceof DomainError ? error.code : 'EXPORT_FAILED',
        this.clock.now(),
      );
    }
  }

  /** Retention job: deletes files of expired exports. Returns how many expired. */
  async expire(now: Date): Promise<number> {
    const expired = await this.exports.expiredBefore(now);
    for (const job of expired) {
      if (job.storageKey) await this.storage.remove(job.storageKey);
      await this.exports.markExpired(job.id);
    }
    return expired.length;
  }

  private async document(
    job: ReportExport,
    filters: StoredFilters,
  ): Promise<ReportDocument> {
    const institution = await this.institutions.findById(job.institutionId);
    const context = {
      locale: filters.locale,
      timeZone: institution?.timeZone ?? 'Europe/Istanbul',
      generatedAt: this.clock.now(),
    };
    if (job.scope === 'COURSE') {
      return courseDocument(
        await this.builder.courseReport(job.institutionId, {
          courseId: filters.courseId!,
          from: filters.from ? new Date(filters.from) : undefined,
          to: filters.to ? new Date(filters.to) : undefined,
        }),
        context,
      );
    }
    const report = await this.builder.institutionReport(job.institutionId, {
      termId: filters.termId,
      department: filters.department,
      courseId: filters.courseId,
    });
    const filterLabel =
      [
        filters.department,
        filters.courseId &&
          report.courses.find((c) => c.course.id === filters.courseId)?.course
            .code,
      ]
        .filter(Boolean)
        .join(', ') || null;
    return institutionDocument(report, { ...context, filterLabel });
  }
}
