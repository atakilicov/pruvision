import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { DomainError } from '../../shared/errors/domain-error.js';
import { isUniqueViolation } from '../../shared/prisma/prisma-errors.js';
import { type AuditActor, AuditLog } from '../audit/index.js';
import { isTimeZone } from './domain-settings.js';
import type { InstitutionStatus } from './institution-directory.js';
import { InstitutionsRepository } from './institutions.repository.js';

export interface InstitutionRecord {
  id: string;
  name: string;
  slug: string;
  status: InstitutionStatus;
  createdAt: Date;
}

/** UC-19: tenant lifecycle for the platform module. Audited in the platform log. */
@Injectable()
export class InstitutionAdministration {
  constructor(
    private readonly institutions: InstitutionsRepository,
    private readonly audit: AuditLog,
  ) {}

  list(): Promise<InstitutionRecord[]> {
    return this.institutions.listAll();
  }

  async get(id: string): Promise<InstitutionRecord> {
    const found = await this.institutions.findById(id);
    if (!found) throw notFound(id);
    return found;
  }

  /** An isolated tenant with default settings (UC-19 step 3). */
  @Transactional()
  async create(
    actor: AuditActor,
    input: {
      name: string;
      slug: string;
      defaultLocale: 'TR' | 'EN';
      timeZone: string;
    },
  ): Promise<InstitutionRecord> {
    if (!isTimeZone(input.timeZone)) {
      throw DomainError.invalid('TIME_ZONE_INVALID', 'Unknown time zone', {
        timeZone: input.timeZone,
      });
    }
    let created: InstitutionRecord;
    try {
      created = await this.institutions.create(input);
    } catch (error) {
      throw isUniqueViolation(error)
        ? DomainError.conflict(
            'INSTITUTION_SLUG_TAKEN',
            'This short name is already used',
            {
              slug: input.slug,
            },
          )
        : error;
    }
    await this.record(actor, 'INSTITUTION_CREATED', created.id, {
      name: input.name,
      slug: input.slug,
    });
    return created;
  }

  @Transactional()
  async rename(
    actor: AuditActor,
    id: string,
    name: string,
  ): Promise<InstitutionRecord> {
    const current = await this.get(id);
    const updated = await this.institutions.update(id, { name });
    await this.record(actor, 'INSTITUTION_RENAMED', id, {
      from: current.name,
      to: name,
    });
    return updated;
  }

  /**
   * UC-19 2a: suspension blocks sign-in and token refresh for the institution's
   * members; data stays until its retention period ends.
   */
  @Transactional()
  async setStatus(
    actor: AuditActor,
    id: string,
    status: InstitutionStatus,
  ): Promise<InstitutionRecord> {
    const current = await this.get(id);
    if (current.status === status) return current;
    const updated = await this.institutions.update(id, { status });
    await this.record(
      actor,
      status === 'SUSPENDED'
        ? 'INSTITUTION_SUSPENDED'
        : 'INSTITUTION_REACTIVATED',
      id,
    );
    return updated;
  }

  private record(
    actor: AuditActor,
    action: string,
    institutionId: string,
    data?: Record<string, unknown>,
  ): Promise<void> {
    return this.audit.record({
      institutionId: null,
      actor,
      action,
      entityType: 'Institution',
      entityId: institutionId,
      data,
    });
  }
}

function notFound(id: string): DomainError {
  return DomainError.notFound(
    'INSTITUTION_NOT_FOUND',
    'Institution not found',
    { id },
  );
}
