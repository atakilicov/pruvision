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
import { SessionQueries } from './infrastructure/session.queries.js';
import { SessionLifecycle } from './session-lifecycle.js';

const BATCH_SIZE = 100;
/** A paused session that is never resumed ends this long after its last window. */
export const PAUSED_SESSION_GRACE_MS = 30 * 60_000;

/** Recorded on a lecture that was over before anyone started its attendance. */
export const NOT_HELD_REASON = 'Attendance was not started';

type Ticked = { started: number; ended: number; closed: number };
type ClockAction = 'SESSION_STARTED' | 'SESSION_ENDED' | 'SESSION_CANCELLED';

/**
 * SCN-01: Physical Master sessions start by themselves at the planned time,
 * and every running session ends when its last window is over, so the
 * evaluation always happens. A lecture that is over and was never started
 * (a Mobile Master lecture the instructor did not open) is closed as
 * cancelled: it has no records, so it must not stay "scheduled" for ever.
 * Runs every SESSION_CLOCK_MS (0 disables it).
 */
@Injectable()
export class SessionClock
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(SessionClock.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<Ticked>;

  constructor(
    private readonly queries: SessionQueries,
    private readonly lifecycle: SessionLifecycle,
    private readonly cls: ClsService,
    private readonly clock: Clock,
    private readonly config: ConfigService<Environment, true>,
  ) {}

  onApplicationBootstrap(): void {
    const interval = this.config.get('SESSION_CLOCK_MS', { infer: true });
    if (interval > 0)
      this.timer = setInterval(() => void this.tick(), interval);
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.running;
  }

  tick(): Promise<Ticked> {
    this.running ??= this.run().finally(() => (this.running = undefined));
    return this.running;
  }

  private async run(): Promise<Ticked> {
    const now = this.clock.now();
    let started = 0;
    let ended = 0;
    let closed = 0;
    for (const due of await this.queries.dueToStart(now, BATCH_SIZE)) {
      if (await this.attempt(due, 'SESSION_STARTED')) started++;
    }
    for (const due of await this.queries.dueToEnd(
      now,
      PAUSED_SESSION_GRACE_MS,
      BATCH_SIZE,
    )) {
      if (await this.attempt(due, 'SESSION_ENDED')) ended++;
    }
    for (const due of await this.queries.neverStarted(now, BATCH_SIZE)) {
      if (await this.attempt(due, 'SESSION_CANCELLED')) closed++;
    }
    return { started, ended, closed };
  }

  private async attempt(
    due: { id: string; institutionId: string },
    action: ClockAction,
  ): Promise<boolean> {
    try {
      await this.cls.run(() =>
        this.lifecycle.apply({
          institutionId: due.institutionId,
          sessionId: due.id,
          actor: { type: 'SYSTEM' },
          action,
          data:
            action === 'SESSION_CANCELLED'
              ? { by: 'SESSION_CLOCK', reason: NOT_HELD_REASON }
              : { by: 'SESSION_CLOCK' },
          change: async (session) => {
            if (action === 'SESSION_ENDED') {
              session.end(this.clock.now());
              return;
            }
            if (action === 'SESSION_CANCELLED') {
              session.cancel(this.clock.now(), NOT_HELD_REASON);
              return;
            }
            // Started "as of" the planned time: the windows are exactly the ones
            // the Physical Master computed in advance, even if this job runs late.
            session.start({
              now: session.startsAt,
              policy: await this.lifecycle.policyFor(
                due.institutionId,
                session.courseId,
              ),
              masterType: 'PHYSICAL',
              operatorUserId: null,
            });
          },
        }),
      );
      return true;
    } catch (error) {
      // E.g. an instructor changed the session at the same moment; the next tick retries.
      this.logger.warn(
        `Session clock could not apply ${action} to ${due.id}: ${String(error)}`,
      );
      return false;
    }
  }
}
