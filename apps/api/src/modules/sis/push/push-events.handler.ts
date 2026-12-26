import { Injectable, OnModuleInit } from '@nestjs/common';
import { Outbox } from '../../../shared/outbox/outbox.js';
import { Clock } from '../../../shared/time/clock.js';
import {
  RECORD_REVIEWED,
  RECORDS_EVALUATED,
  type RecordReviewedEvent,
  type RecordsEvaluatedEvent,
} from '../../attendance/index.js';
import {
  SESSION_CANCELLED,
  SESSION_ENDED,
  type SessionCancelledEvent,
  type SessionEndedEvent,
} from '../../scheduling/index.js';
import { PushRepository } from '../repositories/push.repository.js';
import { SisRepository } from '../repositories/sis.repository.js';

/**
 * Marks a session as changed whenever its attendance changes (§5.3). The
 * dispatcher decides whether there is something to send, so a repeated or
 * early event costs one skipped check at most.
 */
@Injectable()
export class PushEventsHandler implements OnModuleInit {
  constructor(
    private readonly outbox: Outbox,
    private readonly repository: SisRepository,
    private readonly pushes: PushRepository,
    private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    const changed = async (
      institutionId: string | null,
      payload: { sessionId: string; courseId: string },
    ) => {
      if (!institutionId) return;
      if (
        !(await this.repository.isLinkedCourse(institutionId, payload.courseId))
      )
        return;
      await this.pushes.markDirty(
        {
          institutionId,
          sessionId: payload.sessionId,
          courseId: payload.courseId,
        },
        this.clock.now(),
      );
    };
    // `RecordsEvaluated` is not published when the evaluation changes no record
    // (a session without students), so the end of the session counts as well.
    this.outbox.subscribe<SessionEndedEvent>(
      SESSION_ENDED,
      ({ institutionId, payload }) => changed(institutionId, payload),
    );
    this.outbox.subscribe<RecordsEvaluatedEvent>(
      RECORDS_EVALUATED,
      ({ institutionId, payload }) => changed(institutionId, payload),
    );
    this.outbox.subscribe<RecordReviewedEvent>(
      RECORD_REVIEWED,
      ({ institutionId, payload }) => changed(institutionId, payload),
    );
    // Only a session the SIS already knows has to be taken back.
    this.outbox.subscribe<SessionCancelledEvent>(
      SESSION_CANCELLED,
      async ({ institutionId, payload }) => {
        if (!institutionId) return;
        const push = await this.pushes.find(institutionId, payload.sessionId);
        if (push?.deliveredRevision) await changed(institutionId, payload);
      },
    );
  }
}
