import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClsService } from 'nestjs-cls';
import type { Environment } from '../../../config/environment.js';
import { Clock } from '../../../shared/time/clock.js';
import { AttendanceRetention } from '../../attendance/index.js';
import { InstitutionDirectory } from '../../institution/index.js';
import { ExportsService } from '../exports/exports.service.js';
import { RetentionRunsRepository } from './retention-runs.repository.js';

const DAY_MS = 86_400_000;

/**
 * UC-17 / NFR-L1: daily, per institution, deletes evidence and anonymises
 * records past the retention periods (records under review are postponed),
 * and deletes expired export files. Runs every RETENTION_MS (0 disables it).
 */
@Injectable()
export class RetentionJob
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(RetentionJob.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(
    private readonly institutions: InstitutionDirectory,
    private readonly retention: AttendanceRetention,
    private readonly runs: RetentionRunsRepository,
    private readonly exports: ExportsService,
    private readonly cls: ClsService,
    private readonly clock: Clock,
    private readonly config: ConfigService<Environment, true>,
  ) {}

  onApplicationBootstrap(): void {
    const interval = this.config.get('RETENTION_MS', { infer: true });
    if (interval > 0)
      this.timer = setInterval(() => void this.tick(), interval);
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.running;
  }

  tick(): Promise<void> {
    this.running ??= this.cls
      .run(() => this.runAll())
      .catch((error) => this.logger.error('Retention run failed', error))
      .finally(() => (this.running = undefined));
    return this.running;
  }

  private async runAll(): Promise<void> {
    const now = this.clock.now();
    for (const institution of await this.institutions.all()) {
      const run = await this.runs.start(institution.id, now);
      try {
        const outcome = await this.retention.apply(
          institution.id,
          {
            evidenceBefore: new Date(
              now.getTime() - institution.evidenceRetentionDays * DAY_MS,
            ),
            recordsBefore: new Date(
              now.getTime() - institution.recordRetentionDays * DAY_MS,
            ),
          },
          now,
        );
        await this.runs.finish(run.id, {
          ...outcome,
          finishedAt: this.clock.now(),
        });
      } catch (error) {
        this.logger.error(`Retention failed for ${institution.id}`, error);
        await this.runs.finish(run.id, {
          finishedAt: this.clock.now(),
          error: error instanceof Error ? error.message.slice(0, 500) : 'ERROR',
        });
      }
    }
    await this.exports.expire(now);
  }
}
