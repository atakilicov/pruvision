import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { Outbox } from '../../../shared/outbox/outbox.js';
import { EVIDENCE_ACCEPTED, type EvidenceAcceptedEvent } from '../events.js';
import { isUniqueViolation } from '../../../shared/prisma/prisma-errors.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { Clock } from '../../../shared/time/clock.js';
import {
  SchedulingFacade,
  type SessionContext,
} from '../../scheduling/index.js';
import type { AttendanceStatus } from '../domain/evaluation.js';
import {
  type ClaimSource,
  isAdditionalEvidence,
  type RejectionReason,
  type Verification,
} from '../domain/evidence.js';
import { correctObservedAt } from '../domain/evidence-timing.js';
import { verify } from '../domain/verifiers.js';
import { EvaluationService } from '../evaluation/evaluation.service.js';
import { EvidenceRepository } from '../repositories/evidence.repository.js';
import { RecordsRepository } from '../repositories/records.repository.js';

export interface EvidenceItem {
  eventId: string;
  sessionId: string;
  source: ClaimSource;
  identifier?: string;
  token?: string;
  observedAt: Date;
  rssi?: number;
}

export interface EvidenceOutcome {
  eventId: string;
  status: 'ACCEPTED' | 'DUPLICATE' | 'EXCLUDED' | 'REJECTED';
  reason?: string;
  windowIndex?: number;
  recordStatus?: AttendanceStatus;
}

type Accepted = Extract<Verification, { outcome: 'VALID' | 'EXCLUDED' }>;

/** UC-03, UC-04, SCN-03: evidence from the student app, online or from the offline queue. */
@Injectable()
export class EvidenceService {
  constructor(
    private readonly evidence: EvidenceRepository,
    private readonly records: RecordsRepository,
    private readonly evaluation: EvaluationService,
    private readonly scheduling: SchedulingFacade,
    private readonly outbox: Outbox,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
  ) {}

  async submit(
    clientSentAt: Date,
    items: EvidenceItem[],
  ): Promise<EvidenceOutcome[]> {
    const receivedAt = this.clock.now();
    // NFR-S2: evidence only from the student's bound phone.
    if (!this.tenant.user.deviceBindingId) {
      return items.map((item) => rejected(item, 'DEVICE_NOT_BOUND'));
    }
    const sessions = new Map<
      string,
      Promise<{ session: SessionContext; enrolled: boolean } | null>
    >();
    const outcomes: EvidenceOutcome[] = [];
    for (const item of items) {
      if (!sessions.has(item.sessionId))
        sessions.set(item.sessionId, this.loadSession(item.sessionId));
      outcomes.push(
        await this.submitOne(
          item,
          await sessions.get(item.sessionId)!,
          clientSentAt,
          receivedAt,
        ),
      );
    }
    return outcomes;
  }

  private async submitOne(
    item: EvidenceItem,
    access: { session: SessionContext; enrolled: boolean } | null,
    clientSentAt: Date,
    receivedAt: Date,
  ): Promise<EvidenceOutcome> {
    const studentUserId = this.tenant.user.userId;
    // NFR-R2: the same event ID never creates a second evidence item.
    const existing = await this.evidence.findByEvent(
      studentUserId,
      item.eventId,
    );
    if (existing)
      return {
        eventId: item.eventId,
        status: 'DUPLICATE',
        windowIndex: existing.windowIndex,
      };

    if (!access) return rejected(item, 'SESSION_NOT_FOUND');
    if (!access.enrolled) return rejected(item, 'NOT_ENROLLED');
    const { session } = access;

    const observedAt = correctObservedAt(
      item.observedAt,
      clientSentAt,
      receivedAt,
    );
    const verification = verify(
      {
        source: item.source,
        identifier: item.identifier,
        token: item.token,
        observedAt,
      },
      {
        sessionId: session.id,
        masterType: session.masterType,
        additionalEvidenceEnabled: session.additionalEvidenceEnabled,
        toleranceMinutes: session.toleranceMinutes,
        windows: session.windows,
        secret: session.secret,
        receivedAt,
      },
    );
    if (verification.outcome === 'REJECTED')
      return rejected(item, verification.reason);

    try {
      return await this.store(
        item,
        verification,
        session,
        observedAt,
        receivedAt,
      );
    } catch (error) {
      // A parallel request stored the same event first; its transaction is rolled back.
      if (isUniqueViolation(error))
        return { eventId: item.eventId, status: 'DUPLICATE' };
      throw error;
    }
  }

  @Transactional()
  private async store(
    item: EvidenceItem,
    verification: Accepted,
    session: SessionContext,
    observedAt: Date,
    receivedAt: Date,
  ): Promise<EvidenceOutcome> {
    const institutionId = this.tenant.institutionId;
    const studentUserId = this.tenant.user.userId;
    const record = await this.records.findOrCreate(
      institutionId,
      session.id,
      session.courseId,
      studentUserId,
    );
    const { window } = verification;

    if (
      verification.outcome === 'VALID' &&
      isAdditionalEvidence(verification.source) &&
      (await this.evidence.hasValidAdditional(record.id, window.index))
    ) {
      return rejected(item, 'ADDITIONAL_EVIDENCE_ALREADY_USED');
    }

    await this.evidence.create({
      institutionId,
      recordId: record.id,
      studentUserId,
      eventId: item.eventId,
      windowId: window.id,
      windowIndex: window.index,
      source: verification.source,
      status: verification.outcome,
      exclusionReason:
        verification.outcome === 'EXCLUDED' ? verification.reason : null,
      observedAt: item.observedAt,
      correctedObservedAt: observedAt,
      receivedAt,
      rssi: item.rssi,
    });

    if (verification.outcome === 'VALID' && session.state !== 'ENDED') {
      await this.outbox.publish<EvidenceAcceptedEvent>(
        EVIDENCE_ACCEPTED,
        {
          sessionId: session.id,
          courseId: session.courseId,
          windowIndex: window.index,
        },
        institutionId,
      );
    }

    let recordStatus = record.status;
    if (
      verification.outcome === 'VALID' &&
      session.state === 'ENDED' &&
      record.status === 'REVIEW_REQUIRED'
    ) {
      recordStatus = await this.evaluation.reevaluate(
        institutionId,
        record.id,
        session,
      );
    }
    return verification.outcome === 'VALID'
      ? {
          eventId: item.eventId,
          status: 'ACCEPTED',
          windowIndex: window.index,
          recordStatus,
        }
      : {
          eventId: item.eventId,
          status: 'EXCLUDED',
          reason: verification.reason,
          windowIndex: window.index,
          recordStatus,
        };
  }

  private async loadSession(sessionId: string) {
    const session = await this.scheduling.sessionContext(
      this.tenant.institutionId,
      sessionId,
    );
    if (!session) return null;
    const enrolled = await this.scheduling.isEnrolled(
      session.courseId,
      this.tenant.user.userId,
    );
    return { session, enrolled };
  }
}

function rejected(
  item: EvidenceItem,
  reason: RejectionReason,
): EvidenceOutcome {
  return { eventId: item.eventId, status: 'REJECTED', reason };
}
