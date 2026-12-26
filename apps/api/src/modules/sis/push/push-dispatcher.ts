import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClsService } from 'nestjs-cls';
import type { Environment } from '../../../config/environment.js';
import type {
  SisConnection,
  SisPush,
} from '../../../generated/prisma/client.js';
import { Clock } from '../../../shared/time/clock.js';
import { AttendanceStatistics } from '../../attendance/index.js';
import { SchedulingFacade } from '../../scheduling/index.js';
import { SisError } from '../client/sis-client.js';
import { Connections, isBlocked } from '../connections.js';
import { MAX_ATTEMPTS, retryDelayMs } from '../domain/delivery.js';
import { buildSnapshot } from '../domain/snapshot.js';
import { PushRepository } from '../repositories/push.repository.js';
import { SisRepository } from '../repositories/sis.repository.js';

const BATCH = 20;
/** A session that ended but is not evaluated yet is looked at again this soon. */
const NOT_READY_MS = 30_000;

/**
 * Sends one attendance snapshot per changed session (sis-integration §6),
 * every SIS_PUSH_MS (0 disables it; tests call `tick()`).
 */
@Injectable()
export class PushDispatcher
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(PushDispatcher.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<number>;

  constructor(
    private readonly pushes: PushRepository,
    private readonly repository: SisRepository,
    private readonly connections: Connections,
    private readonly scheduling: SchedulingFacade,
    private readonly attendance: AttendanceStatistics,
    private readonly cls: ClsService,
    private readonly clock: Clock,
    private readonly config: ConfigService<Environment, true>,
  ) {}

  onApplicationBootstrap(): void {
    const interval = this.config.get('SIS_PUSH_MS', { infer: true });
    if (interval > 0)
      this.timer = setInterval(() => void this.tick(), interval);
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.running;
  }

  /** Sends what is due; returns the number of snapshots the SIS accepted. */
  tick(): Promise<number> {
    this.running ??= this.cls
      .run(() => this.sendDue())
      .catch((error: unknown) => {
        this.logger.error('SIS push failed', error);
        return 0;
      })
      .finally(() => {
        this.running = undefined;
      });
    return this.running;
  }

  private async sendDue(): Promise<number> {
    const connections = new Map(
      (await this.repository.enabledConnections())
        .filter((connection) => !isBlocked(connection))
        .map((connection) => [connection.institutionId, connection]),
    );
    if (connections.size === 0) return 0;
    const due = await this.pushes.due(
      this.clock.now(),
      [...connections.keys()],
      BATCH,
    );
    let sent = 0;
    const blocked = new Set<string>();
    for (const push of due) {
      if (blocked.has(push.institutionId)) continue;
      const outcome = await this.send(
        push,
        connections.get(push.institutionId)!,
      );
      if (outcome === 'SENT') sent++;
      if (outcome === 'BLOCKED') blocked.add(push.institutionId);
    }
    return sent;
  }

  private async send(
    push: SisPush,
    connection: SisConnection,
  ): Promise<'SENT' | 'SKIPPED' | 'FAILED' | 'BLOCKED'> {
    const { sessionId, institutionId, revision } = push;
    const session = await this.scheduling.sessionReport(
      institutionId,
      sessionId,
    );
    // Not over yet (a mark made during class): its end marks the session again.
    if (
      !session ||
      (session.state !== 'ENDED' && session.state !== 'CANCELLED')
    ) {
      await this.pushes.settle(sessionId, revision);
      return 'SKIPPED';
    }
    const links = await this.repository.sectionLinks(institutionId, {
      courseId: session.courseId,
    });
    if (links.length === 0) {
      await this.pushes.settle(sessionId, revision);
      return 'SKIPPED';
    }
    const [outcomes, enrolments] = await Promise.all([
      this.attendance.sessionOutcomes(institutionId, sessionId),
      this.repository.enrolmentsOfCourse(session.courseId),
    ]);
    const snapshot = buildSnapshot({
      revision,
      state: session.state,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      masterType: session.masterType,
      roomName: session.roomName,
      sectionKeys: links.map((l) => l.sectionKey),
      outcomes,
      sections: new Map(
        enrolments.map((e) => [
          e.studentUserId,
          { sectionKey: e.sectionKey, studentNo: e.studentNo },
        ]),
      ),
    });
    const now = this.clock.now();
    if (!snapshot.ready) {
      await this.pushes.postpone(
        sessionId,
        new Date(now.getTime() + NOT_READY_MS),
      );
      return 'SKIPPED';
    }
    try {
      await this.connections.call(connection, (client, credentials) =>
        client.putSession(credentials, sessionId, snapshot.body),
      );
    } catch (error) {
      if (!(error instanceof SisError)) throw error;
      // AUTH: the key is wrong for every session; wait until the connection changes (§3).
      if (error.kind === 'AUTH') {
        await this.pushes.failed(
          sessionId,
          {
            status: 'PENDING',
            attempts: push.attempts,
            nextAttemptAt: now,
            lastError: error.code,
          },
          now,
        );
        return 'BLOCKED';
      }
      const attempts = push.attempts + 1;
      const givenUp = error.kind === 'REJECTED' || attempts >= MAX_ATTEMPTS;
      await this.pushes.failed(
        sessionId,
        {
          status: givenUp ? 'FAILED' : 'PENDING',
          attempts,
          nextAttemptAt: new Date(now.getTime() + retryDelayMs(attempts)),
          lastError: error.code,
        },
        now,
      );
      return 'FAILED';
    }
    // STALE means the SIS already has this revision or a newer one: delivered as well.
    await this.pushes.delivered(sessionId, revision, snapshot.skipped, now);
    return 'SENT';
  }
}
