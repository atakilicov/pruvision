import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DateTime } from 'luxon';
import { ClsService } from 'nestjs-cls';
import type { Environment } from '../../../config/environment.js';
import type {
  Prisma,
  SisSyncRun,
  SisSyncTrigger,
} from '../../../generated/prisma/client.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import {
  formatDateOnly,
  parseDateOnly,
} from '../../../shared/time/date-only.js';
import { Clock } from '../../../shared/time/clock.js';
import { type AuditActor, AuditLog } from '../../audit/index.js';
import { InstitutionDirectory } from '../../institution/index.js';
import { SisError } from '../client/sis-client.js';
import { isBlocked, notConfigured } from '../connections.js';
import { SisRepository } from '../repositories/sis.repository.js';
import { SisSync } from './sis-sync.js';

/**
 * Starts synchronisation runs and carries them out in the background: on
 * demand, and daily at the connection's hour (checked every SIS_SYNC_MS;
 * 0 disables the schedule). One run per institution at a time (§7).
 */
@Injectable()
export class SyncRunner
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(SyncRunner.name);
  private readonly busy = new Set<string>();
  private readonly work = new Set<Promise<void>>();
  private timer?: NodeJS.Timeout;
  private ticking?: Promise<void>;

  constructor(
    private readonly repository: SisRepository,
    private readonly sync: SisSync,
    private readonly institutions: InstitutionDirectory,
    private readonly audit: AuditLog,
    private readonly cls: ClsService,
    private readonly clock: Clock,
    private readonly config: ConfigService<Environment, true>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const interrupted = await this.repository.failInterruptedRuns(
      this.clock.now(),
    );
    if (interrupted > 0) {
      this.logger.warn(
        `${interrupted} SIS run(s) were interrupted by a restart`,
      );
    }
    const interval = this.config.get('SIS_SYNC_MS', { infer: true });
    if (interval > 0)
      this.timer = setInterval(() => void this.tick(), interval);
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.ticking;
    await this.settled();
  }

  /** Resolves when no run is in progress (tests, shutdown). */
  async settled(): Promise<void> {
    while (this.work.size > 0) await Promise.all(this.work);
  }

  /** Starts the daily run of every connection whose hour has come. */
  tick(): Promise<void> {
    this.ticking ??= this.cls
      .run(() => this.startDue())
      .catch((error: unknown) =>
        this.logger.error('SIS sync schedule failed', error),
      )
      .finally(() => {
        this.ticking = undefined;
      });
    return this.ticking;
  }

  /**
   * Creates the run and returns it at once; the work goes on in the background.
   * With `confirmRunId`, the run stopped by the mass-removal guard is applied.
   */
  async start(
    institutionId: string,
    trigger: SisSyncTrigger,
    startedByUserId: string | null,
    confirmRunId?: string,
  ): Promise<SisSyncRun> {
    if (this.busy.has(institutionId)) {
      throw DomainError.conflict(
        'SYNC_RUNNING',
        'A synchronisation is running',
      );
    }
    this.busy.add(institutionId);
    let run: SisSyncRun;
    try {
      const connection = await this.repository.findConnection(institutionId);
      if (!connection) throw notConfigured();
      const now = this.clock.now();
      if (confirmRunId) {
        const waiting = await this.repository.findRun(
          institutionId,
          confirmRunId,
        );
        if (!waiting) {
          throw DomainError.notFound('SIS_RUN_NOT_FOUND', 'Run not found', {
            id: confirmRunId,
          });
        }
        if (waiting.status !== 'NEEDS_CONFIRMATION') {
          throw DomainError.conflict(
            'SIS_RUN_NOT_WAITING',
            'This run is not waiting for confirmation',
          );
        }
        run = await this.repository.updateRun(waiting.id, {
          status: 'RUNNING',
          finishedAt: null,
        });
      } else {
        await this.repository.supersedeWaitingRuns(institutionId, now);
        run = await this.repository.createRun({
          institutionId,
          trigger,
          startedByUserId,
          startedAt: now,
        });
      }
    } catch (error) {
      this.busy.delete(institutionId);
      throw error;
    }
    const actor: AuditActor = startedByUserId
      ? { type: 'USER', userId: startedByUserId }
      : { type: 'SYSTEM' };
    const work = this.cls
      .run(() => this.execute(run, actor, Boolean(confirmRunId)))
      .finally(() => {
        this.busy.delete(institutionId);
        this.work.delete(work);
      });
    this.work.add(work);
    return run;
  }

  private async execute(
    run: SisSyncRun,
    actor: AuditActor,
    confirmed: boolean,
  ): Promise<void> {
    try {
      const connection = await this.repository.findConnection(
        run.institutionId,
      );
      if (!connection) throw notConfigured();
      const { status, report } = await this.sync.run(
        connection,
        actor,
        confirmed,
      );
      await this.repository.updateRun(run.id, {
        status,
        finishedAt: this.clock.now(),
        counts: report.counts as unknown as Prisma.InputJsonValue,
        issues: report.issues as unknown as Prisma.InputJsonValue,
        error: null,
      });
      if (status === 'COMPLETED') {
        await this.audit.record({
          institutionId: run.institutionId,
          actor,
          action: 'SIS_SYNC_COMPLETED',
          entityType: 'SisSyncRun',
          entityId: run.id,
          data: { ...report.counts },
        });
      }
    } catch (error) {
      const code =
        error instanceof SisError || error instanceof DomainError
          ? error.code
          : 'INTERNAL_ERROR';
      if (code === 'INTERNAL_ERROR') {
        this.logger.error(`SIS run ${run.id} failed`, error);
      }
      await this.repository
        .updateRun(run.id, {
          status: 'FAILED',
          finishedAt: this.clock.now(),
          error: code,
        })
        .catch((inner: unknown) =>
          this.logger.error(`SIS run ${run.id} could not be closed`, inner),
        );
    }
  }

  private async startDue(): Promise<void> {
    const now = this.clock.now();
    for (const connection of await this.repository.enabledConnections()) {
      if (isBlocked(connection)) continue;
      const institution = await this.institutions.findById(
        connection.institutionId,
      );
      if (!institution || institution.status !== 'ACTIVE') continue;
      const local = DateTime.fromJSDate(now, { zone: institution.timeZone });
      const today = local.toISODate();
      if (!today || local.hour < connection.syncHourLocal) continue;
      if (
        connection.lastScheduledSyncOn &&
        formatDateOnly(connection.lastScheduledSyncOn) === today
      ) {
        continue;
      }
      try {
        await this.start(connection.institutionId, 'SCHEDULED', null);
        await this.repository.noteScheduledSync(
          connection.institutionId,
          parseDateOnly(today),
        );
        // One institution at a time: two runs that create the same person
        // (an instructor of both) would collide on the account.
        await this.settled();
      } catch (error) {
        // A manual run is in progress: the next tick tries again.
        if (!(error instanceof DomainError)) throw error;
      }
    }
  }
}
