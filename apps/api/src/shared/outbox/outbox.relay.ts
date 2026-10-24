import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClsService } from 'nestjs-cls';
import type { Environment } from '../../config/environment.js';
import { Clock } from '../time/clock.js';
import { Outbox } from './outbox.js';
import { OutboxRepository } from './outbox.repository.js';

const BATCH_SIZE = 100;

/**
 * Delivers outbox events to the in-process handlers. Runs every
 * OUTBOX_POLL_MS; 0 disables the loop (tests call `drain()` themselves).
 * One relay per process: several API instances would need row locking.
 */
@Injectable()
export class OutboxRelay
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(OutboxRelay.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<number>;

  constructor(
    private readonly events: OutboxRepository,
    private readonly outbox: Outbox,
    private readonly cls: ClsService,
    private readonly clock: Clock,
    private readonly config: ConfigService<Environment, true>,
  ) {}

  onApplicationBootstrap(): void {
    const interval = this.config.get('OUTBOX_POLL_MS', { infer: true });
    if (interval > 0) {
      this.timer = setInterval(() => void this.drain(), interval);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.running;
  }

  /** Delivers all pending events; returns how many were published. */
  drain(): Promise<number> {
    this.running ??= this.deliverAll().finally(
      () => (this.running = undefined),
    );
    return this.running;
  }

  private async deliverAll(): Promise<number> {
    let published = 0;
    for (;;) {
      const batch = await this.events.pending(BATCH_SIZE);
      let progress = 0;
      for (const event of batch) {
        try {
          for (const handler of this.outbox.handlersFor(event.type)) {
            // Handlers run outside any request: give them their own context.
            await this.cls.run(() =>
              handler({
                id: event.id,
                type: event.type,
                institutionId: event.institutionId,
                payload: event.payload,
                occurredAt: event.occurredAt,
              }),
            );
          }
          await this.events.markPublished(event.id, this.clock.now());
          published++;
          progress++;
        } catch (error) {
          this.logger.error(
            `Outbox event ${event.type} ${event.id} failed`,
            error,
          );
          await this.events.markFailed(event.id, String(error));
        }
      }
      if (batch.length < BATCH_SIZE || progress === 0) return published;
    }
  }
}
