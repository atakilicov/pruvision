import type { AuditEntry } from '../../../generated/prisma/client.js';

export class AuditEntryResponse {
  id: string;
  occurredAt: Date;
  actorType: 'USER' | 'SYSTEM' | 'DEVICE' | 'INTEGRATION';
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  data: Record<string, unknown> | null;
  /** Matches the X-Trace-Id of the request that made the change. */
  traceId: string | null;

  static from(entry: AuditEntry): AuditEntryResponse {
    return {
      id: entry.id,
      occurredAt: entry.occurredAt,
      actorType: entry.actorType,
      actorId: entry.actorId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      data: (entry.data as Record<string, unknown> | null) ?? null,
      traceId: entry.traceId,
    };
  }
}

export class AuditPageResponse {
  items: AuditEntryResponse[];
  nextCursor: string | null;
}
