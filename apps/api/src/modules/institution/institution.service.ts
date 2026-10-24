import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import type {
  Institution,
  InstitutionSettings,
} from '../../generated/prisma/client.js';
import { DomainError } from '../../shared/errors/domain-error.js';
import { TenantContext } from '../../shared/tenancy/tenant-context.js';
import { AuditLog } from '../audit/index.js';
import { assertValidSettings, type SettingsChange } from './domain-settings.js';
import { InstitutionsRepository } from './institutions.repository.js';

/** The caller's institution and its settings (UC-15 2a, UC-17). */
@Injectable()
export class InstitutionService {
  constructor(
    private readonly institutions: InstitutionsRepository,
    private readonly audit: AuditLog,
    private readonly tenant: TenantContext,
  ) {}

  async current(): Promise<{
    institution: Institution;
    settings: InstitutionSettings;
  }> {
    const institution = await this.institutions.findById(
      this.tenant.institutionId,
    );
    if (!institution)
      throw DomainError.notFound(
        'INSTITUTION_NOT_FOUND',
        'Institution not found',
      );
    return {
      institution,
      settings: await this.institutions.settings(institution.id),
    };
  }

  @Transactional()
  async updateSettings(change: SettingsChange): Promise<InstitutionSettings> {
    const institutionId = this.tenant.institutionId;
    const current = await this.institutions.settings(institutionId);
    assertValidSettings({
      timeZone: change.timeZone ?? current.timeZone,
      evidenceRetentionDays:
        change.evidenceRetentionDays ?? current.evidenceRetentionDays,
      recordRetentionDays:
        change.recordRetentionDays ?? current.recordRetentionDays,
      deviceOfflineAlertMinutes:
        change.deviceOfflineAlertMinutes ?? current.deviceOfflineAlertMinutes,
    });
    const updated = await this.institutions.updateSettings(
      institutionId,
      change,
    );
    await this.audit.record({
      institutionId,
      actor: { type: 'USER', userId: this.tenant.user.userId },
      action: 'INSTITUTION_SETTINGS_CHANGED',
      entityType: 'Institution',
      entityId: institutionId,
      data: { ...change },
    });
    return updated;
  }
}
