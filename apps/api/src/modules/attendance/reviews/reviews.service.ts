import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { RECORD_REVIEWED, type RecordReviewedEvent } from '../events.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import {
  CursorPage,
  toCursorPage,
} from '../../../shared/pagination/cursor-page.js';
import { Outbox } from '../../../shared/outbox/outbox.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { AuditLog } from '../../audit/index.js';
import { SchedulingFacade } from '../../scheduling/index.js';
import {
  type AttendanceStatus,
  type ReviewDecision,
  statusAfterMark,
  statusAfterReview,
} from '../domain/evaluation.js';
import {
  RecordsRepository,
  type RecordWithWindows,
} from '../repositories/records.repository.js';
import { ReviewsRepository } from '../repositories/reviews.repository.js';

export type BulkOutcome =
  'DECIDED' | 'NOT_REVIEWABLE' | 'NOT_FOUND' | 'FORBIDDEN';

/** UC-09: instructors decide on REVIEW_REQUIRED records; every decision is audited (FR-11). */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly records: RecordsRepository,
    private readonly reviews: ReviewsRepository,
    private readonly scheduling: SchedulingFacade,
    private readonly audit: AuditLog,
    private readonly outbox: Outbox,
    private readonly tenant: TenantContext,
  ) {}

  /** Records waiting for a decision in the courses the caller manages. */
  async queue(filter: {
    courseId?: string;
    sessionId?: string;
    limit: number;
    cursor?: string;
  }): Promise<CursorPage<RecordWithWindows>> {
    const courseIds = await this.scheduling.managedCourseIds();
    const rows = await this.records.reviewQueue(this.tenant.institutionId, {
      ...filter,
      courseIds,
    });
    return toCursorPage(rows, filter.limit);
  }

  decide(
    recordId: string,
    decision: ReviewDecision,
    reason: string,
    expectedVersion?: number,
  ): Promise<void> {
    return this.apply(recordId, decision, reason, expectedVersion, {
      rule: statusAfterReview,
      action: 'ATTENDANCE_REVIEWED',
    });
  }

  /** Present or absent by hand, whatever the record's status (I09). */
  mark(
    recordId: string,
    decision: ReviewDecision,
    reason: string,
    expectedVersion?: number,
  ): Promise<void> {
    return this.apply(recordId, decision, reason, expectedVersion, {
      rule: statusAfterMark,
      action: 'ATTENDANCE_MARKED',
    });
  }

  @Transactional()
  private async apply(
    recordId: string,
    decision: ReviewDecision,
    reason: string,
    expectedVersion: number | undefined,
    how: {
      rule: (
        current: AttendanceStatus,
        decision: ReviewDecision,
      ) => AttendanceStatus;
      action: string;
    },
  ): Promise<void> {
    const institutionId = this.tenant.institutionId;
    const record = await this.records.findWithWindows(institutionId, recordId);
    if (!record)
      throw DomainError.notFound(
        'RECORD_NOT_FOUND',
        'Attendance record not found',
        { recordId },
      );
    await this.scheduling.assertCanManageCourse(record.courseId);
    if (expectedVersion !== undefined && expectedVersion !== record.version) {
      throw new DomainError(
        'PRECONDITION_FAILED',
        'RECORD_VERSION_MISMATCH',
        'The record changed meanwhile (e.g. late evidence arrived); reload it',
        { expectedVersion, currentVersion: record.version },
      );
    }
    const status = how.rule(record.status, decision);
    if (!(await this.records.updateStatus(record, { status }))) {
      throw DomainError.conflict(
        'RECORD_CHANGED',
        'The record changed at the same time; reload it',
      );
    }
    const reviewerUserId = this.tenant.user.userId;
    await this.reviews.create({
      institutionId,
      recordId,
      reviewerUserId,
      decision,
      reason,
    });
    await this.audit.record({
      institutionId,
      actor: { type: 'USER', userId: reviewerUserId },
      action: how.action,
      entityType: 'AttendanceRecord',
      entityId: recordId,
      data: { decision, reason, from: record.status, to: status },
    });
    await this.outbox.publish<RecordReviewedEvent>(
      RECORD_REVIEWED,
      {
        recordId,
        sessionId: record.sessionId,
        courseId: record.courseId,
        studentUserId: record.studentUserId,
        decision,
        reason,
      },
      institutionId,
    );
  }

  /** UC-09 3b: the same decision for several records; each one succeeds or fails on its own. */
  async decideMany(
    recordIds: string[],
    decision: ReviewDecision,
    reason: string,
  ): Promise<{ recordId: string; outcome: BulkOutcome }[]> {
    const results: { recordId: string; outcome: BulkOutcome }[] = [];
    for (const recordId of recordIds) {
      try {
        await this.decide(recordId, decision, reason);
        results.push({ recordId, outcome: 'DECIDED' });
      } catch (error) {
        results.push({ recordId, outcome: bulkOutcome(error) });
      }
    }
    return results;
  }
}

function bulkOutcome(error: unknown): BulkOutcome {
  if (!(error instanceof DomainError)) throw error;
  switch (error.code) {
    case 'RECORD_NOT_REVIEWABLE':
    case 'RECORD_CHANGED':
      return 'NOT_REVIEWABLE';
    case 'COURSE_NOT_ASSIGNED':
      return 'FORBIDDEN';
    default:
      return 'NOT_FOUND';
  }
}
