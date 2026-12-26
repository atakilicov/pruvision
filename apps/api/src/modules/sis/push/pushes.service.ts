import { Injectable } from '@nestjs/common';
import type {
  SisPush,
  SisPushStatus,
} from '../../../generated/prisma/client.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { Clock } from '../../../shared/time/clock.js';
import {
  type CourseSummary,
  SchedulingFacade,
  type SessionSummary,
} from '../../scheduling/index.js';
import { PushRepository } from '../repositories/push.repository.js';

export interface PushView {
  push: SisPush;
  session: SessionSummary | undefined;
  course: CourseSummary | undefined;
}

/** Attendance pushes as the admin sees them (api-design §6.10). */
@Injectable()
export class PushesService {
  constructor(
    private readonly pushes: PushRepository,
    private readonly scheduling: SchedulingFacade,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
  ) {}

  async list(status?: SisPushStatus): Promise<PushView[]> {
    const institutionId = this.tenant.institutionId;
    const rows = await this.pushes.list(institutionId, status, 100);
    const [sessions, courses] = await Promise.all([
      this.scheduling.sessionSummaries(
        institutionId,
        rows.map((r) => r.sessionId),
      ),
      this.scheduling.courseSummaries(
        institutionId,
        rows.map((r) => r.courseId),
      ),
    ]);
    return rows.map((push) => ({
      push,
      session: sessions.get(push.sessionId),
      course: courses.get(push.courseId),
    }));
  }

  /** Sends the session again, with a new revision and a fresh set of attempts. */
  async retry(sessionId: string): Promise<void> {
    const institutionId = this.tenant.institutionId;
    const push = await this.pushes.find(institutionId, sessionId);
    if (!push) {
      throw DomainError.notFound(
        'SIS_PUSH_NOT_FOUND',
        'Nothing was sent for this session',
        { sessionId },
      );
    }
    await this.pushes.markDirty(
      { institutionId, sessionId, courseId: push.courseId },
      this.clock.now(),
    );
  }
}
