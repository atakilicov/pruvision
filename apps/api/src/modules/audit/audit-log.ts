import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { Prisma } from '../../generated/prisma/client.js';
import { AuditRepository } from './audit.repository.js';

export type AuditActor =
  | { type: 'USER'; userId: string }
  | { type: 'SYSTEM' }
  | { type: 'DEVICE'; deviceId: string }
  | { type: 'INTEGRATION'; keyId: string };

export interface AuditEvent {
  /** Null for platform-level events. */
  institutionId: string | null;
  actor: AuditActor;
  /** e.g. `ROLES_CHANGED`, `DEVICE_REBOUND`. */
  action: string;
  entityType: string;
  entityId?: string;
  data?: Record<string, unknown>;
}

/**
 * Append-only audit log (NFR-S5). Called inside the caller's transaction, so
 * the entry is written if and only if the change itself is committed.
 */
@Injectable()
export class AuditLog {
  constructor(
    private readonly audit: AuditRepository,
    private readonly cls: ClsService,
  ) {}

  async record(event: AuditEvent): Promise<void> {
    await this.audit.create({
      institutionId: event.institutionId,
      actorType: event.actor.type,
      actorId: actorId(event.actor),
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId,
      data: event.data as Prisma.InputJsonValue | undefined,
      traceId: this.cls.getId(),
    });
  }
}

function actorId(actor: AuditActor): string | null {
  switch (actor.type) {
    case 'USER':
      return actor.userId;
    case 'DEVICE':
      return actor.deviceId;
    case 'INTEGRATION':
      return actor.keyId;
    case 'SYSTEM':
      return null;
  }
}
