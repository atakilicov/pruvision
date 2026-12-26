import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { Outbox } from '../../../shared/outbox/outbox.js';
import { AuditLog, type AuditActor } from '../../audit/index.js';
import { PolicyCatalog } from '../../policy/index.js';
import {
  SESSION_CANCELLED,
  SESSION_CHANGED,
  SESSION_MOVED,
  type SessionCancelledEvent,
  type SessionMovedEvent,
  SESSION_ENDED,
  SESSION_STARTED,
  type SessionChangedEvent,
  type SessionEndedEvent,
  type SessionStartedEvent,
} from '../events.js';
import type {
  AttendanceSession,
  SessionPolicy,
  SessionState,
} from './domain/attendance-session.js';
import { SessionRepository } from './infrastructure/session.repository.js';

export interface SessionCommand {
  institutionId: string;
  sessionId: string;
  actor: AuditActor;
  /** Audit action, e.g. `SESSION_STARTED`. */
  action: string;
  expectedVersion?: number;
  /** Access check with the loaded session, before the change. */
  authorize?: (session: AttendanceSession) => Promise<void>;
  change: (session: AttendanceSession) => void | Promise<void>;
  data?: Record<string, unknown>;
}

/**
 * Runs one session command (HTTP or session clock): load the aggregate,
 * check the version, apply the change, save with an optimistic check, audit,
 * and publish start/end events, all in one transaction.
 */
@Injectable()
export class SessionLifecycle {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly catalog: PolicyCatalog,
    private readonly audit: AuditLog,
    private readonly outbox: Outbox,
  ) {}

  @Transactional()
  async apply(command: SessionCommand): Promise<void> {
    const { institutionId, sessionId } = command;
    const session = await this.sessions.findById(institutionId, sessionId);
    if (!session) {
      throw DomainError.notFound('SESSION_NOT_FOUND', 'Session not found', {
        id: sessionId,
      });
    }
    await command.authorize?.(session);
    if (
      command.expectedVersion !== undefined &&
      command.expectedVersion !== session.version
    ) {
      throw new DomainError(
        'PRECONDITION_FAILED',
        'SESSION_VERSION_MISMATCH',
        'The session was changed by someone else; reload and try again',
        {
          expectedVersion: command.expectedVersion,
          currentVersion: session.version,
        },
      );
    }
    const stateBefore = session.state;
    const roomBefore = session.toProps().roomId;
    await command.change(session);
    if (!(await this.sessions.save(session))) {
      throw DomainError.conflict(
        'SESSION_CHANGED',
        'The session was changed at the same time; try again',
      );
    }
    await this.audit.record({
      institutionId,
      actor: command.actor,
      action: command.action,
      entityType: 'AttendanceSession',
      entityId: sessionId,
      data: command.data,
    });
    await this.publishTransition(institutionId, stateBefore, session);
    const roomAfter = session.toProps().roomId;
    if (roomAfter !== roomBefore) {
      await this.outbox.publish<SessionMovedEvent>(
        SESSION_MOVED,
        {
          sessionId,
          courseId: session.courseId,
          startsAt: session.startsAt.toISOString(),
          roomId: roomAfter,
        },
        institutionId,
      );
    }
    await this.outbox.publish<SessionChangedEvent>(
      SESSION_CHANGED,
      {
        sessionId,
        roomIds: [...new Set([roomBefore, session.toProps().roomId])],
      },
      institutionId,
    );
  }

  /** The course policy as it applies to a session starting now. */
  async policyFor(
    institutionId: string,
    courseId: string,
  ): Promise<SessionPolicy> {
    const snapshot = await this.catalog.snapshotFor(institutionId, courseId);
    return { policyVersionId: snapshot.policyVersionId, ...snapshot.rules };
  }

  /** Other modules react to the start and the end of a session (records, evaluation). */
  private async publishTransition(
    institutionId: string,
    stateBefore: SessionState,
    session: AttendanceSession,
  ): Promise<void> {
    const props = session.toProps();
    if (
      stateBefore === 'SCHEDULED' &&
      props.state === 'ACTIVE' &&
      props.startedAt
    ) {
      await this.outbox.publish<SessionStartedEvent>(
        SESSION_STARTED,
        {
          sessionId: props.id,
          courseId: props.courseId,
          startedAt: props.startedAt.toISOString(),
        },
        institutionId,
      );
    }
    if (stateBefore !== 'CANCELLED' && props.state === 'CANCELLED') {
      await this.outbox.publish<SessionCancelledEvent>(
        SESSION_CANCELLED,
        {
          sessionId: props.id,
          courseId: props.courseId,
          startsAt: props.startsAt.toISOString(),
          reason: props.cancelReason ?? '',
          afterTheFact:
            !!props.cancelledAt && props.cancelledAt >= props.endsAt,
        },
        institutionId,
      );
    }
    if (stateBefore !== 'ENDED' && props.state === 'ENDED' && props.endedAt) {
      await this.outbox.publish<SessionEndedEvent>(
        SESSION_ENDED,
        {
          sessionId: props.id,
          courseId: props.courseId,
          endedAt: props.endedAt.toISOString(),
        },
        institutionId,
      );
    }
  }
}
