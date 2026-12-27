import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { RECORDS_EVALUATED, type RecordsEvaluatedEvent } from '../events.js';
import { Outbox } from '../../../shared/outbox/outbox.js';
import { Clock } from '../../../shared/time/clock.js';
import {
  SchedulingFacade,
  type SessionContext,
} from '../../scheduling/index.js';
import {
  type AttendanceStatus,
  evaluate,
  statusAfterEvaluation,
} from '../domain/evaluation.js';
import {
  RecordsRepository,
  type RecordWithWindows,
} from '../repositories/records.repository.js';

/**
 * Creates records when a session starts and evaluates them when it ends
 * (FR-06, Fig. 8, Fig. 11). Takes the institution explicitly because it runs
 * from outbox events, outside any request. Both steps are idempotent.
 */
@Injectable()
export class EvaluationService {
  constructor(
    private readonly records: RecordsRepository,
    private readonly scheduling: SchedulingFacade,
    private readonly outbox: Outbox,
    private readonly clock: Clock,
  ) {}

  /** One PENDING record per enrolled student. */
  async createRecords(
    institutionId: string,
    sessionId: string,
    courseId: string,
  ): Promise<void> {
    const students = await this.scheduling.enrolledStudentIds(courseId);
    await this.records.ensureFor(institutionId, sessionId, courseId, students);
  }

  /** Evaluates all open records of an ended session; returns how many changed. */
  @Transactional()
  async evaluateSession(
    institutionId: string,
    sessionId: string,
  ): Promise<number> {
    const session = await this.scheduling.sessionContext(
      institutionId,
      sessionId,
    );
    if (!session || session.state !== 'ENDED') return 0;
    await this.createRecords(institutionId, sessionId, session.courseId);

    const verified: string[] = [];
    const reviewRequired: string[] = [];
    const open = await this.records.findForSession(institutionId, sessionId, [
      'PENDING',
      'REVIEW_REQUIRED',
    ]);
    for (const record of open) {
      const status = await this.apply(record, session);
      if (status === record.status) continue;
      (status === 'VERIFIED' ? verified : reviewRequired).push(
        record.studentUserId,
      );
    }
    await this.publishEvaluated(
      institutionId,
      session,
      verified,
      reviewRequired,
    );
    return verified.length + reviewRequired.length;
  }

  /** Fig. 11: late valid evidence can lift a REVIEW_REQUIRED record to VERIFIED. */
  async reevaluate(
    institutionId: string,
    recordId: string,
    session: SessionContext,
  ): Promise<AttendanceStatus> {
    const record = await this.records.findWithWindows(institutionId, recordId);
    if (!record) throw new Error(`Record ${recordId} disappeared`);
    const status = await this.apply(record, session);
    if (status === 'VERIFIED' && record.status !== 'VERIFIED') {
      await this.publishEvaluated(
        institutionId,
        session,
        [record.studentUserId],
        [],
      );
    }
    return status;
  }

  private async publishEvaluated(
    institutionId: string,
    session: SessionContext,
    verifiedStudentIds: string[],
    reviewRequiredStudentIds: string[],
  ): Promise<void> {
    if (verifiedStudentIds.length + reviewRequiredStudentIds.length === 0)
      return;
    await this.outbox.publish<RecordsEvaluatedEvent>(
      RECORDS_EVALUATED,
      {
        sessionId: session.id,
        courseId: session.courseId,
        verifiedStudentIds,
        reviewRequiredStudentIds,
      },
      institutionId,
    );
  }

  private async apply(
    record: RecordWithWindows,
    session: SessionContext,
  ): Promise<AttendanceStatus> {
    const heldWindows = session.windows.map((w) => w.index);
    const result = evaluate({
      requiredCount: session.requiredCount ?? heldWindows.length,
      heldWindows,
      validWindows: record.evidence.map((e) => e.windowIndex),
    });
    const status = statusAfterEvaluation(record.status, result.outcome);
    const updated = await this.records.updateStatus(record, {
      status,
      validWindowCount: result.validWindowCount,
      evaluatedAt: this.clock.now(),
    });
    // Someone (an instructor's mark) changed the record meanwhile: their
    // decision stands, and the student is not told about ours.
    return updated ? status : record.status;
  }
}
