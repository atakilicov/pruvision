import { Injectable } from '@nestjs/common';
import { OutboxRepository } from './outbox.repository.js';

/** A domain event as delivered to handlers. */
export interface DomainEvent<T = unknown> {
  id: string;
  type: string;
  institutionId: string | null;
  payload: T;
  occurredAt: Date;
}

export type EventHandler<T = unknown> = (
  event: DomainEvent<T>,
) => Promise<void>;

/**
 * Transactional outbox (AD-05). `publish` writes the event in the caller's
 * transaction, so it exists if and only if the change was committed.
 */
@Injectable()
export class Outbox {
  private readonly handlers = new Map<string, EventHandler[]>();

  constructor(private readonly events: OutboxRepository) {}

  publish<T>(
    type: string,
    payload: T,
    institutionId: string | null,
  ): Promise<void> {
    return this.events.create(type, payload, institutionId);
  }

  /**
   * Registers a handler. Delivery is at least once, so handlers must be
   * idempotent; a handler that throws makes the event retry later.
   */
  subscribe<T>(type: string, handler: EventHandler<T>): void {
    this.handlers.set(type, [
      ...(this.handlers.get(type) ?? []),
      handler as EventHandler,
    ]);
  }

  /** For the platform health view (UC-18). */
  backlog() {
    return this.events.backlog();
  }

  handlersFor(type: string): EventHandler[] {
    return this.handlers.get(type) ?? [];
  }
}
